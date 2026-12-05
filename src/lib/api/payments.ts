// Server functions for the payments ledger. Refunds and reversals need an admin (checked on the server).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Refusal } from "@/lib/errors";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { requireStaff } from "@/server/auth";
import { query } from "@/server/db";
import { getPayment, recordPayment, reversePayment } from "@/server/payments";
import { notifyRefundPaid } from "@/server/refund-reminders";

const id = z.string().uuid();
const methods = Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]];

export const addPayment = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    patientId: id, carePlanId: id.nullable(), kind: z.enum(["received", "refund"]), amountPaise: z.number().int().min(1).max(1_000_000_000),
    method: z.enum(methods), reference: z.string().trim().min(3).max(100), paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    payer: z.string().max(100).default(""), invoiceRef: z.string().max(60).default(""), note: z.string().max(500).default(""),
    invoiceId: id.nullable().default(null),
  }))
  .handler(async ({ data }) => {
    const created = await recordPayment(await requireStaff(), data);
    if (data.kind === "refund") await notifyRefundPaid(created.id); // tell the family it's paid, with the reference
    return created;
  });

export const reversePaymentEntry = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id, reason: z.string().trim().min(1).max(500) }))
  .handler(async ({ data }) => reversePayment(await requireStaff(), data.id, data.reason));

/** For the printable receipt (money received only). */
export const getReceipt = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id }))
  .handler(async ({ data }) => {
    await requireStaff();
    const payment = await getPayment(data.id);
    if (!payment || payment.kind !== "received") throw new Refusal("No receipt for this entry.");
    const [reversal] = await query<{ id: string }>(`select id from payments where reverses_id = $1`, [payment.id]);
    const [patient] = await query<{ name: string }>(`select name from patients where id = $1`, [payment.patientId]);
    return { payment, reversed: !!reversal, patientName: patient?.name ?? "" };
  });
