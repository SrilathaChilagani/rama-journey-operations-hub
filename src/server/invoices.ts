// Invoices (server only), policies B1/B2. Numbers come from invoice_counters in the same statement
// that inserts the invoice, so they're gapless and never reused, even with two staff at once.
// The database refuses any change to an issued invoice except cancellation (migration 015).
import { lineItemSchema } from "@/lib/care-plan";
import { Refusal } from "@/lib/errors";
import { financialYear, invoiceTotals, periodsOverlap, type Invoice } from "@/lib/invoices";
import { todayIST } from "@/lib/leads";
import { ledgerTotals } from "@/lib/payments";
import { auditedQuery, recordAudit } from "./audit";
import type { Staff } from "./auth";
import { query } from "./db";
import { listPayments } from "./payments";

type Row = {
  id: string; number: string; patient_id: string; care_plan_id: string | null; issued_on: string; period_start: string; period_end: string;
  due_on: string; bill_to: string; line_items: unknown; discount_paise: string | number; gst_percent: number; subtotal_paise: string | number;
  gst_paise: string | number; total_paise: string | number; notes: string; extra: boolean; status: Invoice["status"];
  cancelled_at: Date | string | null; cancelled_by: string | null; cancel_reason: string; created_by: string | null; created_at: Date | string;
};
const toInvoice = (r: Row): Invoice => ({
  id: r.id, number: r.number, patientId: r.patient_id, carePlanId: r.care_plan_id, issuedOn: r.issued_on, periodStart: r.period_start,
  periodEnd: r.period_end, dueOn: r.due_on, billTo: r.bill_to, lineItems: lineItemSchema.array().parse(r.line_items),
  discountPaise: Number(r.discount_paise), gstPercent: r.gst_percent, subtotalPaise: Number(r.subtotal_paise), gstPaise: Number(r.gst_paise),
  totalPaise: Number(r.total_paise), notes: r.notes, extra: r.extra, status: r.status,
  cancelledAt: r.cancelled_at ? new Date(r.cancelled_at).toISOString() : null, cancelledBy: r.cancelled_by, cancelReason: r.cancel_reason,
  createdBy: r.created_by, createdAt: new Date(r.created_at).toISOString(),
});
const SELECT = `select i.*, i.issued_on::text as issued_on, i.period_start::text as period_start, i.period_end::text as period_end,
  i.due_on::text as due_on, u.name as created_by, v.name as cancelled_by
  from invoices i left join staff_users u on u.id = i.created_by left join staff_users v on v.id = i.cancelled_by`;

export async function listInvoices(patientId: string | null = null): Promise<Invoice[]> {
  const rows = await query<Row>(`${SELECT} where ($1::uuid is null or i.patient_id = $1::uuid) order by i.issued_on desc, i.seq desc limit 3000`, [patientId]);
  return rows.map(toInvoice);
}
export async function getInvoice(id: string): Promise<Invoice | null> {
  const [r] = await query<Row>(`${SELECT} where i.id = $1`, [id]);
  return r ? toInvoice(r) : null;
}

export type InvoiceInput = {
  patientId: string; carePlanId: string | null; issuedOn: string; periodStart: string; periodEnd: string; dueOn: string; billTo: string;
  lineItems: unknown; discountPaise: number; gstPercent: 0 | 5 | 12 | 18; notes: string; extra: boolean;
};

export async function createInvoice(actor: Staff, input: InvoiceInput): Promise<{ id: string; number: string }> {
  const lines = lineItemSchema.array().min(1, "Add at least one line.").max(30).parse(input.lineItems);
  if (input.issuedOn > todayIST()) throw new Refusal("The invoice date can't be in the future.");
  if (input.periodEnd < input.periodStart) throw new Refusal("The billing period ends before it starts.");
  if (input.dueOn < input.issuedOn) throw new Refusal("The due date can't be before the invoice date.");
  if (!input.billTo.trim()) throw new Refusal("Who is the invoice addressed to?");
  const [p] = await query<{ id: string }>(`select id from patients where id = $1`, [input.patientId]);
  if (!p) throw new Refusal("That patient no longer exists. Refresh the page.");
  if (input.carePlanId) {
    const [plan] = await query<{ status: string }>(`select status from care_plans where id = $1 and patient_id = $2`, [input.carePlanId, input.patientId]);
    if (!plan) throw new Refusal("That care plan doesn't belong to this patient.");
    if (plan.status !== "accepted") throw new Refusal("Invoices are raised against the accepted care plan.");
  }
  if (!input.extra) {
    const clash = (await listInvoices(input.patientId)).find((i) => i.status === "issued" && !i.extra && periodsOverlap({ start: i.periodStart, end: i.periodEnd }, { start: input.periodStart, end: input.periodEnd }));
    if (clash) throw new Refusal(`${clash.number} already bills ${clash.periodStart} to ${clash.periodEnd}. Change the period, or mark this as an extra invoice (e.g. extra hours or equipment).`);
  }
  const t = invoiceTotals(lines, input.discountPaise, input.gstPercent);
  if (t.total <= 0) throw new Refusal("The invoice total must be more than zero.");
  const fy = financialYear(input.issuedOn);
  const [row] = await query<{ id: string; number: string }>(
    `with c as (insert into invoice_counters (fy, last_no) values ($1, 1)
                on conflict (fy) do update set last_no = invoice_counters.last_no + 1 returning last_no)
     insert into invoices (number, fy, seq, patient_id, care_plan_id, issued_on, period_start, period_end, due_on, bill_to, line_items,
                           discount_paise, gst_percent, subtotal_paise, gst_paise, total_paise, notes, extra, created_by)
     select 'RC/' || $1 || '/' || lpad(c.last_no::text, 4, '0'), $1, c.last_no, $2, $3, $4::date, $5::date, $6::date, $7::date, $8, $9::jsonb,
            $10, $11, $12, $13, $14, $15, $16, $17 from c
     returning id, number`,
    [fy, input.patientId, input.carePlanId, input.issuedOn, input.periodStart, input.periodEnd, input.dueOn, input.billTo.trim().slice(0, 200),
      JSON.stringify(lines), t.discount, input.gstPercent, t.subtotal, t.gst, t.total, input.notes.trim().slice(0, 1000), input.extra, actor.id]);
  await recordAudit({ actor, action: "invoice.issued", targetType: "invoice", targetId: row!.id });
  return row!;
}

/** Admins cancel a wrong invoice (reason required); the number is never reused. Payments must be moved first. */
export async function cancelInvoice(actor: Staff, id: string, reason: string): Promise<void> {
  if (actor.role !== "admin") throw new Refusal("Only admins can cancel an invoice.");
  if (!reason.trim()) throw new Refusal("Say why the invoice is being cancelled.");
  const inv = await getInvoice(id);
  if (!inv) throw new Refusal("That invoice no longer exists. Refresh the page.");
  if (inv.status === "cancelled") throw new Refusal("That invoice is already cancelled.");
  const applied = ledgerTotals((await listPayments(inv.patientId)).filter((p) => p.invoiceId === id)).received;
  if (applied > 0) throw new Refusal("Payments are applied to this invoice. Reverse them (and record them against the new invoice) before cancelling.");
  await auditedQuery(`update invoices set status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1 returning id`,
    [id, actor.id, reason.trim().slice(0, 500)], { actor, action: "invoice.cancelled", targetType: "invoice" });
}
