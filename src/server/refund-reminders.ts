// Refund reminders and notices (policy B6), server only.
// Staff: WhatsApp (alert numbers) + email 2 working days before the deadline, on it, then every working
// day overdue until the refund is recorded. Family: told when the refund is approved (settlement) and
// when it's paid (refund entry) — consented contacts with billing messages on.
import { todayIST } from "@/lib/leads";
import { refundPaidMessage, refundScheduledMessage, refundStaffMessage } from "@/lib/notify-messages";
import { refundStaffReminder, settlementStatus, type RefundNotice, type RefundNoticeKind, type RefundStaffKind } from "@/lib/payments";
import { SITE_CONFIG } from "@/lib/site-config";
import { query } from "./db";
import { baseUrl, notifyBilling, notifyStaff } from "./notify";
import { getPayment, listPayments } from "./payments";
import { getSettlement, listSettlements } from "./settlements";


export async function listRefundNotices(): Promise<RefundNotice[]> {
  const rows = await query<{ id: string; settlement_id: string; payment_id: string | null; kind: RefundNoticeKind; on_day: string; recipients: number; sent_at: Date | string }>(
    `select id, settlement_id, payment_id, kind, on_day::text as on_day, recipients, sent_at from refund_notices order by sent_at desc limit 5000`);
  return rows.map((r) => ({ id: r.id, settlementId: r.settlement_id, paymentId: r.payment_id, kind: r.kind, onDay: r.on_day, recipients: r.recipients, sentAt: new Date(r.sent_at).toISOString() }));
}

async function record(settlementId: string, kind: RefundNoticeKind, today: string, recipients: number, paymentId: string | null = null) {
  await query(`insert into refund_notices (settlement_id, payment_id, kind, on_day, recipients) values ($1, $2, $3, $4::date, $5) on conflict do nothing`,
    [settlementId, paymentId, kind, today, recipients]);
}

const STAFF_WHEN: Record<RefundStaffKind, (overdueDays: number) => string> = {
  staff_soon: () => "due in 2 working days or less", staff_due: () => "due today", staff_overdue: (d) => `${d} day${d === 1 ? "" : "s"} overdue`,
};

/** Daily (from the 09:30 cron): staff reminders for every refund still owed. */
export async function runRefundReminders(today: string = todayIST()): Promise<{ reminded: { patient: string; kind: RefundStaffKind }[] }> {
  const [settlements, payments, notices, patients] = await Promise.all([
    listSettlements(), listPayments(), listRefundNotices(),
    query<{ id: string; name: string; guardian_name: string }>(`select id, name, guardian_name from patients`),
  ]);
  const reminded: { patient: string; kind: RefundStaffKind }[] = [];
  for (const s of settlements.filter((x) => !x.voidedAt && x.refundPaise > 0)) {
    const planPays = payments.filter((p) => p.carePlanId === s.carePlanId);
    const st = settlementStatus(s, planPays, today);
    const mine = notices.filter((n) => n.settlementId === s.id);
    const kind = refundStaffReminder(st.refundOwed, st.refundDueBy, today, new Set(mine.map((n) => n.kind).filter((k): k is RefundStaffKind => k.startsWith("staff_"))),
      mine.some((n) => n.kind === "staff_overdue" && n.onDay === today));
    if (!kind) continue;
    const patient = patients.find((p) => p.id === s.patientId);
    const payer = planPays.filter((p) => p.kind === "received").map((p) => p.payer).find(Boolean) || patient?.guardian_name || "The family";
    const overdueDays = Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${st.refundDueBy}T00:00:00Z`)) / 86_400_000));
    await notifyStaff("refund", refundStaffMessage({ payer, refundPaise: st.refundOwed, patientName: patient?.name ?? "the patient", dueBy: st.refundDueBy, when: STAFF_WHEN[kind](overdueDays) }, baseUrl()), s.patientId);
    await record(s.id, kind, today, 0);
    reminded.push({ patient: patient?.name ?? "", kind });
  }
  return { reminded };
}

/** After a settlement is recorded: tell the family their refund is approved and by when (once). */
export async function notifyRefundScheduled(settlementId: string): Promise<{ attempted: number; sent: number }> {
  const s = await getSettlement(settlementId);
  if (!s || s.voidedAt || s.refundPaise <= 0) return { attempted: 0, sent: 0 };
  const today = todayIST();
  const st = settlementStatus(s, (await listPayments(s.patientId)).filter((p) => p.carePlanId === s.carePlanId), today);
  if (st.refundOwed <= 0) return { attempted: 0, sent: 0 };
  const [p] = await query<{ name: string }>(`select name from patients where id = $1`, [s.patientId]);
  const r = await notifyBilling(s.patientId, refundScheduledMessage({ refundPaise: st.refundOwed, patientName: p?.name ?? "the patient", dueBy: st.refundDueBy }, SITE_CONFIG.contactPhone || "our office"), "refund");
  if (r.attempted === 0 || r.sent > 0) await record(s.id, "scheduled", today, r.sent);
  return r;
}

/** After a refund is recorded against a settled plan: tell the family it's paid, with the reference (once). */
export async function notifyRefundPaid(paymentId: string): Promise<{ attempted: number; sent: number }> {
  const pay = await getPayment(paymentId);
  if (!pay || pay.kind !== "refund" || !pay.carePlanId) return { attempted: 0, sent: 0 };
  const s = (await listSettlements()).find((x) => x.carePlanId === pay.carePlanId && !x.voidedAt);
  if (!s) return { attempted: 0, sent: 0 };
  const [p] = await query<{ name: string }>(`select name from patients where id = $1`, [pay.patientId]);
  const r = await notifyBilling(pay.patientId, refundPaidMessage({ amountPaise: pay.amountPaise, patientName: p?.name ?? "the patient", paidOn: pay.paidOn, reference: pay.reference }), "refund");
  if (r.attempted === 0 || r.sent > 0) await record(s.id, "paid", todayIST(), r.sent, pay.id);
  return r;
}
