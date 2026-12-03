// Care plans & quotes (server only). One plan can be open (draft or sent) per patient; accepting a
// plan supersedes the previous accepted version. Totals are always recalculated here.
import { PLAN_SERVICE_IDS, SHIFT_PATTERNS, planFieldsSchema, planMissing, quoteTotals, type AcceptMethod, type CarePlan, type PlanFields } from "@/lib/care-plan";
import { careClosed } from "@/lib/care-rules";
import { Refusal } from "@/lib/errors";
import { auditedQuery, recordAudit } from "./audit";
import type { Staff } from "./auth";
import { query } from "./db";

type Row = {
  id: string; patient_id: string; version: number; status: CarePlan["status"]; goals: string; routine: string; shift_pattern: string;
  services: string[]; red_flags: string; start_on: string | null; package: string; line_items: unknown; discount_paise: string | number;
  gst_percent: number; subtotal_paise: string | number; total_paise: string | number; valid_until: string | null; notes: string; price_note: string;
  sent_at: Date | string | null; accepted_at: Date | string | null; accepted_by: string | null; accepted_method: AcceptMethod | null;
  declined_reason: string; created_by: string | null; created_at: Date | string; updated_at: Date | string;
};
const iso = (v: Date | string | null) => (v == null ? null : new Date(v).toISOString());
const SELECT = `select c.id, c.patient_id, c.version, c.status, c.goals, c.routine, c.shift_pattern, c.services, c.red_flags,
  c.start_on::text as start_on, c.package, c.line_items, c.discount_paise, c.gst_percent, c.subtotal_paise, c.total_paise,
  c.valid_until::text as valid_until, c.notes, c.price_note, c.sent_at, c.accepted_at, c.accepted_by, c.accepted_method, c.declined_reason,
  u.name as created_by, c.created_at, c.updated_at
  from care_plans c left join staff_users u on u.id = c.created_by`;

function toPlan(r: Row): CarePlan {
  // Ignore any stored id no longer in the lists, so one old value can't break the console.
  const fields = planFieldsSchema.parse({
    goals: r.goals, routine: r.routine, shiftPattern: (SHIFT_PATTERNS as readonly string[]).includes(r.shift_pattern) ? r.shift_pattern : "",
    services: (r.services ?? []).filter((x) => (PLAN_SERVICE_IDS as readonly string[]).includes(x)), redFlags: r.red_flags, startOn: r.start_on,
    package: r.package, lineItems: r.line_items, discountPaise: Number(r.discount_paise), gstPercent: r.gst_percent, validUntil: r.valid_until, notes: r.notes, priceNote: r.price_note ?? "",
  });
  return {
    ...fields, id: r.id, patientId: r.patient_id, version: r.version, status: r.status,
    subtotalPaise: Number(r.subtotal_paise), totalPaise: Number(r.total_paise),
    sentAt: iso(r.sent_at), acceptedAt: iso(r.accepted_at), acceptedBy: r.accepted_by, acceptedMethod: r.accepted_method,
    declinedReason: r.declined_reason, createdBy: r.created_by, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
  };
}

export async function listPlanRows(patientId: string | null): Promise<CarePlan[]> {
  const rows = await query<Row>(`${SELECT} where ($1::uuid is null or c.patient_id = $1::uuid) order by c.patient_id, c.version desc limit 2000`, [patientId]);
  return rows.map(toPlan);
}

export async function getPlan(id: string): Promise<CarePlan | null> {
  const [r] = await query<Row>(`${SELECT} where c.id = $1`, [id]);
  return r ? toPlan(r) : null;
}

async function patientOpen(patientId: string) {
  const [p] = await query<{ journey_step: number }>(`select journey_step from patients where id = $1`, [patientId]);
  if (!p) throw new Refusal("That patient no longer exists. Refresh the page.");
  if (careClosed(p.journey_step)) throw new Refusal("Care has closed for this patient.");
  if (p.journey_step < 2) throw new Refusal("A care plan follows the nurse's home assessment (step 2).");
}

/** Create the open draft, or update it. Editing a plan that was sent puts it back to draft. */
export async function savePlan(actor: Staff, patientId: string, raw: PlanFields): Promise<{ id: string }> {
  await patientOpen(patientId);
  const f = planFieldsSchema.parse(raw);
  const t = quoteTotals(f.lineItems, f.discountPaise, f.gstPercent);
  const values = [f.goals, f.routine, f.shiftPattern, JSON.stringify(f.services), f.redFlags, f.startOn, f.package,
    JSON.stringify(f.lineItems), t.discount, f.gstPercent, t.subtotal, t.total, f.validUntil, f.notes, f.priceNote];
  const [open] = await query<{ id: string }>(`select id from care_plans where patient_id = $1 and status in ('draft', 'sent')`, [patientId]);
  if (open) {
    await auditedQuery(
      `update care_plans set goals = $2, routine = $3, shift_pattern = $4, services = $5::jsonb, red_flags = $6, start_on = $7::date,
              package = $8, line_items = $9::jsonb, discount_paise = $10, gst_percent = $11, subtotal_paise = $12, total_paise = $13,
              valid_until = $14::date, notes = $15, price_note = $16, status = 'draft', sent_at = null, updated_at = now()
        where id = $1 returning id`, [open.id, ...values],
      { actor, action: "care_plan.saved", targetType: "care_plan", details: { fields: ["care_plan"] } });
    return { id: open.id };
  }
  const [row] = await auditedQuery<{ id: string }>(
    `insert into care_plans (patient_id, version, goals, routine, shift_pattern, services, red_flags, start_on, package, line_items,
            discount_paise, gst_percent, subtotal_paise, total_paise, valid_until, notes, price_note, created_by)
     values ($1, (select coalesce(max(version), 0) + 1 from care_plans where patient_id = $1), $2, $3, $4, $5::jsonb, $6, $7::date, $8,
             $9::jsonb, $10, $11, $12, $13, $14::date, $15, $16, $17) returning id`, [patientId, ...values, actor.id],
    { actor, action: "care_plan.saved", targetType: "care_plan", details: { fields: ["care_plan"] } });
  return { id: row!.id };
}

async function openPlan(id: string): Promise<CarePlan> {
  const plan = await getPlan(id);
  if (!plan) throw new Refusal("That care plan no longer exists. Refresh the page.");
  if (plan.status !== "draft" && plan.status !== "sent") throw new Refusal(`This plan is already ${plan.status}.`);
  return plan;
}

export async function sendPlan(actor: Staff, id: string): Promise<void> {
  const plan = await openPlan(id);
  const missing = planMissing(plan);
  if (missing.length) throw new Refusal(`Before sending, add: ${missing.join(", ")}.`);
  await auditedQuery(`update care_plans set status = 'sent', sent_at = now(), updated_at = now() where id = $1 returning id`, [id],
    { actor, action: "care_plan.sent", targetType: "care_plan" });
}

/** Staff record acceptance (actor = staff) or a family member accepts in the portal (actor = null). */
export async function acceptPlan(actor: Staff | null, id: string, acceptedBy: string, method: AcceptMethod): Promise<void> {
  const plan = await openPlan(id);
  if (method === "family_portal" && plan.status !== "sent") throw new Refusal("This plan isn't ready for you to accept yet.");
  const missing = planMissing(plan);
  if (missing.length) throw new Refusal(`The plan is missing: ${missing.join(", ")}.`);
  if (!acceptedBy.trim()) throw new Refusal("Who accepted the plan?");
  await query(`update care_plans set status = 'superseded', updated_at = now() where patient_id = $1 and status = 'accepted'`, [plan.patientId]);
  const sql = `update care_plans set status = 'accepted', accepted_at = now(), accepted_by = $2, accepted_method = $3, updated_at = now()
                where id = $1 and status in ('draft', 'sent') returning id`;
  if (actor) await auditedQuery(sql, [id, acceptedBy.trim().slice(0, 100), method], { actor, action: "care_plan.accepted", targetType: "care_plan" });
  else {
    await query(sql, [id, acceptedBy.trim().slice(0, 100), method]);
    await recordAudit({ actor: null, action: "care_plan.accepted", targetType: "care_plan", targetId: id });
  }
}

export async function declinePlan(actor: Staff, id: string, reason: string): Promise<void> {
  await openPlan(id);
  await auditedQuery(`update care_plans set status = 'declined', declined_reason = $2, updated_at = now() where id = $1 returning id`,
    [id, reason.trim().slice(0, 300)], { actor, action: "care_plan.declined", targetType: "care_plan" });
}

/** Start a new version from the latest plan (accepted or declined). */
export async function revisePlan(actor: Staff, patientId: string): Promise<{ id: string }> {
  await patientOpen(patientId);
  const [open] = await query<{ id: string }>(`select id from care_plans where patient_id = $1 and status in ('draft', 'sent')`, [patientId]);
  if (open) return open;
  const [latest] = await listPlanRows(patientId);
  if (!latest) throw new Refusal("There's no plan to revise yet.");
  const { id } = await savePlan(actor, patientId, latest);
  await recordAudit({ actor, action: "care_plan.revised", targetType: "care_plan", targetId: id });
  return { id };
}
