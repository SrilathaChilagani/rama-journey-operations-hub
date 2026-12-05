// Payments ledger rules, shared by the console and the server. Money is whole paise.
// The ledger is append-only: a mistake is cancelled by a 'reversal' entry, never edited away.
import type { PlanSettlement } from "./care-plan";

export const PAYMENT_METHODS = { upi: "UPI", bank_transfer: "Bank transfer (NEFT/IMPS)", card: "Card", other: "Other" } as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
export type PaymentKind = "received" | "refund" | "reversal";

export type Payment = {
  id: string; patientId: string; carePlanId: string | null; kind: PaymentKind; amountPaise: number; method: PaymentMethod;
  reference: string; paidOn: string; payer: string; invoiceRef: string; note: string; reversesId: string | null;
  recordedBy: string | null; createdAt: string;
  /** The console invoice this payment settles (optional). */
  invoiceId: string | null;
};

/** Refunds must be paid within 7 working days of the settlement (policy B6). */
export const REFUND_WORKING_DAYS = 7;

/** Add working days (Mon–Fri; Indian public holidays not counted) to a YYYY-MM-DD date. */
export function addWorkingDays(date: string, days: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

/** Entries that still count: anything not cancelled by a reversal (reversals themselves never count). */
export function effective(payments: Payment[]): Payment[] {
  const reversed = new Set(payments.filter((p) => p.kind === "reversal" && p.reversesId).map((p) => p.reversesId!));
  return payments.filter((p) => p.kind !== "reversal" && !reversed.has(p.id));
}

export const isReversed = (p: Payment, all: Payment[]) => all.some((x) => x.kind === "reversal" && x.reversesId === p.id);

/** Money in and out for a set of entries (a patient's, or one plan's). */
export function ledgerTotals(payments: Payment[]) {
  const live = effective(payments);
  const received = live.filter((p) => p.kind === "received").reduce((s, p) => s + p.amountPaise, 0);
  const refunded = live.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amountPaise, 0);
  return { received, refunded, net: received - refunded };
}

/**
 * Where a package's early-end settlement stands against the ledger. `planPayments` = this plan's entries.
 * Refund owed = the settlement's refund less refunds already paid for the plan (a negative number means
 * more was refunded than owed — to recover). Family owes = the settlement's balance due less anything
 * received for the plan beyond what the settlement counted as paid.
 */
export function settlementStatus(s: PlanSettlement, planPayments: Payment[], today: string) {
  const { received, refunded } = ledgerTotals(planPayments);
  const refundOwed = s.refundPaise - refunded;
  const familyOwes = Math.max(0, s.balanceDuePaise - Math.max(0, received - s.paidPaise));
  const refundDueBy = addWorkingDays(s.createdAt.slice(0, 10), REFUND_WORKING_DAYS);
  return {
    refunded, refundOwed: Math.max(0, refundOwed), overRefunded: Math.max(0, -refundOwed), familyOwes, refundDueBy,
    refundOverdue: refundOwed > 0 && today > refundDueBy,
  };
}

/** Working days from `from` to `to` (Mon–Fri; 0 if `to` is today or earlier). */
export function workingDaysUntil(from: string, to: string): number {
  if (to <= from) return 0;
  let n = 0;
  const d = new Date(`${from}T00:00:00Z`);
  while (d.toISOString().slice(0, 10) < to) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

export type RefundStaffKind = "staff_soon" | "staff_due" | "staff_overdue";
/** Which staff refund reminder is due today: 2 working days before the deadline (once), on it (once),
 *  then every working day it's overdue — until the refund is paid. Nothing on weekends. */
export function refundStaffReminder(refundOwed: number, dueBy: string, today: string, sentOnce: Set<RefundStaffKind>, sentToday: boolean): RefundStaffKind | null {
  if (refundOwed <= 0) return null;
  const wd = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (wd === 0 || wd === 6) return null;
  if (today > dueBy) return sentToday ? null : "staff_overdue";
  if (today === dueBy) return sentOnce.has("staff_due") ? null : "staff_due";
  if (workingDaysUntil(today, dueBy) <= 2) return sentOnce.has("staff_soon") ? null : "staff_soon";
  return null;
}

export type RefundNoticeKind = "scheduled" | "paid" | RefundStaffKind;
export type RefundNotice = { id: string; settlementId: string; paymentId: string | null; kind: RefundNoticeKind; onDay: string; recipients: number; sentAt: string };
