// Server functions for care plans & quotes (staff). The family accepts through src/lib/api/family.ts.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ACCEPT_METHODS, planFieldsSchema, type AcceptMethod } from "@/lib/care-plan";
import { Refusal } from "@/lib/errors";
import { requireStaff } from "@/server/auth";
import { acceptPlan, declinePlan, getPlan, revisePlan, savePlan, sendPlan } from "@/server/care-plans";
import { query } from "@/server/db";
import { getSettlement, settleEarlyEnd, voidSettlement } from "@/server/settlements";
import { listPayments } from "@/server/payments";
import { notifyRefundScheduled } from "@/server/refund-reminders";

const id = z.string().uuid();
const methods = Object.keys(ACCEPT_METHODS).filter((m) => m !== "family_portal") as [AcceptMethod, ...AcceptMethod[]];

export const saveCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({ patientId: id, plan: planFieldsSchema }))
  .handler(async ({ data }) => savePlan(await requireStaff(), data.patientId, data.plan));

export const sendCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id }))
  .handler(async ({ data }) => { await sendPlan(await requireStaff(), data.id); return { ok: true as const }; });

export const acceptCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id, acceptedBy: z.string().trim().min(1).max(100), method: z.enum(methods) }))
  .handler(async ({ data }) => { await acceptPlan(await requireStaff(), data.id, data.acceptedBy, data.method); return { ok: true as const }; });

export const declineCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id, reason: z.string().trim().max(300).default("") }))
  .handler(async ({ data }) => { await declinePlan(await requireStaff(), data.id, data.reason); return { ok: true as const }; });

export const reviseCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({ patientId: id }))
  .handler(async ({ data }) => revisePlan(await requireStaff(), data.patientId));

/** For the printable quote page: the plan plus the patient's basic details. */
export const getCarePlanForPrint = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id }))
  .handler(async ({ data }) => {
    await requireStaff();
    const plan = await getPlan(data.id);
    if (!plan) throw new Refusal("That care plan no longer exists.");
    const [patient] = await query<{ name: string; age: number; guardian_name: string; guardian_phone: string; service_line: string; tier: string | null; intake: { address?: string } | null }>(
      `select name, age, guardian_name, guardian_phone, service_line, tier, intake from patients where id = $1`, [plan.patientId]);
    return { plan, patient: patient ? { name: patient.name, age: Number(patient.age), guardian: patient.guardian_name, guardianPhone: patient.guardian_phone, serviceLine: patient.service_line, tier: patient.tier, address: patient.intake?.address ?? "" } : null };
  });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const paise = z.number().int().min(0).max(1_000_000_000);

/** Package ended early: record the B4 settlement (the server recalculates every figure). */
export const settleCarePlan = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    carePlanId: id, endedOn: date, daysUsed: z.number().int().min(0).max(30), paidPaise: paise, standardDailyPaise: paise,
    noticeWaived: z.boolean(), waiverNote: z.string().max(500).default(""), otherDeductionsPaise: paise.default(0), deductionNote: z.string().max(500).default(""),
  }))
  .handler(async ({ data }) => {
    const created = await settleEarlyEnd(await requireStaff(), data);
    await notifyRefundScheduled(created.id); // tell the family their refund is approved and by when
    return created;
  });

/** For the printable settlement statement. */
export const getSettlementForPrint = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id }))
  .handler(async ({ data }) => {
    await requireStaff();
    const settlement = await getSettlement(data.id);
    if (!settlement) throw new Refusal("That settlement no longer exists.");
    const plan = await getPlan(settlement.carePlanId);
    const [patient] = await query<{ name: string; guardian_name: string; guardian_phone: string }>(`select name, guardian_name, guardian_phone from patients where id = $1`, [settlement.patientId]);
    const planPayments = (await listPayments(settlement.patientId)).filter((p) => p.carePlanId === settlement.carePlanId);
    const [replacement] = await query<{ id: string }>(`select id from plan_settlements where replaces_id = $1`, [settlement.id]);
    return { settlement, plan, planPayments, replacedBy: replacement?.id ?? null, patient: patient ? { name: patient.name, guardian: patient.guardian_name, guardianPhone: patient.guardian_phone } : null };
  });

/** Admins: void a wrong settlement so a corrected one can be recorded. */
export const voidCarePlanSettlement = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id, reason: z.string().trim().min(1).max(500) }))
  .handler(async ({ data }) => { await voidSettlement(await requireStaff(), data.id, data.reason); return { ok: true as const }; });
