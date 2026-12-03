// @vitest-environment node
// Leads, patient edits, reassignment, caregivers leaving and staff handovers/tasks — on real
// PostgreSQL (in-memory) with every migration applied. Providers are faked; nothing leaves the machine.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));
const ADMIN = "55555555-5555-4555-8555-555555555555";
const staff: Staff = { id: ADMIN, name: "Test Care Manager", email: "cm@example.test", role: "admin" };
vi.mock("./auth", () => ({ requireStaff: async () => staff }));
vi.mock("./request", () => ({ requestIpHash: () => "b".repeat(64) }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { validator: () => builder, inputValidator: () => builder, handler: (fn: (a: { data: unknown }) => unknown) => (a: { data: unknown }) => fn(a) };
  return builder;
} }));

import { submitEnquiry, setEnquiryStatus, setEnquiryFollowUp, addEnquiryNote, listEnquiries } from "@/lib/api/enquiries";
import { addCaregiver, addPatient, updatePatient, setPatientTier, assignCaregiver, advancePatient, setCaregiverStatus, getConsole } from "@/lib/api/console";
import { addCareNote, completeTask, listCareNotes } from "@/lib/api/care-notes";

const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const call = <T,>(fn: unknown, data?: T) => (fn as (a: { data: T | undefined }) => Promise<unknown>)({ data });
const one = async (t: string, p: unknown[] = []) => (await sql(t, p))[0]!;

beforeAll(async () => {
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 201 })));
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Care Manager', 'cm@example.test', 'admin', 'x')`, [ADMIN]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("lead management", () => {
  it("notes, follow-up, lost with a reason, reopen, and conversion", async () => {
    await call(submitEnquiry, { name: "Test Lead A", age: "", condition: "", guardian: "Test G", guardianPhone: "+91 90000 10001", serviceLine: "Elderly care", website: "" });
    await call(submitEnquiry, { name: "Test Lead B", age: "", condition: "", guardian: "Test H", guardianPhone: "+91 90000 10002", serviceLine: "Equipment & supplies", website: "" });
    const a = String((await one("select id from enquiries where patient_name = 'Test Lead A'"))["id"]);
    const b = String((await one("select id from enquiries where patient_name = 'Test Lead B'"))["id"]);
    await call(addEnquiryNote, { id: a, body: "Called, son wants a quote first" });
    expect((await one("select status from enquiries where id = $1", [a]))["status"]).toBe("contacted"); // a note on a new lead = contacted
    await call(setEnquiryFollowUp, { id: a, followUpOn: "2026-12-05" });
    expect(await one("select status, follow_up_on::text as d from enquiries where id = $1", [a])).toEqual({ status: "follow_up", d: "2026-12-05" });
    await expect(call(setEnquiryStatus, { id: b, status: "lost", lostReason: "", followUpOn: null })).rejects.toThrow(/why/);
    await call(setEnquiryStatus, { id: b, status: "lost", lostReason: "Price too high", followUpOn: null });
    expect(await one("select status, lost_reason, follow_up_on from enquiries where id = $1", [b])).toEqual({ status: "lost", lost_reason: "Price too high", follow_up_on: null });
    await call(setEnquiryStatus, { id: b, status: "contacted", lostReason: "", followUpOn: null }); // reopen
    expect((await one("select lost_reason from enquiries where id = $1", [b]))["lost_reason"]).toBe("");
    await call(addPatient, { name: "Test Lead A", age: "81", condition: "", guardian: "Test G", guardianPhone: "+91 90000 10001", serviceLine: "Elderly care", enquiryId: a });
    expect(await one("select status, follow_up_on from enquiries where id = $1", [a])).toEqual({ status: "converted", follow_up_on: null });
    const rows = (await call(listEnquiries)) as { id: string; notes: { body: string; by: string }[] }[];
    expect(rows.find((r) => r.id === a)!.notes).toMatchObject([{ body: "Called, son wants a quote first", by: "Test Care Manager" }]);
  });
  it("Equipment & supplies can become a patient", async () => {
    await call(addPatient, { name: "Test Equipment", age: "", condition: "Oxygen concentrator", guardian: "", guardianPhone: "", serviceLine: "Equipment & supplies" });
    expect((await one("select service_line from patients where name = 'Test Equipment'"))["service_line"]).toBe("Equipment & supplies");
  });
});

describe("patients, reassignment and caregivers leaving", () => {
  let pid = "", asha = "", ravi = "", sita = "";
  it("edits patient details and audits which fields changed (not their values)", async () => {
    pid = String((await one("select id from patients where name = 'Test Lead A'"))["id"]);
    await call(updatePatient, { id: pid, name: "Test Lead A", age: "82", condition: "Diabetes", guardian: "Test G", guardianPhone: "+91 90000 10009", serviceLine: "Elderly care" });
    expect(await one("select age, condition, guardian_phone from patients where id = $1", [pid])).toEqual({ age: 82, condition: "Diabetes", guardian_phone: "+91 90000 10009" });
    const ev = await one("select details from audit_events where action = 'patient.details_updated'");
    expect(ev["details"]).toEqual({ fields: ["age", "condition", "guardian_phone"] });
    expect(JSON.stringify(ev)).not.toContain("Diabetes");
  });
  it("assigns, then reassigns with a reason; history and roster status follow", async () => {
    for (const n of ["Test Asha", "Test Ravi", "Test Sita"]) await call(addCaregiver, { name: n, cadre: "Senior Caregiver", languages: "" });
    const id = async (n: string) => String((await one("select id from caregivers where name = $1", [n]))["id"]);
    asha = await id("Test Asha"); ravi = await id("Test Ravi"); sita = await id("Test Sita");
    await sql("update caregivers set status = 'Bench'");
    await call(advancePatient, { id: pid });
    await call(setPatientTier, { id: pid, tier: "T2" });
    await call(advancePatient, { id: pid });
    await call(assignCaregiver, { id: pid, caregiverId: asha, role: "caregiver" });
    await call(assignCaregiver, { id: pid, caregiverId: ravi, role: "backup" });
    await sql(`insert into care_plans (patient_id, version, status, goals, shift_pattern, services, start_on, line_items, accepted_at, accepted_by, accepted_method) values ($1, 1, 'accepted', 'Test goals', '12-hour day shift', '[\"medicines\"]'::jsonb, '2026-12-10', '[]'::jsonb, now(), 'Test Family', 'phone')`, [pid]); // family accepted the care plan (step 3)
    await call(advancePatient, { id: pid });
    await call(advancePatient, { id: pid }); // care started
    expect((await one("select status from caregivers where id = $1", [asha]))["status"]).toBe("Deployed");
    expect((await one("select status from caregivers where id = $1", [ravi]))["status"]).toBe("Bench"); // backups stay on the bench
    await expect(call(assignCaregiver, { id: pid, caregiverId: sita, role: "caregiver" })).rejects.toThrow(/why/);
    await call(assignCaregiver, { id: pid, caregiverId: sita, role: "caregiver", reason: "family_request", note: "Prefers a Telugu speaker" });
    const hist = await sql("select caregiver_id, role, ended_at is null as open, end_reason, note from caregiver_assignments where patient_id = $1 order by started_at", [pid]);
    expect(hist).toEqual([
      { caregiver_id: asha, role: "caregiver", open: false, end_reason: "family_request", note: "Prefers a Telugu speaker" },
      { caregiver_id: ravi, role: "backup", open: true, end_reason: null, note: "" },
      { caregiver_id: sita, role: "caregiver", open: true, end_reason: null, note: "" },
    ]);
    expect((await one("select status from caregivers where id = $1", [asha]))["status"]).toBe("Bench");
    expect((await one("select status from caregivers where id = $1", [sita]))["status"]).toBe("Deployed");
  });
  it("a caregiver leaving is taken off their patients, who then need reassigning; they can't be assigned again", async () => {
    const res = (await call(setCaregiverStatus, { id: sita, status: "Left" })) as { affected: { name: string; role: string }[] };
    expect(res.affected).toEqual([{ id: pid, name: "Test Lead A", role: "caregiver" }]);
    expect(await one("select caregiver_id, backup_id from patients where id = $1", [pid])).toEqual({ caregiver_id: null, backup_id: ravi });
    expect(await one("select status, left_at is not null as left from caregivers where id = $1", [sita])).toEqual({ status: "Left", left: true });
    expect((await one("select end_reason from caregiver_assignments where caregiver_id = $1", [sita]))["end_reason"]).toBe("caregiver_left");
    await expect(call(assignCaregiver, { id: pid, caregiverId: sita, role: "caregiver" })).rejects.toThrow(/left/);
    // The backup steps up as main caregiver; no reason needed because the slot is empty.
    await call(assignCaregiver, { id: pid, caregiverId: ravi, role: "caregiver" });
    expect(await one("select caregiver_id, backup_id from patients where id = $1", [pid])).toEqual({ caregiver_id: ravi, backup_id: null });
    const state = (await call(getConsole)) as { caregivers: { id: string; status: string; leftAt: string | null }[]; assignments: unknown[] };
    expect(state.caregivers.find((c) => c.id === sita)).toMatchObject({ status: "Left" });
    expect(state.assignments.length).toBeGreaterThanOrEqual(4);
  });
});

describe("handovers, notes and tasks", () => {
  it("saves a handover with ticked standard tasks, a task that can be done once, and a note", async () => {
    const pid = String((await one("select id from patients where name = 'Test Lead A'"))["id"]);
    await call(addCareNote, { patientId: pid, kind: "handover", body: "Slight cough in the evening", checklist: ["meds", "vitals", "meds"], dueOn: null });
    await call(addCareNote, { patientId: pid, kind: "task", body: "Collect prescription", checklist: ["supplies"], dueOn: "2026-12-04" });
    await call(addCareNote, { patientId: pid, kind: "note", body: "Daughter prefers calls after 7 pm", checklist: ["meds"], dueOn: "2026-12-09" });
    await expect(call(addCareNote, { patientId: pid, kind: "note", body: "", checklist: [], dueOn: null })).rejects.toThrow(/Write something/);
    const notes = (await call(listCareNotes, { patientId: pid })) as { id: string; kind: string; checklist: string[]; dueOn: string | null; createdBy: string }[];
    const handover = notes.find((n) => n.kind === "handover")!;
    expect(handover.checklist).toEqual(["meds", "vitals"]); // de-duplicated
    expect(handover.createdBy).toBe("Test Care Manager");
    expect(notes.find((n) => n.kind === "note")!.dueOn).toBeNull(); // only tasks have due dates
    const task = notes.find((n) => n.kind === "task")!;
    await call(completeTask, { id: task.id });
    await expect(call(completeTask, { id: task.id })).rejects.toThrow(/already done/);
    expect((await one("select done_by from care_notes where id = $1", [task.id]))["done_by"]).toBe(ADMIN);
    const actions = (await sql("select action from audit_events where action like 'care_note.%'")).map((r) => r["action"]);
    expect(actions).toEqual(["care_note.created", "care_note.created", "care_note.created", "care_note.task_done"]);
  });
});
