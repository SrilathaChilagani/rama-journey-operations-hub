// Payments ledger (server only). Append-only: entries are never edited; a mistake gets a reversal.
// Staff record money received; only admins record refunds and reversals (money out / corrections).
import { todayIST } from "@/lib/leads";
import { ledgerTotals, type Payment, type PaymentMethod } from "@/lib/payments";
import { Refusal } from "@/lib/errors";
import { auditedQuery } from "./audit";
import type { Staff } from "./auth";
import { query } from "./db";

type Row = {
  id: string; patient_id: string; care_plan_id: string | null; kind: Payment["kind"]; amount_paise: string | number; method: PaymentMethod;
  reference: string; paid_on: string; payer: string; invoice_ref: string; note: string; reverses_id: string | null; recorded_by: string | null; created_at: Date | string;
};
const toPayment = (r: Row): Payment => ({
  id: r.id, patientId: r.patient_id, carePlanId: r.care_plan_id, kind: r.kind, amountPaise: Number(r.amount_paise), method: r.method,
  reference: r.reference, paidOn: r.paid_on, payer: r.payer, invoiceRef: r.invoice_ref, note: r.note, reversesId: r.reverses_id,
  recordedBy: r.recorded_by, createdAt: new Date(r.created_at).toISOString(),
});
const SELECT = `select p.*, p.paid_on::text as paid_on, u.name as recorded_by from payments p left join staff_users u on u.id = p.recorded_by`;

export async function listPayments(patientId: string | null = null): Promise<Payment[]> {
  const rows = await query<Row>(`${SELECT} where ($1::uuid is null or p.patient_id = $1::uuid) order by p.paid_on desc, p.created_at desc limit 5000`, [patientId]);
  return rows.map(toPayment);
}
export async function getPayment(id: string): Promise<Payment | null> {
  const [r] = await query<Row>(`${SELECT} where p.id = $1`, [id]);
  return r ? toPayment(r) : null;
}

export type PaymentInput = {
  patientId: string; carePlanId: string | null; kind: "received" | "refund"; amountPaise: number; method: PaymentMethod;
  reference: string; paidOn: string; payer: string; invoiceRef: string; note: string;
};

export async function recordPayment(actor: Staff, input: PaymentInput): Promise<{ id: string }> {
  if (input.kind === "refund" && actor.role !== "admin") throw new Refusal("Only admins can record refunds.");
  if (input.amountPaise <= 0) throw new Refusal("Enter an amount above zero.");
  if (input.reference.trim().length < 3) throw new Refusal("Enter the transaction reference (UTR or transaction ID) so it can be matched to the bank statement.");
  if (input.paidOn > todayIST()) throw new Refusal("The payment date can't be in the future.");
  const [p] = await query<{ id: string }>(`select id from patients where id = $1`, [input.patientId]);
  if (!p) throw new Refusal("That patient no longer exists. Refresh the page.");
  if (input.carePlanId) {
    const [plan] = await query<{ id: string }>(`select id from care_plans where id = $1 and patient_id = $2`, [input.carePlanId, input.patientId]);
    if (!plan) throw new Refusal("That care plan doesn't belong to this patient.");
  }
  if (input.kind === "refund") {
    const { net } = ledgerTotals(await listPayments(input.patientId));
    if (input.amountPaise > net) throw new Refusal("A refund can't be more than the money received from this family (after earlier refunds).");
  }
  const [row] = await auditedQuery<{ id: string }>(
    `insert into payments (patient_id, care_plan_id, kind, amount_paise, method, reference, paid_on, payer, invoice_ref, note, recorded_by)
     values ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11) returning id`,
    [input.patientId, input.carePlanId, input.kind, input.amountPaise, input.method, input.reference.trim(), input.paidOn,
      input.payer.trim().slice(0, 100), input.invoiceRef.trim().slice(0, 60), input.note.trim().slice(0, 500), actor.id],
    { actor, action: input.kind === "refund" ? "payment.refund" : "payment.received", targetType: "patient", targetId: input.patientId });
  return { id: row!.id };
}

/** Cancel a wrong entry with a matching reversal (admins only, reason required). The original stays. */
export async function reversePayment(actor: Staff, id: string, reason: string): Promise<{ id: string }> {
  if (actor.role !== "admin") throw new Refusal("Only admins can reverse a payment entry.");
  if (!reason.trim()) throw new Refusal("Say why this entry is being reversed.");
  const original = await getPayment(id);
  if (!original) throw new Refusal("That entry no longer exists. Refresh the page.");
  if (original.kind === "reversal") throw new Refusal("A reversal can't itself be reversed — record a new entry instead.");
  const [already] = await query<{ id: string }>(`select id from payments where reverses_id = $1`, [id]);
  if (already) throw new Refusal("This entry has already been reversed.");
  const [row] = await auditedQuery<{ id: string }>(
    `insert into payments (patient_id, care_plan_id, kind, amount_paise, method, reference, paid_on, payer, invoice_ref, note, reverses_id, recorded_by)
     values ($1, $2, 'reversal', $3, $4, $5, $6::date, $7, $8, $9, $10, $11) returning id`,
    [original.patientId, original.carePlanId, original.amountPaise, original.method, original.reference, todayIST(), original.payer,
      original.invoiceRef, reason.trim().slice(0, 500), original.id, actor.id],
    { actor, action: "payment.reversed", targetType: "patient", targetId: original.patientId });
  return { id: row!.id };
}
