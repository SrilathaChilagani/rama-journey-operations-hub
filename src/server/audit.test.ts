// Real PostgreSQL in an isolated in-memory database; no production rows or providers touched.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";

const state = vi.hoisted(() => ({ cookies: new Map<string, string>(), db: null as PGlite | null, smsAvailable: true }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => {
  if (!state.db) throw new Error("Test database not ready");
  return (await state.db.query<Record<string, unknown>>(sql, params)).rows;
} }));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => state.cookies.get(name),
  setCookie: (name: string, value: string) => state.cookies.set(name, value),
  deleteCookie: (name: string) => state.cookies.delete(name),
}));
vi.mock("./password", () => ({ DUMMY_HASH: "dummy", verifyPassword: async (password: string, hash: string) => password === hash, hashPassword: async (password: string) => password }));
vi.mock("./twilio", () => ({ checkSmsCode: async (_phone: string, code: string) => code === "123456", maskPhone: () => "•••0000", sendSmsCode: async () => state.smsAvailable, verifyConfig: () => true }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { validator: (_schema: unknown) => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock("./notify", () => ({ baseUrl: () => "https://example.test", notifyFamily: vi.fn() }));

import { auditedQuery, loginFingerprint, readAudit, recordAudit } from "./audit";
import { login, logout, verifyCode } from "./auth";
import { createStaffUser, resetStaffPassword, updateStaffUser } from "./staff-admin";
import { addCaregiver, setCaregiverStatus, addPatient, advancePatient, setPatientTier, assignCaregiver, logNurseVisit, addShiftLog, addIncident, setIncidentResolved, addComplaint, setComplaintState, addFamilyContact, removeFamilyContact } from "@/lib/api/console";
import { auditDetailsSchema, auditFilterSchema } from "@/lib/audit";
import { setEnquiryStatus } from "@/lib/api/enquiries";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const actor: Staff = { id: ADMIN, name: "Test Admin", email: "admin@example.test", role: "admin" };
const sql = async (text: string, params: unknown[] = []) => {
  if (!state.db) throw new Error("Test database not ready");
  return (await state.db.query<Record<string, unknown>>(text, params)).rows;
};

beforeAll(async () => {
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  // Test DB only: PGlite's clock is millisecond-coarse, so back-to-back events can share a timestamp
  // and come back in random order. Real Postgres has microseconds; add a rising µs offset to match.
  await state.db.exec(`create sequence audit_test_tick;
    alter table public.audit_events alter column occurred_at set default clock_timestamp() + nextval('audit_test_tick') * interval '1 microsecond';`);
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Admin', 'admin@example.test', 'admin', 'valid-password'), ($2, 'Test Staff', 'staff@example.test', 'staff', 'valid-password')`, [ADMIN, STAFF]);
}, 30000);
afterAll(async () => { await state.db?.close(); });
beforeEach(async () => {
  state.cookies.clear();
  state.smsAvailable = true;
  // Reset ONLY the ephemeral test database, never deployed data.
  await sql("alter table public.audit_events disable trigger audit_append_only");
  await sql("delete from public.audit_events");
  await sql("alter table public.audit_events enable trigger audit_append_only");
  await sql("delete from staff_sessions");
  await sql("delete from staff_trusted_devices");
  await sql("delete from staff_login_challenges");
  await sql("update staff_users set phone = null, active = true, failed_attempts = 0, locked_until = null, password_hash = 'valid-password' where id = any($1::uuid[])", [[ADMIN, STAFF]]);
});

describe("audit permissions and integrity", () => {
  it("keeps existing sign-ins working before activation and explicitly reports disabled recording", async () => {
    vi.stubEnv("STAFF_AUDIT_ENABLED", "false");
    try {
      expect((await login("admin@example.test", "valid-password")).status).toBe("signed-in");
      expect(await readAudit({})).toEqual({ enabled: false, rows: [], actors: [], next: undefined });
      expect(await sql("select id from audit_events")).toEqual([]);
    } finally {
      vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
    }
  });
  it("refuses unauthenticated audit reads", async () => {
    await expect(readAudit({})).rejects.toThrow("Not signed in");
  });
  it("refuses signed-in non-admin audit reads", async () => {
    await login("staff@example.test", "valid-password");
    await expect(readAudit({})).rejects.toThrow("Only admins");
  });
  it("commits a console change with its audit event and records its staff actor", async () => {
    await login("admin@example.test", "valid-password");
    await addCaregiver({ data: { name: "Test Caregiver", cadre: "Care Companion", languages: "Test language" } });
    const rows = await sql("select id from caregivers where name = 'Test Caregiver' order by created_at desc limit 1");
    const id = String(rows[0]?.["id"]);
    await setCaregiverStatus({ data: { id, status: "Training" } });
    const events = (await readAudit({ category: "care", actorId: ADMIN })).rows;
    expect(events.map((event) => event.action)).toEqual(["caregiver.status_changed", "caregiver.created"]);
    expect(events[0]?.actorId).toBe(ADMIN);
    expect(events[0]?.targetId).toBe(id);
    expect(events[0]?.details).toEqual({ fields: ["status"] });
    expect(await sql("select status from caregivers where id = $1", [id])).toEqual([{ status: "Training" }]);
  });
  it("rolls back a change if its audit insert fails", async () => {
    await sql(`create function fail_test_audit() returns trigger language plpgsql as $$ begin raise exception 'test audit unavailable'; end; $$`);
    await sql(`create trigger test_audit_failure before insert on audit_events for each row execute function fail_test_audit()`);
    try {
      await expect(auditedQuery(`insert into caregivers (name, cadre, languages) values ($1, $2, $3) returning id`, ["Must Roll Back", "Care Companion", ""], { actor, action: "caregiver.created", targetType: "caregiver" })).rejects.toThrow("test audit unavailable");
      expect(await sql(`select id from caregivers where name = 'Must Roll Back'`)).toEqual([]);
    } finally {
      await sql("drop trigger test_audit_failure on audit_events");
      await sql("drop function fail_test_audit()");
    }
  });
  it("does not audit a change targeting a missing record", async () => {
    await auditedQuery(`update caregivers set status = 'Bench' where id = $1 returning id`, [STAFF], { actor, action: "caregiver.status_changed", targetType: "caregiver" });
    expect(await sql("select id from audit_events")).toEqual([]);
  });
  it("rejects updates, deletes and truncation of audit history", async () => {
    await recordAudit({ actor, action: "staff.sign_in", targetType: "staff" });
    for (const statement of ["update audit_events set outcome = 'failure'", "delete from audit_events", "truncate audit_events"]) {
      await expect(sql(statement)).rejects.toThrow("append-only");
    }
    expect((await sql("select id from audit_events")).length).toBe(1);
  });
  it("rejects credentials and patient details in event metadata", () => {
    for (const input of [{ password: "private" }, { code: "123456" }, { token: "private" }, { condition: "private" }, { fields: ["password_hash"] }]) {
      expect(auditDetailsSchema.safeParse(input).success).toBe(false);
    }
  });
  it("records patient care, assignments, visits, reports, incidents, complaints and access changes without clinical values", async () => {
    await login("admin@example.test", "valid-password");
    await addCaregiver({ data: { name: "Test Journey Caregiver", cadre: "Registered Nurse", languages: "" } });
    const caregiverId = String((await sql("select id from caregivers where name = 'Test Journey Caregiver'"))[0]?.["id"]);
    await addPatient({ data: { name: "Test Journey Patient", age: "70", condition: "private-clinical-value", guardian: "Test Guardian", guardianPhone: "9000000000", serviceLine: "Elderly care" } });
    const patientId = String((await sql("select id from patients where name = 'Test Journey Patient'"))[0]?.["id"]);
    await advancePatient({ data: { id: patientId } });
    await setPatientTier({ data: { id: patientId, tier: "T1" } });
    await advancePatient({ data: { id: patientId } });
    await assignCaregiver({ data: { id: patientId, caregiverId, role: "caregiver" } });
    await sql(`insert into care_plans (patient_id, version, status, goals, shift_pattern, services, start_on, line_items, accepted_at, accepted_by, accepted_method) values ($1, 1, 'accepted', 'Test goals', '12-hour day shift', '[\"medicines\"]'::jsonb, '2026-12-10', '[]'::jsonb, now(), 'Test Family', 'phone')`, [patientId]); // family accepted the care plan (step 3)
    await advancePatient({ data: { id: patientId } });
    await advancePatient({ data: { id: patientId } });
    await logNurseVisit({ data: { id: patientId } });
    await addShiftLog({ data: { patientId, bp: "", spo2: "", meals: "", meds: "", mood: "", notes: "private-clinical-value" } });
    await addIncident({ data: { patientId, severity: "Green", kind: "Test", description: "private-clinical-value" } });
    const incidentId = String((await sql("select id from incidents where patient_id = $1", [patientId]))[0]?.["id"]);
    await setIncidentResolved({ data: { id: incidentId, resolved: true } });
    await addComplaint({ data: { patientId, text: "private-clinical-value" } });
    const complaintId = String((await sql("select id from complaints where patient_id = $1", [patientId]))[0]?.["id"]);
    await setComplaintState({ data: { id: complaintId, field: "acknowledged", value: true } });
    // Family access needs a complete intake (migration 008); the intake's content is never audited.
    await sql(`update patients set intake = $2::jsonb, intake_completed_at = now() where id = $1`, [patientId, JSON.stringify({ address: "Test Road", pinCode: "500001", conditions: "private-clinical-value", allergies: "None", mobility: "Wheelchair", emergencyName: "Test", emergencyPhone: "+919000000001" })]);
    await addFamilyContact({ data: { patientId, name: "Test Family", relationship: "Test", phone: "+919000000000" } });
    const contactId = String((await sql("select id from family_contacts where patient_id = $1", [patientId]))[0]?.["id"]);
    await removeFamilyContact({ data: { id: contactId } });
    const events = (await readAudit({ category: "care" })).rows;
    expect(new Set(events.map((event) => event.action))).toEqual(new Set([
      "caregiver.created", "caregiver.status_changed", "patient.created", "patient.journey_advanced", "patient.tier_changed", "patient.assignment_changed",
      "patient.nurse_visit", "shift.created", "incident.created", "incident.status_changed", "complaint.created",
      "complaint.status_changed", "family.access_granted", "family.access_removed",
    ]));
    expect(events.every((event) => event.actorId === ADMIN && event.outcome === "success")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("private-clinical-value");
    expect(JSON.stringify(events)).not.toContain("9000000000");
  });
});

describe("staff authentication audit", () => {
  it("records unavailable SMS as a failed sign-in, without issuing a staff session", async () => {
    await sql("update staff_users set phone = '+919000000000' where id = $1", [STAFF]);
    state.smsAvailable = false;
    expect(await login("staff@example.test", "valid-password")).toEqual({ status: "error", reason: "sms-unavailable" });
    expect(state.cookies.has("rc_staff")).toBe(false);
    expect((await sql("select outcome, details from audit_events"))[0]).toEqual({ outcome: "failure", details: { reason: "sms_unavailable" } });
  });
  it("records successful password sign-in and sign-out", async () => {
    expect((await login("admin@example.test", "valid-password")).status).toBe("signed-in");
    const page = await readAudit({ action: "staff.sign_in" });
    expect(page.rows[0]?.details).toEqual({ method: "password" });
    expect(page.rows[0]?.outcome).toBe("success");
    await logout();
    expect((await sql("select action from audit_events order by occurred_at")).map((row) => row["action"])).toEqual(["staff.sign_in", "staff.sign_out"]);
  });
  it("records wrong passwords, locked accounts and unknown accounts without submitted credentials", async () => {
    await login("staff@example.test", "wrong-password");
    await sql("update staff_users set locked_until = now() + interval '15 minutes' where id = $1", [STAFF]);
    await login("staff@example.test", "valid-password");
    await login("nobody@example.test", "wrong-password");
    const events = await sql("select actor_id, outcome, details, login_key from audit_events order by occurred_at");
    expect(events.map((row) => row["details"])).toEqual([{ reason: "invalid_credentials" }, { reason: "locked" }, { reason: "invalid_credentials" }]);
    expect(events.every((row) => row["outcome"] === "failure")).toBe(true);
    expect(events[2]?.["actor_id"]).toBeNull();
    expect(events[2]?.["login_key"]).toBe(loginFingerprint("nobody@example.test"));
    expect(JSON.stringify(events)).not.toContain("wrong-password");
    expect(JSON.stringify(events)).not.toContain("nobody@example.test");
  });
  it("does not record success until SMS verification completes; records failed SMS and expired attempts", async () => {
    await sql("update staff_users set phone = '+919000000000' where id = $1", [STAFF]);
    expect((await login("staff@example.test", "valid-password")).status).toBe("code-sent");
    expect(await sql("select id from audit_events")).toEqual([]);
    await verifyCode("999999", false);
    expect((await sql("select details from audit_events"))[0]?.["details"]).toEqual({ reason: "wrong_code" });
    expect((await verifyCode("123456", true)).status).toBe("signed-in");
    expect((await sql("select details from audit_events where action = 'staff.sign_in'"))[0]?.["details"]).toEqual({ method: "sms" });
    await logout();
    expect((await login("staff@example.test", "valid-password")).status).toBe("signed-in");
    expect((await sql("select details from audit_events where action = 'staff.sign_in' order by occurred_at desc limit 1"))[0]?.["details"]).toEqual({ method: "trusted_device" });
    state.cookies.delete("rc_challenge");
    await verifyCode("123456", false);
    // PGlite timestamps are millisecond-coarse, so events in the same ms can tie — match by content, not order.
    expect(await sql("select actor_id from audit_events where details = '{\"reason\":\"expired_code\"}'::jsonb")).toHaveLength(1);
  });
  it("records staff-account creation, role changes and password resets with the admin actor", async () => {
    await login("admin@example.test", "valid-password");
    expect(await createStaffUser({ name: "Test New Staff", email: "new@example.test", phone: "", role: "staff", password: "synthetic-password" })).toEqual({ ok: true });
    const created = (await sql("select id from staff_users where email = 'new@example.test'"))[0]?.["id"];
    expect(typeof created).toBe("string");
    if (typeof created !== "string") throw new Error("Staff not created");
    expect(await updateStaffUser({ id: created, name: "Test New Staff", phone: "", role: "admin", active: true })).toEqual({ ok: true });
    expect(await resetStaffPassword({ id: created, password: "synthetic-new-password" })).toEqual({ ok: true });
    const events = (await readAudit({ category: "staff" })).rows;
    // Same-millisecond events can tie in PGlite, so compare as a set rather than by position.
    expect(events.map((event) => event.action).sort()).toEqual(["staff.created", "staff.password_reset", "staff.updated"]);
    expect(events.every((event) => event.actorId === ADMIN && event.targetId === created)).toBe(true);
    expect(events.find((event) => event.action === "staff.updated")?.details).toEqual({ fields: ["role"] });
    expect(JSON.stringify(events)).not.toContain("synthetic");
  });
});

describe("admin audit filters", () => {
  it("records enquiry status changes and enquiry-to-patient conversion", async () => {
    await login("admin@example.test", "valid-password");
    const [enquiry] = await sql("insert into enquiries (patient_name, guardian_name, guardian_phone, service_line) values ('Test Enquiry', 'Test Guardian', '9000000000', 'Elderly care') returning id");
    const enquiryId = String(enquiry?.["id"]);
    await setEnquiryStatus({ data: { id: enquiryId, status: "contacted" } });
    await addPatient({ data: { name: "Test Enquiry", age: "", condition: "", guardian: "Test Guardian", guardianPhone: "9000000000", serviceLine: "Elderly care", enquiryId } });
    const events = (await readAudit({ category: "care" })).rows;
    expect(events.filter((event) => event.action === "enquiry.status_changed").map((event) => event.targetId)).toEqual([enquiryId, enquiryId]);
    expect(events.some((event) => event.action === "patient.created")).toBe(true);
    expect((await sql("select status from enquiries where id = $1", [enquiryId]))[0]?.["status"]).toBe("converted");
  });
  it("filters by staff, category, action and outcome on the server", async () => {
    await login("admin@example.test", "valid-password");
    await login("staff@example.test", "wrong-password");
    await recordAudit({ actor, action: "patient.tier_changed", targetType: "patient", details: { fields: ["tier"] } });
    expect((await readAudit({ actorId: STAFF })).rows.map((row) => row.action)).toEqual(["staff.sign_in_failed"]);
    expect((await readAudit({ category: "care" })).rows.map((row) => row.action)).toEqual(["patient.tier_changed"]);
    expect((await readAudit({ action: "staff.sign_in", outcome: "success" })).rows.length).toBe(1);
    expect((await readAudit({ outcome: "failure" })).rows.map((row) => row.action)).toEqual(["staff.sign_in_failed"]);
  });
  it("uses inclusive India-time date boundaries", async () => {
    await login("admin@example.test", "valid-password");
    for (const at of ["2026-11-28T18:29:59Z", "2026-11-28T18:30:00Z", "2026-11-29T18:29:59Z", "2026-11-29T18:30:00Z"]) {
      await sql("insert into audit_events (occurred_at, action, category, outcome, target_type) values ($1, 'staff.sign_in_failed', 'sign-in', 'failure', 'staff')", [at]);
    }
    const rows = (await readAudit({ from: "2026-11-29", to: "2026-11-29", outcome: "failure" })).rows;
    expect(rows.map((row) => row.at)).toEqual(["2026-11-29T18:29:59.000000Z", "2026-11-28T18:30:00.000000Z"]);
  });
  it("paginates newest first without duplicate or missing events", async () => {
    await login("admin@example.test", "valid-password");
    await sql("insert into audit_events (action, category, outcome, target_type) select 'patient.created', 'care', 'success', 'patient' from generate_series(1, 55)");
    const first = await readAudit({ category: "care" });
    expect(first.rows).toHaveLength(50);
    expect(first.next).toBeDefined();
    const second = await readAudit({ category: "care", ...(first.next ? { cursor: first.next } : {}) });
    expect(second.rows).toHaveLength(5);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(55);
    expect(second.next).toBeUndefined();
  });
  it("rejects invalid dates and reversed ranges", () => {
    expect(auditFilterSchema.safeParse({ from: "2026-02-30" }).success).toBe(false);
    expect(auditFilterSchema.safeParse({ from: "2026-12-01", to: "2026-11-29" }).success).toBe(false);
    expect(auditFilterSchema.safeParse({ action: "arbitrary.sql" }).success).toBe(false);
  });
});