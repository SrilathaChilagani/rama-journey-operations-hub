// @vitest-environment node
// Whole care journey, end to end, on real PostgreSQL (in-memory) with every migration applied.
// Twilio and Resend are faked; nothing leaves the machine. Covers: website enquiry → lead →
// patient → intake → assessment gate → tier → caregiver + backup → care start → daily report to
// family → incident → complaint → family portal access → closure → caregiver changes.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => {
  if (!state.db) throw new Error("Test database not ready");
  return (await state.db.query<Record<string, unknown>>(sql, params)).rows;
} }));
const ADMIN = "44444444-4444-4444-8444-444444444444";
const staff: Staff = { id: ADMIN, name: "Test Care Manager", email: "cm@example.test", role: "admin" };
vi.mock("./auth", () => ({ requireStaff: async () => staff }));
vi.mock("./request", () => ({ requestIpHash: () => "a".repeat(64) }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { validator: () => builder, inputValidator: () => builder, handler: (fn: (a: { data: unknown }) => unknown) => (a: { data: unknown }) => fn(a) };
  return builder;
} }));

import { submitEnquiry, setEnquiryStatus } from "@/lib/api/enquiries";
import { saveCarePlan, sendCarePlan, acceptCarePlan } from "@/lib/api/care-plans";
import { addCaregiver, addPatient, savePatientIntake, setPatientTier, assignCaregiver, advancePatient, logNurseVisit, addShiftLog, addIncident, addComplaint, addFamilyContact, setCaregiverStatus } from "@/lib/api/console";

const ENV = { APP_BASE_URL: "https://ramacares.test", TWILIO_ACCOUNT_SID: "ACt", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "whatsapp:+919182683228",
  RESEND_API_KEY: "re", STAFF_ALERT_EMAILS: "staff@example.test", STAFF_ALERT_WHATSAPP: "+919000000099", STAFF_AUDIT_ENABLED: "true",
  TWILIO_WA_CONTENT_RAMA_DAILY_REPORT: "HXd", TWILIO_WA_CONTENT_RAMA_INCIDENT_UPDATE: "HXi", TWILIO_WA_CONTENT_RAMA_ENQUIRY_NEW: "HXe" };
const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify(String(url).includes("twilio") ? { sid: "SM1" } : { id: "e1" }), { status: 201 }));
const call = <T,>(fn: unknown, data: T) => (fn as (a: { data: T }) => Promise<unknown>)({ data });
const FAMILY = "+919000000002";

beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fetchMock);
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Care Manager', 'cm@example.test', 'admin', 'x')`, [ADMIN]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("care journey end to end", () => {
  let enquiryId = "", patientId = "", cg1 = "", cg2 = "";
  it("website enquiry becomes a lead and alerts staff", async () => {
    expect(await call(submitEnquiry, { name: "Test Gopal", age: "80", condition: "Hip surgery", guardian: "Test Kiran", guardianPhone: "+91 90000 00002", serviceLine: "Post-hospitalisation", website: "" })).toMatchObject({ ok: true });
    enquiryId = String((await sql("select id from enquiries"))[0]!["id"]);
    await call(setEnquiryStatus, { id: enquiryId, status: "contacted" });
    expect((await sql("select kind, channel, status from notifications order by channel")).map((r) => `${r["kind"]}:${r["channel"]}:${r["status"]}`)).toEqual(["enquiry_new:email:sent", "enquiry_new:whatsapp:sent"]);
  });
  it("lead converts to a patient profile; the enquiry closes", async () => {
    await call(addPatient, { name: "Test Gopal", age: "80", condition: "Hip surgery", guardian: "Test Kiran", guardianPhone: "+91 90000 00002", serviceLine: "Post-hospitalisation", enquiryId });
    patientId = String((await sql("select id from patients"))[0]!["id"]);
    expect((await sql("select status from enquiries"))[0]!["status"]).toBe("converted");
  });
  it("family access waits for a complete intake", async () => {
    await expect(call(addFamilyContact, { patientId, name: "Test Kiran", relationship: "son", phone: FAMILY })).rejects.toThrow();
    await call(savePatientIntake, { id: patientId, intake: { dateOfBirth: "", gender: "Male", address: "1 Test Road, Hyderabad", pinCode: "500001", language: "Telugu", conditions: "Post hip replacement", allergies: "None known", medications: "", mobility: "Walks with support", doctor: "", emergencyName: "Test Kiran", emergencyPhone: "+919000000002" } });
    await call(addFamilyContact, { patientId, name: "Test Kiran", relationship: "son", phone: FAMILY });
    await sql("update family_contacts set consent_at = now()"); // family accepts in the portal
  });
  it("assessment gate: no caregiver before the assessment and tier", async () => {
    await call(addCaregiver, { name: "Test Asha", cadre: "Senior Caregiver", languages: "Telugu" });
    cg1 = String((await sql("select id from caregivers where name = 'Test Asha'"))[0]!["id"]);
    await call(addCaregiver, { name: "Test Ravi", cadre: "Senior Caregiver", languages: "Hindi" });
    cg2 = String((await sql("select id from caregivers where name = 'Test Ravi'"))[0]!["id"]);
    await expect(call(assignCaregiver, { id: patientId, caregiverId: cg1, role: "caregiver" })).rejects.toThrow(/assessment/);
    await call(advancePatient, { id: patientId }); // 1 → 2 home assessment
    await expect(call(advancePatient, { id: patientId })).rejects.toThrow(/tier/);
    await call(setPatientTier, { id: patientId, tier: "T3" });
    await call(advancePatient, { id: patientId }); // 2 → 3 care plan & quote
    await call(assignCaregiver, { id: patientId, caregiverId: cg1, role: "caregiver" });
    await expect(call(assignCaregiver, { id: patientId, caregiverId: cg1, role: "backup" })).rejects.toThrow(/different/);
    await call(assignCaregiver, { id: patientId, caregiverId: cg2, role: "backup" });
  });
  it("step 3: care plan & quote written, sent and accepted before matching", async () => {
    await expect(call(advancePatient, { id: patientId })).rejects.toThrow(/care plan/);
    const { id: planId } = (await call(saveCarePlan, { patientId, plan: { goals: "Walk with a frame in 4 weeks", routine: "", shiftPattern: "12-hour day shift", services: ["personal_care", "nurse_visits"], redFlags: "Oxygen below 92%", startOn: "2026-12-10", package: "30_day", lineItems: [{ label: "Caregiver — 12-hour shift", qty: 30, unit: "shifts", unitPricePaise: 150000 }], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "" } })) as { id: string };
    await call(sendCarePlan, { id: planId });
    await call(acceptCarePlan, { id: planId, acceptedBy: "Test Kiran", method: "whatsapp" });
    const [plan] = await sql("select status, total_paise from care_plans");
    expect([plan!["status"], Number(plan!["total_paise"])]).toEqual(["accepted", 4500000]); // 30 × ₹1,500
  });
  it("care starts, nurse visits, and the daily log reaches the family on WhatsApp", async () => {
    await call(advancePatient, { id: patientId }); // 3 → 4
    await call(advancePatient, { id: patientId }); // 4 → 5 care starts
    expect((await sql("select care_start from patients"))[0]!["care_start"]).not.toBeNull();
    await call(logNurseVisit, { id: patientId });
    fetchMock.mockClear();
    await call(addShiftLog, { patientId, bp: "128/82", spo2: "97", meals: "3 meals", meds: "On time", mood: "Cheerful", notes: "" });
    const wa = fetchMock.mock.calls.filter(([u]) => String(u).includes("twilio")).map(([, i]) => new URLSearchParams(String(i!.body)));
    expect(wa.map((f) => [f.get("To"), f.get("ContentSid")])).toEqual([[`whatsapp:${FAMILY}`, "HXd"]]);
  });
  it("incidents alert the family (Red/Amber) and complaints are tracked", async () => {
    fetchMock.mockClear();
    await call(addIncident, { patientId, severity: "Amber", kind: "Fall", description: "Slipped in bathroom, no injury" });
    const wa = fetchMock.mock.calls.filter(([u]) => String(u).includes("twilio")).map(([, i]) => new URLSearchParams(String(i!.body)));
    expect(wa[0]!.get("ContentSid")).toBe("HXi");
    expect(JSON.stringify(Object.fromEntries(wa[0]!))).not.toContain("Slipped"); // staff notes never go to family
    await call(addComplaint, { patientId, text: "Caregiver arrived late" });
    expect(await sql("select id from complaints")).toHaveLength(1);
  });
  it("every step is in the audit history", async () => {
    const actions = (await sql("select distinct action from audit_events")).map((r) => r["action"]);
    for (const a of ["patient.created", "patient.intake_saved", "patient.tier_changed", "patient.assignment_changed", "patient.journey_advanced", "shift.created", "incident.created", "complaint.created", "family.access_granted", "caregiver.created", "enquiry.status_changed"]) expect(actions).toContain(a);
  });
  it("closure ends care: caregiver and backup released, no new logs, no more family WhatsApps", async () => {
    await call(advancePatient, { id: patientId }); // 5 → 6 48-hour review
    await call(advancePatient, { id: patientId }); // 6 → 7 ongoing
    await call(addIncident, { patientId, severity: "Green", kind: "Note", description: "" });
    await call(advancePatient, { id: patientId }); // 7 → 8 closure
    expect((await sql("select journey_step, caregiver_id, backup_id from patients"))[0]).toEqual({ journey_step: 8, caregiver_id: null, backup_id: null });
    fetchMock.mockClear();
    await expect(call(addShiftLog, { patientId, bp: "", spo2: "", meals: "x", meds: "", mood: "", notes: "" })).rejects.toThrow(/closed/);
    await expect(call(logNurseVisit, { id: patientId })).rejects.toThrow(/closed/);
    await call(addIncident, { patientId, severity: "Red", kind: "Late report", description: "" }); // history can still be recorded
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("twilio"))).toHaveLength(0);
    await expect(call(advancePatient, { id: patientId })).rejects.toThrow(/closed/);
    expect(await sql("select id from shift_logs")).toHaveLength(1); // history kept
  });
});
