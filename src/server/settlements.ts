// Package ended early — settlement under policy B4 (server only). Every figure is recalculated here
// from the rules in src/lib/care-plan.ts; the browser's numbers are only a preview.
import { daysUsed as countDays, earlyEndSettlement, PACKAGE_DAYS, type PlanSettlement } from "@/lib/care-plan";
import { Refusal } from "@/lib/errors";
import { auditedQuery } from "./audit";
import type { Staff } from "./auth";
import { getPlan } from "./care-plans";
import { query } from "./db";

type Row = {
  id: string; care_plan_id: string; patient_id: string; ended_on: string; package_days: number; days_used: number; paid_paise: string | number;
  standard_daily_paise: string | number; notice_days: number; used_charge_paise: string | number; notice_charge_paise: string | number;
  care_charge_paise: string | number; other_deductions_paise: string | number; deduction_note: string; refund_paise: string | number;
  balance_due_paise: string | number; waiver_note: string; created_by: string | null; created_at: Date | string;
  voided_at: Date | string | null; voided_by: string | null; void_reason: string; replaces_id: string | null;
};
const toSettlement = (r: Row): PlanSettlement => ({
  id: r.id, carePlanId: r.care_plan_id, patientId: r.patient_id, endedOn: r.ended_on, packageDays: r.package_days, daysUsed: r.days_used,
  paidPaise: Number(r.paid_paise), standardDailyPaise: Number(r.standard_daily_paise), noticeDays: r.notice_days,
  usedChargePaise: Number(r.used_charge_paise), noticeChargePaise: Number(r.notice_charge_paise), careChargePaise: Number(r.care_charge_paise),
  otherDeductionsPaise: Number(r.other_deductions_paise), deductionNote: r.deduction_note, refundPaise: Number(r.refund_paise),
  balanceDuePaise: Number(r.balance_due_paise), waiverNote: r.waiver_note, createdBy: r.created_by, createdAt: new Date(r.created_at).toISOString(),
  voidedAt: r.voided_at ? new Date(r.voided_at).toISOString() : null, voidedBy: r.voided_by, voidReason: r.void_reason ?? "", replacesId: r.replaces_id,
});
const SELECT = `select s.*, s.ended_on::text as ended_on, u.name as created_by, v.name as voided_by
  from plan_settlements s left join staff_users u on u.id = s.created_by left join staff_users v on v.id = s.voided_by`;

export async function listSettlements(): Promise<PlanSettlement[]> {
  return (await query<Row>(`${SELECT} order by s.created_at desc limit 1000`)).map(toSettlement);
}
export async function getSettlement(id: string): Promise<PlanSettlement | null> {
  const [r] = await query<Row>(`${SELECT} where s.id = $1`, [id]);
  return r ? toSettlement(r) : null;
}

export type SettleInput = {
  carePlanId: string; endedOn: string; daysUsed: number; paidPaise: number; standardDailyPaise: number;
  noticeWaived: boolean; waiverNote: string; otherDeductionsPaise: number; deductionNote: string;
};

export async function settleEarlyEnd(actor: Staff, input: SettleInput): Promise<{ id: string }> {
  const plan = await getPlan(input.carePlanId);
  if (!plan) throw new Refusal("That care plan no longer exists. Refresh the page.");
  if (plan.status !== "accepted") throw new Refusal("Only an accepted plan can be settled.");
  const packageDays = PACKAGE_DAYS[plan.package];
  if (!packageDays) throw new Refusal("Early-end settlement applies to 7, 15 and 30-day packages only.");
  const [done] = await query<{ id: string }>(`select id from plan_settlements where care_plan_id = $1 and voided_at is null`, [plan.id]);
  if (done) throw new Refusal("This package has already been settled. An admin can void the settlement to correct it.");
  const [voided] = await query<{ id: string }>(`select id from plan_settlements where care_plan_id = $1 and voided_at is not null order by voided_at desc limit 1`, [plan.id]);
  if (!plan.startOn) throw new Refusal("The plan has no start date to count days from.");
  if (input.endedOn < plan.startOn) throw new Refusal("The last day of care can't be before the start date.");
  if (input.daysUsed > packageDays) throw new Refusal(`Days used can't be more than the ${packageDays}-day package.`);
  if (input.daysUsed > countDays(plan.startOn, input.endedOn)) throw new Refusal("Days used can't be more than the days between the start and the last day of care.");
  const waiverNote = input.noticeWaived ? input.waiverNote.trim() : "";
  if (input.noticeWaived && !waiverNote) throw new Refusal("Waiving the notice charge needs a written reason (policy B12).");
  const deductionNote = input.deductionNote.trim();
  if (input.otherDeductionsPaise > 0 && !deductionNote) throw new Refusal("Say what the other deductions are for (unpaid dues, damage…).");
  const s = earlyEndSettlement({ packageDays, daysUsed: input.daysUsed, paidPaise: input.paidPaise, standardDailyPaise: input.standardDailyPaise, noticeWaived: input.noticeWaived, otherDeductionsPaise: input.otherDeductionsPaise });
  const [row] = await auditedQuery<{ id: string }>(
    `insert into plan_settlements (care_plan_id, patient_id, ended_on, package_days, days_used, paid_paise, standard_daily_paise, notice_days,
            used_charge_paise, notice_charge_paise, care_charge_paise, other_deductions_paise, deduction_note, refund_paise, balance_due_paise, waiver_note, created_by, replaces_id)
     values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) returning id`,
    [plan.id, plan.patientId, input.endedOn, packageDays, s.daysUsed, input.paidPaise, input.standardDailyPaise, s.noticeDays,
      s.usedCharge, s.noticeCharge, s.careCharge, s.otherDeductions, deductionNote.slice(0, 500), s.refund, s.balanceDue, waiverNote.slice(0, 500), actor.id, voided?.id ?? null],
    { actor, action: "care_plan.settled", targetType: "care_plan", ...(input.noticeWaived ? { details: { fields: ["price"] } } : {}) });
  return { id: row!.id };
}

/** Void a wrong settlement so a corrected one can be recorded (admins only, reason required). Both stay on record. */
export async function voidSettlement(actor: Staff, id: string, reason: string): Promise<void> {
  if (actor.role !== "admin") throw new Refusal("Only admins can void a settlement.");
  if (!reason.trim()) throw new Refusal("Say why the settlement is being voided.");
  const done = await auditedQuery(
    `update plan_settlements set voided_at = now(), voided_by = $2, void_reason = $3 where id = $1 and voided_at is null returning id`,
    [id, actor.id, reason.trim().slice(0, 500)],
    { actor, action: "care_plan.settlement_voided", targetType: "care_plan" });
  if (!done.length) throw new Refusal("That settlement is already voided, or no longer exists.");
}
