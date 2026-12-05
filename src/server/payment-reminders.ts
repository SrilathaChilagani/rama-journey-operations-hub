// Automatic WhatsApp payment reminders (policy B2), server only. Run daily by Vercel Cron
// (/api/cron/payment-reminders, 09:30 India time). Family messages go only to consented contacts with
// billing messages on (notifyBilling); the 48-hour pause notice is always sent by a person.
import { addDays, invoiceStatus, nextAutomaticReminder, type InvoiceReminder, type ReminderKind } from "@/lib/invoices";
import { Refusal } from "@/lib/errors";
import { todayIST } from "@/lib/leads";
import { billingStaffAlert, invoiceIssuedMessage, paymentDueMessage, paymentOverdueMessage, pauseNoticeMessage } from "@/lib/notify-messages";
import { SITE_CONFIG } from "@/lib/site-config";
import { recordAudit } from "./audit";
import type { Staff } from "./auth";
import { query } from "./db";
import { getInvoice, listInvoices } from "./invoices";
import { baseUrl, notifyBilling, notifyStaff } from "./notify";
import { listPayments } from "./payments";

type Row = { id: string; invoice_id: string; kind: ReminderKind; recipients: number; sent_by: string | null; sent_at: Date | string };
export async function listReminders(): Promise<InvoiceReminder[]> {
  const rows = await query<Row>(`select r.id, r.invoice_id, r.kind, r.recipients, u.name as sent_by, r.sent_at
    from invoice_reminders r left join staff_users u on u.id = r.sent_by order by r.sent_at desc limit 5000`);
  return rows.map((r) => ({ id: r.id, invoiceId: r.invoice_id, kind: r.kind, recipients: r.recipients, sentBy: r.sent_by, sentAt: new Date(r.sent_at).toISOString() }));
}

async function record(invoiceId: string, kind: ReminderKind, recipients: number, by: string | null) {
  await query(`insert into invoice_reminders (invoice_id, kind, recipients, sent_by) values ($1, $2, $3, $4)
               on conflict (invoice_id, kind) where kind <> 'manual' do nothing`, [invoiceId, kind, recipients, by]);
}

export type RunSummary = { checked: number; sent: { invoice: string; kind: ReminderKind; recipients: number }[]; held: number; failed: string[]; staffAlerts: number };

/** The daily run. Safe to run more than once a day: each automatic step is recorded once per invoice. */
export async function runPaymentReminders(today: string = todayIST()): Promise<RunSummary> {
  const [invoices, payments, reminders, patients] = await Promise.all([
    listInvoices(), listPayments(), listReminders(),
    query<{ id: string; name: string; billing_hold_until: string | null }>(`select id, name, billing_hold_until::text as billing_hold_until from patients`),
  ]);
  const phone = SITE_CONFIG.contactPhone || "our office";
  const summary: RunSummary = { checked: 0, sent: [], held: 0, failed: [], staffAlerts: 0 };
  const staffItems: Parameters<typeof billingStaffAlert>[0] = [];
  for (const inv of invoices.filter((i) => i.status === "issued")) {
    const st = invoiceStatus(inv, payments, today);
    const sent = new Set(reminders.filter((r) => r.invoiceId === inv.id).map((r) => r.kind));
    const kind = nextAutomaticReminder(inv, st, today, sent);
    if (!kind) continue;
    summary.checked++;
    const patient = patients.find((p) => p.id === inv.patientId);
    if (patient?.billing_hold_until && patient.billing_hold_until >= today) { summary.held++; continue; }
    const facts = { number: inv.number, patientName: patient?.name ?? "the patient", balancePaise: st.balance, dueOn: inv.dueOn };
    if (kind === "pause_staff_alert") {
      staffItems.push({ ...facts, daysOverdue: st.daysOverdue, action: "pause" });
      await record(inv.id, kind, 0, null);
      summary.sent.push({ invoice: inv.number, kind, recipients: 0 });
      continue;
    }
    const msg = kind === "issued"
      ? invoiceIssuedMessage({ number: inv.number, patientName: facts.patientName, totalPaise: inv.totalPaise, periodStart: inv.periodStart, periodEnd: inv.periodEnd, dueOn: inv.dueOn }, baseUrl())
      : kind === "due" ? paymentDueMessage(facts) : paymentOverdueMessage(facts, phone);
    const r = await notifyBilling(inv.patientId, msg);
    if (kind === "overdue_3") staffItems.push({ ...facts, daysOverdue: st.daysOverdue, action: "call" });
    // Nobody to message (no consented contact): record it so we don't retry daily; staff are told to call.
    // Tried but nothing delivered (WhatsApp down / template not approved yet): leave it to retry tomorrow.
    if (r.attempted > 0 && r.sent === 0) { summary.failed.push(inv.number); continue; }
    if (r.attempted === 0 && kind !== "overdue_3" && kind !== "issued") staffItems.push({ ...facts, daysOverdue: st.daysOverdue, action: "call" });
    await record(inv.id, kind, r.sent, null);
    summary.sent.push({ invoice: inv.number, kind, recipients: r.sent });
  }
  if (staffItems.length) {
    await notifyStaff("payment_reminder", billingStaffAlert(staffItems, baseUrl()), null, ["email"]);
    summary.staffAlerts = staffItems.length;
  }
  return summary;
}

async function unpaid(invoiceId: string, today: string) {
  const inv = await getInvoice(invoiceId);
  if (!inv) throw new Refusal("That invoice no longer exists. Refresh the page.");
  if (inv.status !== "issued") throw new Refusal("That invoice is cancelled.");
  const st = invoiceStatus(inv, await listPayments(inv.patientId), today);
  if (st.balance <= 0) throw new Refusal("That invoice is already paid.");
  const [p] = await query<{ name: string }>(`select name from patients where id = $1`, [inv.patientId]);
  return { inv, st, patientName: p?.name ?? "the patient" };
}

/** A reminder sent now by staff (at most one a day per invoice). */
export async function sendReminderNow(actor: Staff, invoiceId: string): Promise<{ sent: number }> {
  const today = todayIST();
  const { inv, st, patientName } = await unpaid(invoiceId, today);
  const [recent] = await query<{ id: string }>(`select id from invoice_reminders where invoice_id = $1 and sent_at > now() - interval '24 hours' and kind in ('manual', 'due', 'overdue_1', 'overdue_3', 'pause_notice')`, [invoiceId]);
  if (recent) throw new Refusal("A reminder already went out for this invoice in the last 24 hours.");
  const facts = { number: inv.number, patientName, balancePaise: st.balance, dueOn: inv.dueOn };
  const r = await notifyBilling(inv.patientId, st.daysOverdue > 0 ? paymentOverdueMessage(facts, SITE_CONFIG.contactPhone || "our office") : paymentDueMessage(facts));
  if (r.attempted === 0) throw new Refusal("No family member has agreed to WhatsApp messages (or they switched billing messages off). Call or email them instead.");
  if (r.sent === 0) throw new Refusal("The WhatsApp message couldn't be delivered — see Notifications for the reason. Call the family instead.");
  await record(invoiceId, "manual", r.sent, actor.id);
  await recordAudit({ actor, action: "invoice.reminder_sent", targetType: "invoice", targetId: invoiceId });
  return { sent: r.sent };
}

/** The 48-hour pause notice (B2), from day 7 overdue — always sent by a person, once per invoice. */
export async function sendPauseNotice(actor: Staff, invoiceId: string): Promise<{ sent: number; pauseOn: string }> {
  const today = todayIST();
  const { inv, st, patientName } = await unpaid(invoiceId, today);
  if (st.daysOverdue < 7) throw new Refusal("The pause notice is for invoices 7 or more days overdue (policy B2).");
  const [done] = await query<{ id: string }>(`select id from invoice_reminders where invoice_id = $1 and kind = 'pause_notice'`, [invoiceId]);
  if (done) throw new Refusal("The pause notice was already sent for this invoice.");
  const pauseOn = addDays(today, 2);
  const r = await notifyBilling(inv.patientId, pauseNoticeMessage({ number: inv.number, patientName, balancePaise: st.balance, daysOverdue: st.daysOverdue, pauseOn }, SITE_CONFIG.contactPhone || "our office"));
  if (r.attempted === 0) throw new Refusal("No family member has agreed to WhatsApp messages. Give the notice in writing another way (email or letter) and call them.");
  if (r.sent === 0) throw new Refusal("The notice couldn't be delivered on WhatsApp — see Notifications. Give it in writing another way.");
  await record(invoiceId, "pause_notice", r.sent, actor.id);
  await recordAudit({ actor, action: "invoice.pause_notice_sent", targetType: "invoice", targetId: invoiceId });
  return { sent: r.sent, pauseOn };
}

/** Hold automatic reminders for a family until a date (or clear the hold). Reason required to set. */
export async function setBillingHold(actor: Staff, patientId: string, until: string | null, reason: string): Promise<void> {
  if (until && !reason.trim()) throw new Refusal("Say why reminders are on hold (e.g. hospital stay, agreed extension).");
  if (until && until < todayIST()) throw new Refusal("The hold date is in the past.");
  const rows = await query<{ id: string }>(`update patients set billing_hold_until = $2::date, billing_hold_reason = $3, updated_at = now() where id = $1 returning id`,
    [patientId, until, until ? reason.trim().slice(0, 300) : ""]);
  if (!rows.length) throw new Refusal("That patient no longer exists. Refresh the page.");
  await recordAudit({ actor, action: "patient.billing_hold", targetType: "patient", targetId: patientId });
}

/** The new-invoice WhatsApp, sent right after an invoice is issued (unless staff untick it). Recorded
 *  once; if nothing was delivered the daily run retries it until the due date. */
export async function notifyInvoiceIssued(invoiceId: string): Promise<{ attempted: number; sent: number }> {
  const inv = await getInvoice(invoiceId);
  if (!inv || inv.status !== "issued") return { attempted: 0, sent: 0 };
  const [p] = await query<{ name: string; billing_hold_until: string | null }>(`select name, billing_hold_until::text as billing_hold_until from patients where id = $1`, [inv.patientId]);
  if (p?.billing_hold_until && p.billing_hold_until >= todayIST()) return { attempted: 0, sent: 0 };
  const r = await notifyBilling(inv.patientId, invoiceIssuedMessage({ number: inv.number, patientName: p?.name ?? "the patient", totalPaise: inv.totalPaise, periodStart: inv.periodStart, periodEnd: inv.periodEnd, dueOn: inv.dueOn }, baseUrl()));
  if (r.attempted === 0 || r.sent > 0) await record(invoiceId, "issued", r.sent, null);
  return r;
}
