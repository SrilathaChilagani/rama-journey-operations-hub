// Server functions for invoices. Any staff issue invoices; only admins cancel (checked on the server).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { lineItemSchema } from "@/lib/care-plan";
import { Refusal } from "@/lib/errors";
import { requireStaff } from "@/server/auth";
import { query } from "@/server/db";
import { cancelInvoice, createInvoice, getInvoice } from "@/server/invoices";
import { listPayments } from "@/server/payments";
import { notifyInvoiceIssued } from "@/server/payment-reminders";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const issueInvoice = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    patientId: id, carePlanId: id.nullable(), issuedOn: date, periodStart: date, periodEnd: date, dueOn: date,
    billTo: z.string().trim().min(1).max(200), lineItems: z.array(lineItemSchema).min(1).max(30),
    discountPaise: z.number().int().min(0).max(1_000_000_000).default(0), gstPercent: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18)]),
    notes: z.string().max(1000).default(""), extra: z.boolean().default(false),
    notifyFamily: z.boolean().default(true),
  }))
  .handler(async ({ data }) => {
    const { notifyFamily, ...input } = data;
    const created = await createInvoice(await requireStaff(), input);
    const whatsapp = notifyFamily ? await notifyInvoiceIssued(created.id) : null;
    return { ...created, whatsapp };
  });

export const cancelInvoiceFn = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id, reason: z.string().trim().min(1).max(500) }))
  .handler(async ({ data }) => { await cancelInvoice(await requireStaff(), data.id, data.reason); return { ok: true as const }; });

export const getInvoiceForPrint = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id }))
  .handler(async ({ data }) => {
    await requireStaff();
    const invoice = await getInvoice(data.id);
    if (!invoice) throw new Refusal("That invoice no longer exists.");
    const [patient] = await query<{ name: string; intake: { address?: string } | null }>(`select name, intake from patients where id = $1`, [invoice.patientId]);
    const payments = (await listPayments(invoice.patientId)).filter((p) => p.invoiceId === invoice.id);
    return { invoice, payments, patientName: patient?.name ?? "", address: patient?.intake?.address ?? "" };
  });
