// Invoices and due dates (policies B1/B2), shared by the console, the family portal and the server.
// Money is whole paise. Invoices are numbered per Indian financial year (April–March), gapless,
// never reused; once issued they can't be edited — an admin cancels with a reason and re-issues.
import { quoteTotals, type LineItem } from "./care-plan";
import { effective, type Payment } from "./payments";

/** B2: due 3 days after the invoice date. */
export const INVOICE_DUE_DAYS = 3;

/** "2026-12-04" → "26-27" (financial year April–March). */
export function financialYear(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}
export const invoiceNumber = (fy: string, seq: number) => `RC/${fy}/${String(seq).padStart(4, "0")}`;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** First and last day of the calendar month after `date` — monthly plans bill the next month in advance (B1). */
export function nextMonth(date: string): { start: string; end: string } {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)); // 1–12
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const mm = String(nm).padStart(2, "0");
  return { start: `${ny}-${mm}-01`, end: `${ny}-${mm}-${String(last).padStart(2, "0")}` };
}

export const periodsOverlap = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start <= b.end && b.start <= a.end;

export type Invoice = {
  id: string; number: string; patientId: string; carePlanId: string | null; issuedOn: string; periodStart: string; periodEnd: string;
  dueOn: string; billTo: string; lineItems: LineItem[]; discountPaise: number; gstPercent: number; subtotalPaise: number; gstPaise: number;
  totalPaise: number; notes: string; extra: boolean; status: "issued" | "cancelled"; cancelledAt: string | null; cancelledBy: string | null;
  cancelReason: string; createdBy: string | null; createdAt: string;
};

export const invoiceTotals = (lines: LineItem[], discountPaise: number, gstPercent: number) => {
  const t = quoteTotals(lines, discountPaise, gstPercent);
  return { subtotal: t.subtotal, discount: t.discount, gst: t.gst, total: t.total };
};

export type InvoiceStage = "cancelled" | "paid" | "due" | "reminder" | "call" | "pause_notice";
/** B2 follow-up for an unpaid invoice: reminder the day after it's due, a call on day 3, 48 h pause notice from day 7. */
export const STAGE_LABEL: Record<InvoiceStage, string> = {
  cancelled: "Cancelled", paid: "Paid", due: "Due",
  reminder: "Overdue — send a reminder", call: "Overdue 3+ days — call the family", pause_notice: "Overdue 7+ days — give 48 h pause notice",
};

/** Where an invoice stands against payments recorded for it (reversed entries don't count). */
export function invoiceStatus(inv: Invoice, payments: Payment[], today: string) {
  const live = effective(payments.filter((p) => p.invoiceId === inv.id));
  const paid = live.filter((p) => p.kind === "received").reduce((s, p) => s + p.amountPaise, 0);
  const balance = Math.max(0, inv.totalPaise - paid);
  const lastPaidOn = live.filter((p) => p.kind === "received").map((p) => p.paidOn).sort().at(-1) ?? null;
  const daysOverdue = balance > 0 ? Math.max(0, daysBetween(inv.dueOn, today)) : 0;
  const stage: InvoiceStage = inv.status === "cancelled" ? "cancelled" : balance === 0 ? "paid"
    : daysOverdue >= 7 ? "pause_notice" : daysOverdue >= 3 ? "call" : daysOverdue >= 1 ? "reminder" : "due";
  // Paid late = settled after the due date, or still unpaid past it.
  const late = inv.status === "issued" && ((balance === 0 && !!lastPaidOn && lastPaidOn > inv.dueOn) || (balance > 0 && today > inv.dueOn));
  return { paid, balance, daysOverdue, stage, late, partlyPaid: paid > 0 && balance > 0 };
}

/** B2: two late invoices in the last 6 months → the plan moves to paying 14 days in advance. */
export function lateInLastSixMonths(invoices: Invoice[], payments: Payment[], today: string): number {
  const since = addDays(today, -183);
  return invoices.filter((i) => i.dueOn >= since && invoiceStatus(i, payments, today).late).length;
}

// ---- Automatic payment reminders (policy B2) ----
export type ReminderKind = "issued" | "due" | "overdue_1" | "overdue_3" | "pause_staff_alert" | "pause_notice" | "manual";
export type InvoiceReminder = { id: string; invoiceId: string; kind: ReminderKind; recipients: number; sentBy: string | null; sentAt: string };
export const REMINDER_LABEL: Record<ReminderKind, string> = {
  issued: "New-invoice message (WhatsApp)", due: "Due-date reminder (WhatsApp)", overdue_1: "Overdue reminder (WhatsApp)", overdue_3: "Second reminder (WhatsApp) + staff told to call",
  pause_staff_alert: "Staff told a pause notice is due", pause_notice: "48-hour pause notice (WhatsApp)", manual: "Reminder sent by staff",
};
/** Hours of notice before care pauses (B2). */
export const PAUSE_NOTICE_HOURS = 48;

/** The automatic step due today for an unpaid invoice, or null. Each step happens once; if a day was
 *  missed the run catches up with the current step rather than sending old ones. */
export function nextAutomaticReminder(
  inv: Pick<Invoice, "status" | "dueOn">, st: { balance: number; daysOverdue: number }, today: string, sent: Set<ReminderKind>,
): ReminderKind | null {
  if (inv.status !== "issued" || st.balance <= 0) return null;
  if (st.daysOverdue >= 7) return sent.has("pause_staff_alert") ? null : "pause_staff_alert";
  if (st.daysOverdue >= 3) return sent.has("overdue_3") ? null : "overdue_3";
  if (st.daysOverdue >= 1) return sent.has("overdue_1") ? null : "overdue_1";
  if (today === inv.dueOn) return sent.has("due") ? null : "due";
  // The new-invoice message normally goes when the invoice is issued; if that didn't reach anyone
  // (WhatsApp down, template pending), the daily run retries it until the due date.
  if (today < inv.dueOn && !sent.has("issued")) return "issued";
  return null;
}

export const billingHoldActive = (p: { billingHoldUntil: string | null }, today: string) => !!p.billingHoldUntil && p.billingHoldUntil >= today;
