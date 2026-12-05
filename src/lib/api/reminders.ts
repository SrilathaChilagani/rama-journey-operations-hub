// Server functions for payment reminders (staff buttons). The daily run is /api/cron/payment-reminders.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaff } from "@/server/auth";
import { sendPauseNotice, sendReminderNow, setBillingHold } from "@/server/payment-reminders";

const id = z.string().uuid();

export const remindNow = createServerFn({ method: "POST" })
  .inputValidator(z.object({ invoiceId: id }))
  .handler(async ({ data }) => sendReminderNow(await requireStaff(), data.invoiceId));

export const pauseNotice = createServerFn({ method: "POST" })
  .inputValidator(z.object({ invoiceId: id }))
  .handler(async ({ data }) => sendPauseNotice(await requireStaff(), data.invoiceId));

export const holdReminders = createServerFn({ method: "POST" })
  .inputValidator(z.object({ patientId: id, until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), reason: z.string().max(300).default("") }))
  .handler(async ({ data }) => { await setBillingHold(await requireStaff(), data.patientId, data.until, data.reason); return { ok: true as const }; });
