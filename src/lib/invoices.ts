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
