// Server functions for the staff console. Every one requires a signed-in staff session and
// re-checks SOP rules on the server — the browser's checks are only for a friendly UI.
import { Refusal } from "@/lib/errors";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { advanceBlockReason, assignmentBlockReason, cadreQualifies, careClosed, CLOSURE_STEP, REASSIGN_REASONS, type Cadre, type CaregiverStatus, type Tier } from "@/lib/care-rules";
import { SERVICE_LINES } from "@/lib/enquiry";
import { normalizePhone } from "@/lib/phone";
import { familyAccessBlockReason, intakeMissing, intakeSchema } from "@/lib/intake";
import type { ConsoleState } from "@/lib/store";
import { requireStaff } from "@/server/auth";
import { query } from "@/server/db";
import { auditedQuery } from "@/server/audit";
import { dailyReportMessage, incidentFamilyMessage } from "@/lib/notify-messages";
import { baseUrl, notifyFamily } from "@/server/notify";
import { refreshRosterStatus, syncAssignments } from "@/server/assignments";
import { listPlanRows } from "@/server/care-plans";
import { listSettlements } from "@/server/settlements";
import { listPayments } from "@/server/payments";
import { listInvoices } from "@/server/invoices";
import { listReminders } from "@/server/payment-reminders";
import { listRefundNotices } from "@/server/refund-reminders";

const id = z.string().uuid();
const text = (max: number) => z.string().trim().max(max);
const CADRES = ["Care Companion", "Certified Caregiver", "Senior Caregiver", "Registered Nurse"] as const;
const TIER_VALUES = ["T1", "T2", "T3", "T4"] as const;

const iso = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();

type Ts = Date | string | null;
type CaregiverRow = { id: string; name: string; cadre: Cadre; languages: string; status: CaregiverStatus; left_at: Ts };
type AssignmentRow = { id: string; patient_id: string; caregiver_id: string; caregiver_name: string; role: "caregiver" | "backup"; started_at: Ts; ended_at: Ts; end_reason: string | null; note: string };
type PatientFull = {
  id: string; name: string; age: number; condition: string; guardian_name: string; guardian_phone: string;
  service_line: (typeof SERVICE_LINES)[number]; journey_step: number; tier: Tier | null;
  caregiver_id: string | null; backup_id: string | null; care_start: Ts; last_nurse_visit: Ts;
  intake: unknown; intake_completed_at: Ts; billing_hold_until: string | null; billing_hold_reason: string;
};
type ShiftRow = { id: string; patient_id: string; caregiver_id: string | null; logged_at: Ts; bp: string; spo2: string; meals: string; meds: string; mood: string; notes: string };
type IncidentRow = { id: string; patient_id: string; severity: "Red" | "Amber" | "Green"; kind: string; description: string; occurred_at: Ts; resolved_at: Ts };
type ComplaintRow = { id: string; patient_id: string; text: string; received_at: Ts; acknowledged_at: Ts; resolved_at: Ts; raised_by: string | null };
type ContactRow = { id: string; patient_id: string; name: string; relationship: string; phone: string; consent_at: Ts };

export const getConsole = createServerFn({ method: "GET" }).handler(async (): Promise<ConsoleState> => {
  await requireStaff();
  const [caregivers, patients, shifts, incidents, complaints, contacts, assignments, plans, settlements, payments, invoices, reminders, refundNotices] = await Promise.all([
    query<CaregiverRow>(`select id, name, cadre, languages, status, left_at from caregivers order by created_at`),
    query<PatientFull>(
      `select id, name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier,
              caregiver_id, backup_id, care_start, last_nurse_visit,
              (to_jsonb(p) ->> 'billing_hold_until') as billing_hold_until, coalesce(to_jsonb(p) ->> 'billing_hold_reason', '') as billing_hold_reason,
              -- via to_jsonb so the console keeps working before migration 008 adds these columns
              to_jsonb(p) -> 'intake' as intake, (to_jsonb(p) ->> 'intake_completed_at')::timestamptz as intake_completed_at
         from patients p order by created_at`,
    ),
    query<ShiftRow>(
      `select id, patient_id, caregiver_id, logged_at, bp, spo2, meals, meds, mood, notes
         from shift_logs order by logged_at desc limit 300`,
    ),
    query<IncidentRow>(
      `select id, patient_id, severity, kind, description, occurred_at, resolved_at
         from incidents order by occurred_at desc limit 300`,
    ),
    query<ComplaintRow>(
      `select k.id, k.patient_id, k.text, k.received_at, k.acknowledged_at, k.resolved_at, f.name as raised_by
         from complaints k left join family_contacts f on f.id = k.raised_by_contact
        order by k.received_at desc limit 300`,
    ),
    query<ContactRow>(
      `select id, patient_id, name, relationship, phone, consent_at from family_contacts where active order by created_at`,
    ),
    query<AssignmentRow>(
      `select a.id, a.patient_id, a.caregiver_id, c.name as caregiver_name, a.role, a.started_at, a.ended_at, a.end_reason, a.note
         from caregiver_assignments a join caregivers c on c.id = a.caregiver_id order by a.started_at desc limit 1000`,
    ),
    listPlanRows(null),
    listSettlements(),
    listPayments(),
    listInvoices(),
    listReminders(),
    listRefundNotices(),
  ]);
  return {
    caregivers: caregivers.map((c) => ({ id: c.id, name: c.name, cadre: c.cadre, languages: c.languages, status: c.status, leftAt: iso(c.left_at) })),
    assignments: assignments.map((a) => ({
      id: a.id, patientId: a.patient_id, caregiverId: a.caregiver_id, caregiverName: a.caregiver_name, role: a.role,
      startedAt: iso(a.started_at) ?? "", endedAt: iso(a.ended_at), endReason: a.end_reason, note: a.note,
    })),
    carePlans: plans,
    settlements,
    payments,
    invoices,
    reminders,
    refundNotices,
    patients: patients.map((p) => ({
      id: p.id, name: p.name, age: Number(p.age), condition: p.condition, guardian: p.guardian_name,
      guardianPhone: p.guardian_phone, serviceLine: p.service_line, journeyStep: Number(p.journey_step),
      tier: p.tier, caregiverId: p.caregiver_id, backupId: p.backup_id,
      careStart: iso(p.care_start), lastNurseVisit: iso(p.last_nurse_visit),
      intake: p.intake ? intakeSchema.parse(p.intake) : null, intakeCompletedAt: iso(p.intake_completed_at),
      carePlanAccepted: plans.some((c) => c.patientId === p.id && c.status === "accepted"),
      billingHoldUntil: p.billing_hold_until, billingHoldReason: p.billing_hold_reason,
    })),
    shifts: shifts.map((l) => ({
      id: l.id, patientId: l.patient_id, caregiverId: l.caregiver_id ?? "", date: iso(l.logged_at) ?? "",
      bp: l.bp, spo2: l.spo2, meals: l.meals, meds: l.meds, mood: l.mood, notes: l.notes,
    })),
    incidents: incidents.map((i) => ({
      id: i.id, patientId: i.patient_id, severity: i.severity, kind: i.kind, description: i.description,
      at: iso(i.occurred_at) ?? "", resolved: i.resolved_at != null,
    })),
    complaints: complaints.map((k) => ({
      id: k.id, patientId: k.patient_id, text: k.text, at: iso(k.received_at) ?? "",
      acknowledged: k.acknowledged_at != null, resolved: k.resolved_at != null,
      acknowledgedAt: iso(k.acknowledged_at), resolvedAt: iso(k.resolved_at), raisedBy: k.raised_by,
    })),
    familyContacts: contacts.map((f) => ({
      id: f.id, patientId: f.patient_id, name: f.name, relationship: f.relationship, phone: f.phone,
      consentAt: iso(f.consent_at),
    })),
  };
});

// ---- Caregivers ----
export const addCaregiver = createServerFn({ method: "POST" })
  .validator(z.object({ name: text(100).min(1), cadre: z.enum(CADRES), languages: text(200) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await auditedQuery(
      `insert into caregivers (name, cadre, languages, created_by) values ($1, $2, $3, $4) returning id`, [data.name, data.cadre, data.languages, staff.id],
      { actor: staff, action: "caregiver.created", targetType: "caregiver" });
  });

export const setCaregiverStatus = createServerFn({ method: "POST" })
  .validator(z.object({ id, status: z.enum(["Training", "Bench", "Deployed", "Left"]) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    if (data.status === "Left") {
      // Leaving: take them off every active patient (main and backup) so those patients show
      // "needs a caregiver" and can be reassigned. History and logs are kept.
      const affected = await query<{ id: string; name: string; role: "caregiver" | "backup" }>(
        `select id, name, case when caregiver_id = $1 then 'caregiver' else 'backup' end as role
           from patients where (caregiver_id = $1 or backup_id = $1) and journey_step < $2`, [data.id, CLOSURE_STEP]);
      for (const p of affected) {
        await auditedQuery(
          `update patients set ${p.role === "caregiver" ? "caregiver_id" : "backup_id"} = null, updated_at = now() where id = $1 returning id`, [p.id],
          { actor: staff, action: "patient.assignment_changed", targetType: "patient", details: { fields: [p.role], reason: "caregiver_left" } });
        await syncAssignments(p.id, staff, "caregiver_left");
      }
      await auditedQuery(`update caregivers set status = 'Left', left_at = now() where id = $1 returning id`, [data.id],
        { actor: staff, action: "caregiver.status_changed", targetType: "caregiver", details: { fields: ["status"] } });
      return { affected };
    }
    await auditedQuery(
      `update caregivers set status = $2, left_at = null where id = $1 returning id`, [data.id, data.status],
      { actor: staff, action: "caregiver.status_changed", targetType: "caregiver", details: { fields: ["status"] } });
    return { affected: [] };
  });

// ---- Patients ----
type PatientRow = { id: string; journey_step: number; tier: Tier | null; caregiver_id: string | null; backup_id: string | null; care_start: unknown };

async function loadPatient(patientId: string) {
  const [p] = await query<PatientRow>(
    `select id, journey_step, tier, caregiver_id, backup_id, care_start from patients where id = $1`, [patientId]);
  if (!p) throw new Refusal("That patient no longer exists. Refresh the page.");
  const [plan] = await query<{ ok: boolean }>(`select exists (select 1 from care_plans where patient_id = $1 and status = 'accepted') as ok`, [patientId]);
  return { ...p, rule: { journeyStep: p.journey_step, tier: p.tier, caregiverId: p.caregiver_id, carePlanAccepted: !!plan?.ok } };
}

export const addPatient = createServerFn({ method: "POST" })
  .validator(z.object({
    name: text(100).min(1), age: z.string().trim().regex(/^\d{0,3}$/).default(""), condition: text(500),
    guardian: text(100), guardianPhone: text(30), serviceLine: z.enum(SERVICE_LINES), enquiryId: id.optional(),
  }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await auditedQuery(
      `insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, enquiry_id, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`, [data.name, Number(data.age) || 0, data.condition, data.guardian, data.guardianPhone, data.serviceLine,
        data.enquiryId ?? null, staff.id],
      { actor: staff, action: "patient.created", targetType: "patient" });
    if (data.enquiryId) {
      await auditedQuery(
      `update enquiries set status = 'converted', follow_up_on = null, updated_at = now() where id = $1 returning id`, [data.enquiryId],
      { actor: staff, action: "enquiry.status_changed", targetType: "enquiry", details: { fields: ["status"] } });
    }
  });

const patientDetails = z.object({
  name: text(100).min(1), age: z.string().trim().regex(/^\d{0,3}$/).default(""), condition: text(500),
  guardian: text(100), guardianPhone: text(30), serviceLine: z.enum(SERVICE_LINES),
});

/** Correct a patient's basic details (typos, a new guardian number, a different service). */
export const updatePatient = createServerFn({ method: "POST" })
  .validator(patientDetails.extend({ id }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const [before] = await query<{ name: string; age: number; condition: string; guardian_name: string; guardian_phone: string; service_line: string }>(
      `select name, age, condition, guardian_name, guardian_phone, service_line from patients where id = $1`, [data.id]);
    if (!before) throw new Refusal("That patient no longer exists. Refresh the page.");
    const after = { name: data.name, age: Number(data.age) || 0, condition: data.condition, guardian_name: data.guardian, guardian_phone: data.guardianPhone, service_line: data.serviceLine };
    const map = { name: "name", age: "age", condition: "condition", guardian_name: "guardian", guardian_phone: "guardian_phone", service_line: "service_line" } as const;
    const fields = (Object.keys(map) as (keyof typeof map)[]).filter((k) => String(before[k]) !== String(after[k])).map((k) => map[k]);
    if (!fields.length) return;
    await auditedQuery(
      `update patients set name = $2, age = $3, condition = $4, guardian_name = $5, guardian_phone = $6, service_line = $7, updated_at = now()
        where id = $1 returning id`, [data.id, after.name, after.age, after.condition, after.guardian_name, after.guardian_phone, after.service_line],
      { actor: staff, action: "patient.details_updated", targetType: "patient", details: { fields } });
  });

export const savePatientIntake = createServerFn({ method: "POST" })
  .validator(z.object({ id, intake: intakeSchema.strict() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await loadPatient(data.id);
    const complete = intakeMissing(data.intake).length === 0;
    try {
      await auditedQuery(
        `update patients set intake = $2::jsonb,
                intake_completed_at = case when $3 then coalesce(intake_completed_at, now()) else null end,
                updated_at = now() where id = $1 returning id`, [data.id, JSON.stringify(data.intake), complete],
        { actor: staff, action: "patient.intake_saved", targetType: "patient", details: { fields: ["intake"] } });
    } catch (e) {
      if (/column "intake/.test(String(e))) throw new Refusal("Intake needs a database update (migration 008) before it can be saved. Ask the admin to run it.");
      throw e;
    }
  });

export const setPatientTier = createServerFn({ method: "POST" })
  .validator(z.object({ id, tier: z.enum(TIER_VALUES).nullable() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const p = await loadPatient(data.id);
    if (p.journey_step < 2) throw new Refusal("The tier is set by a nurse at the home assessment (step 2).");
    // A tier change can make the current placement unqualified — drop anyone who no longer fits
    // (rule from care-rules.ts, not re-stated here).
    const placed = await query<{ id: string; cadre: Cadre }>(
      `select c.id, c.cadre from caregivers c join patients p on c.id in (p.caregiver_id, p.backup_id) where p.id = $1`,
      [data.id],
    );
    const stillFits = (cid: string | null) => {
      const c = placed.find((x) => x.id === cid);
      return !!(c && data.tier && cadreQualifies(c.cadre, data.tier));
    };
    const [row] = await query<{ caregiver_id: string | null; backup_id: string | null }>(
      `select caregiver_id, backup_id from patients where id = $1`, [data.id]);
    await auditedQuery(
      `update patients set tier = $2, caregiver_id = $3, backup_id = $4, updated_at = now() where id = $1 returning id`, [data.id, data.tier, stillFits(row?.caregiver_id ?? null) ? row?.caregiver_id ?? null : null,
        stillFits(row?.backup_id ?? null) ? row?.backup_id ?? null : null],
      { actor: staff, action: "patient.tier_changed", targetType: "patient", details: { fields: ["tier", "caregiver", "backup"] } });
    await syncAssignments(data.id, staff, "tier_change");
  });

const REASON_KEYS = Object.keys(REASSIGN_REASONS) as [keyof typeof REASSIGN_REASONS, ...(keyof typeof REASSIGN_REASONS)[]];

/** Assign, change ("reassign") or remove a patient's caregiver or backup. Replacing someone needs a
 *  reason (caregiver left / family asked / other), recorded on the assignment history. */
export const assignCaregiver = createServerFn({ method: "POST" })
  .validator(z.object({ id, caregiverId: id.nullable(), role: z.enum(["caregiver", "backup"]), reason: z.enum(REASON_KEYS).optional(), note: text(500).optional() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const p = await loadPatient(data.id);
    const column = data.role === "caregiver" ? "caregiver_id" : "backup_id";
    const current = data.role === "caregiver" ? p.caregiver_id : p.backup_id;
    if (current === data.caregiverId) return;
    if (data.caregiverId) {
      const [c] = await query<{ id: string; cadre: Cadre; status: CaregiverStatus }>(`select id, cadre, status from caregivers where id = $1`, [data.caregiverId]);
      if (!c) throw new Refusal("That caregiver no longer exists. Refresh the page.");
      const reason = assignmentBlockReason(p.rule, c, data.role);
      if (reason) throw new Refusal(reason);
    }
    if (current && !data.reason) throw new Refusal("Choose why the caregiver is being changed.");
    // A new main caregiver who was the backup stops being the backup.
    await auditedQuery(
      `update patients set ${column} = $2, updated_at = now()
              ${data.role === "caregiver" ? ", backup_id = case when backup_id = $2 then null else backup_id end" : ""}
        where id = $1 returning id`, [data.id, data.caregiverId],
      { actor: staff, action: "patient.assignment_changed", targetType: "patient", details: { fields: [data.role], ...(data.reason ? { reason: data.reason } : {}) } });
    await syncAssignments(data.id, staff, data.reason ?? "reassigned", data.note ?? "");
  });

export const advancePatient = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const p = await loadPatient(data.id);
    const reason = advanceBlockReason(p.rule);
    if (reason) throw new Refusal(reason);
    await auditedQuery(
      `update patients set journey_step = journey_step + 1, updated_at = now(),
              care_start = case when journey_step = 4 then now() else care_start end,
              -- Closure releases the caregiver and backup (shift logs keep who cared for the patient).
              caregiver_id = case when journey_step + 1 >= $3 then null else caregiver_id end,
              backup_id = case when journey_step + 1 >= $3 then null else backup_id end
        where id = $1 and journey_step = $2 returning id`, [data.id, p.journey_step, CLOSURE_STEP],
      { actor: staff, action: "patient.journey_advanced", targetType: "patient", details: { fields: ["journey_step"] } });
    if (p.journey_step + 1 >= CLOSURE_STEP) await syncAssignments(data.id, staff, "care_closed");
    else if (p.caregiver_id) await refreshRosterStatus([p.caregiver_id], staff); // care starting → Deployed
  });

export const logNurseVisit = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const p = await loadPatient(data.id);
    if (!p.care_start) throw new Refusal("Nurse supervision visits start once care has begun.");
    if (careClosed(p.journey_step)) throw new Refusal("Care has closed for this patient.");
    await auditedQuery(
      `update patients set last_nurse_visit = now(), updated_at = now() where id = $1 returning id`, [data.id],
      { actor: staff, action: "patient.nurse_visit", targetType: "patient", details: { fields: ["last_nurse_visit"] } });
  });

// ---- Daily care log ----
export const addShiftLog = createServerFn({ method: "POST" })
  .validator(z.object({
    patientId: id, bp: text(20), spo2: text(10), meals: text(300), meds: text(300), mood: text(100), notes: text(2000),
  }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const p = await loadPatient(data.patientId);
    if (careClosed(p.journey_step)) throw new Refusal("Care has closed for this patient, so no new daily logs.");
    if (!p.caregiver_id) throw new Refusal("Only placed patients (with a caregiver) have daily care logs.");
    await auditedQuery(
      `insert into shift_logs (patient_id, caregiver_id, bp, spo2, meals, meds, mood, notes, recorded_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`, [data.patientId, p.caregiver_id, data.bp, data.spo2, data.meals, data.meds, data.mood, data.notes, staff.id],
      { actor: staff, action: "shift.created", targetType: "shift" });
    const [pt] = await query<{ name: string }>(`select name from patients where id = $1`, [data.patientId]);
    await notifyFamily("daily_report", data.patientId,
      dailyReportMessage({ patientName: pt?.name ?? "Patient", date: new Date().toISOString(), ...data }, baseUrl()));
  });

// ---- Incidents ----
export const addIncident = createServerFn({ method: "POST" })
  .validator(z.object({ patientId: id, severity: z.enum(["Red", "Amber", "Green"]), kind: text(100).min(1), description: text(2000) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await loadPatient(data.patientId);
    await auditedQuery(
      `insert into incidents (patient_id, severity, kind, description, reported_by) values ($1, $2, $3, $4, $5) returning id`, [data.patientId, data.severity, data.kind, data.description, staff.id],
      { actor: staff, action: "incident.created", targetType: "incident" });
    if (data.severity !== "Green") {
      const [pt] = await query<{ name: string }>(`select name from patients where id = $1`, [data.patientId]);
      await notifyFamily("incident_family", data.patientId,
        incidentFamilyMessage({ patientName: pt?.name ?? "Patient", severity: data.severity, kind: data.kind }, baseUrl()));
    }
  });

export const setIncidentResolved = createServerFn({ method: "POST" })
  .validator(z.object({ id, resolved: z.boolean() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await auditedQuery(
      `update incidents set resolved_at = case when $2 then now() else null end where id = $1 returning id`, [data.id, data.resolved],
      { actor: staff, action: "incident.status_changed", targetType: "incident", details: { fields: ["resolved"] } });
  });

// ---- Complaints ----
export const addComplaint = createServerFn({ method: "POST" })
  .validator(z.object({ patientId: id, text: text(2000).min(1) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await loadPatient(data.patientId);
    await auditedQuery(
      `insert into complaints (patient_id, text, logged_by) values ($1, $2, $3) returning id`, [data.patientId, data.text, staff.id],
      { actor: staff, action: "complaint.created", targetType: "complaint" });
  });

export const setComplaintState = createServerFn({ method: "POST" })
  .validator(z.object({ id, field: z.enum(["acknowledged", "resolved"]), value: z.boolean() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const column = data.field === "acknowledged" ? "acknowledged_at" : "resolved_at";
    await auditedQuery(
      `update complaints set ${column} = case when $2 then coalesce(${column}, now()) else null end where id = $1 returning id`, [data.id, data.value],
      { actor: staff, action: "complaint.status_changed", targetType: "complaint", details: { fields: [data.field] } });
  });

// ---- Family portal access ----
export const addFamilyContact = createServerFn({ method: "POST" })
  .validator(z.object({ patientId: id, name: text(100).min(1), relationship: text(50), phone: text(30).min(6) }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    await loadPatient(data.patientId);
    // SOP: intake before family access. Before migration 008 the key is absent and the gate is skipped.
    const [row] = await query<{ has: boolean; intake: unknown }>(
      `select to_jsonb(p) ? 'intake' as has, to_jsonb(p) -> 'intake' as intake from patients p where id = $1`, [data.patientId]);
    if (row?.has) {
      const block = familyAccessBlockReason(row.intake ? intakeSchema.parse(row.intake) : null);
      if (block) throw new Refusal(block);
    }
    const phone = normalizePhone(data.phone);
    if (!phone) throw new Refusal("Enter the mobile number with its country code, e.g. +1 408 555 0142 (Indian numbers can skip +91).");
    await auditedQuery(
      `insert into family_contacts (patient_id, name, relationship, phone, created_by) values ($1, $2, $3, $4, $5)
       on conflict (patient_id, phone) do update set name = excluded.name, relationship = excluded.relationship, active = true returning id`, [data.patientId, data.name, data.relationship, phone, staff.id],
      { actor: staff, action: "family.access_granted", targetType: "family_contact", details: { fields: ["name", "relationship", "active"] } });
  });

export const removeFamilyContact = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    // Kept (inactive) so concerns they raised stay attributed; access ends on their next request.
    await auditedQuery(
      `update family_contacts set active = false where id = $1 returning id`, [data.id],
      { actor: staff, action: "family.access_removed", targetType: "family_contact", details: { fields: ["active"] } });
  });

// ---- Notifications log ----
export type NotificationRow = {
  id: string; kind: string; channel: string; recipient: string; subject: string; body: string;
  status: "pending" | "sent" | "failed" | "skipped"; error: string | null; created_at: string; patient: string | null;
};
export const listNotifications = createServerFn({ method: "GET" }).handler(async () => {
  await requireStaff();
  return query<NotificationRow>(
    `select n.id, n.kind, n.channel, n.recipient, n.subject, n.body, n.status, n.error,
            to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at, p.name as patient
       from notifications n left join patients p on p.id = n.patient_id
      order by n.created_at desc limit 200`,
  );
});
