// Notification sending (server only). Channels: WhatsApp and email (Resend), plus a generic store-app
// push alongside them (push.ts, ADR-031). Every attempt is
// written to `notifications`; failures are recorded, never thrown, so the triggering action
// always succeeds. WhatsApp provider (ADR-015): Meta Cloud API if its keys are set, else Twilio.
// Env — Twilio (current): TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM,
//      TWILIO_WA_CONTENT_<TEMPLATE> (approved Content SIDs, from `bun run wa:twilio-templates`).
// Env — Meta (later): WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, optional
//      WHATSAPP_TEMPLATE_LANG (default "en"), WHATSAPP_GRAPH_VERSION (default v23.0).
// Both: STAFF_ALERT_WHATSAPP. Email: RESEND_API_KEY, NOTIFY_EMAIL_FROM, STAFF_ALERT_EMAILS, APP_BASE_URL.
import { CLOSURE_STEP } from "@/lib/care-rules";
import type { Message } from "@/lib/notify-messages";
import { reportError } from "@/lib/sentry";
import { query } from "./db";
import { pushToFamily, pushToStaff } from "./push";

export type Kind = "enquiry_new" | "concern_new" | "incident_family" | "daily_report" | "whatsapp_in" | "plan_accepted" | "payment_reminder" | "refund";
type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
const TIMEOUT_MS = 8000;

// Local testing only: point at fake servers. Ignored in production.
const override = (env: Env, key: string, real: string) =>
  (env["NODE_ENV"] !== "production" && env[key]) || real;

const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function baseUrl(env: Env = process.env): string {
  const explicit = env["APP_BASE_URL"]?.replace(/\/$/, "");
  if (explicit) return explicit;
  const vercel = env["VERCEL_PROJECT_PRODUCTION_URL"];
  return vercel ? `https://${vercel}` : "";
}

async function withTimeout(fetchImpl: Fetch, url: string, init: RequestInit) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: ac.signal });
  } finally {
    clearTimeout(t);
  }
}

type SendResult = { ok: true; id: string } | { ok: false; error: string; skipped?: boolean };

/** WhatsApp: Meta Cloud API when its keys are set, otherwise Twilio (ADR-015). */
export async function sendWhatsApp(to: string, msg: Message, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<SendResult> {
  if (env["WHATSAPP_ACCESS_TOKEN"] && env["WHATSAPP_PHONE_NUMBER_ID"]) return sendWhatsAppMeta(to, msg, env, fetchImpl);
  if (env["TWILIO_ACCOUNT_SID"] && env["TWILIO_AUTH_TOKEN"] && env["TWILIO_WHATSAPP_FROM"]) return sendWhatsAppTwilio(to, msg, env, fetchImpl);
  return { ok: false, error: "WhatsApp not configured", skipped: true };
}

/** Twilio: the approved Content template (TWILIO_WA_CONTENT_<TEMPLATE> = HX…) when set; otherwise
 *  free text, which only works in the sandbox / within 24 h of the person's last message. */
async function sendWhatsAppTwilio(to: string, msg: Message, env: Env, fetchImpl: Fetch): Promise<SendResult> {
  const sid = env["TWILIO_ACCOUNT_SID"]!, token = env["TWILIO_AUTH_TOKEN"]!, from = env["TWILIO_WHATSAPP_FROM"]!;
  const form = new URLSearchParams({ From: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`, To: `whatsapp:${to.replace(/[^\d+]/g, "")}` });
  const content = msg.wa && env[`TWILIO_WA_CONTENT_${msg.wa.template.toUpperCase()}`];
  if (content && msg.wa) {
    form.set("ContentSid", content);
    form.set("ContentVariables", JSON.stringify(Object.fromEntries(msg.wa.params.map((p, i) => [String(i + 1), p]))));
  } else form.set("Body", msg.body);
  try {
    const res = await withTimeout(fetchImpl, `${override(env, "TWILIO_API_BASE_URL", "https://api.twilio.com")}/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    return res.ok && data.sid ? { ok: true, id: data.sid } : { ok: false, error: `Twilio ${data.code ?? res.status}: ${data.message ?? "send failed"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

/** Free-text WhatsApp (no template). WhatsApp only delivers these within 24 h of the person's last
 *  message to us — used for staff replies from the inbox. */
export async function sendWhatsAppText(to: string, body: string, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<SendResult> {
  if (env["WHATSAPP_ACCESS_TOKEN"] && env["WHATSAPP_PHONE_NUMBER_ID"]) {
    try {
      const res = await withTimeout(fetchImpl, `${override(env, "WHATSAPP_API_BASE_URL", "https://graph.facebook.com")}/${env["WHATSAPP_GRAPH_VERSION"] || "v23.0"}/${env["WHATSAPP_PHONE_NUMBER_ID"]}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env["WHATSAPP_ACCESS_TOKEN"]}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/\D/g, ""), type: "text", text: { body } }),
      });
      const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { code?: number; message?: string } };
      const id = data.messages?.[0]?.id;
      return res.ok && id ? { ok: true, id } : { ok: false, error: `WhatsApp ${data.error?.code ?? res.status}: ${data.error?.message ?? "send failed"}` };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "network error" };
    }
  }
  if (env["TWILIO_ACCOUNT_SID"] && env["TWILIO_AUTH_TOKEN"] && env["TWILIO_WHATSAPP_FROM"]) return sendWhatsAppTwilio(to, { subject: "", body }, env, fetchImpl);
  return { ok: false, error: "WhatsApp not configured", skipped: true };
}

/** Meta Cloud API (direct, no reseller). Always an approved template (wa-templates.ts). */
async function sendWhatsAppMeta(to: string, msg: Message, env: Env, fetchImpl: Fetch): Promise<SendResult> {
  const token = env["WHATSAPP_ACCESS_TOKEN"]!, phoneId = env["WHATSAPP_PHONE_NUMBER_ID"]!;
  if (!msg.wa) return { ok: false, error: "No WhatsApp template for this message", skipped: true };
  const version = env["WHATSAPP_GRAPH_VERSION"] || "v23.0";
  try {
    const res = await withTimeout(fetchImpl, `${override(env, "WHATSAPP_API_BASE_URL", "https://graph.facebook.com")}/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: to.replace(/\D/g, ""),
        type: "template",
        template: {
          name: msg.wa.template,
          language: { code: env["WHATSAPP_TEMPLATE_LANG"] || "en" },
          components: [{ type: "body", parameters: msg.wa.params.map((text) => ({ type: "text", text })) }],
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { code?: number; message?: string } };
    const id = data.messages?.[0]?.id;
    return res.ok && id ? { ok: true, id } : { ok: false, error: `WhatsApp ${data.error?.code ?? res.status}: ${data.error?.message ?? "send failed"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

export async function sendEmail(to: string, msg: Message, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<SendResult> {
  const key = env["RESEND_API_KEY"];
  if (!key) return { ok: false, error: "Email not configured", skipped: true };
  const from = env["NOTIFY_EMAIL_FROM"] || "Rama Cares <onboarding@resend.dev>";
  try {
    const res = await withTimeout(fetchImpl, `${override(env, "RESEND_BASE_URL", "https://api.resend.com")}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: msg.subject, text: msg.body }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    return res.ok && data.id ? { ok: true, id: data.id } : { ok: false, error: `Resend ${res.status}: ${data.message ?? "send failed"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

type Target = { channel: "whatsapp" | "email"; to: string };

async function deliver(kind: Kind, targets: Target[], msg: Message, patientId: string | null): Promise<SendResult[]> {
  return Promise.all(targets.map(async (t) => {
    const [row] = await query<{ id: string }>(
      `insert into notifications (kind, channel, recipient, subject, body, patient_id) values ($1, $2, $3, $4, $5, $6) returning id`,
      [kind, t.channel, t.to, msg.subject, msg.body, patientId],
    );
    const r = t.channel === "whatsapp" ? await sendWhatsApp(t.to, msg) : await sendEmail(t.to, msg);
    await query(
      `update notifications set status = $2, error = $3, provider_id = $4, sent_at = case when $2 = 'sent' then now() end where id = $1`,
      [row!.id, r.ok ? "sent" : r.skipped ? "skipped" : "failed", r.ok ? null : r.error, r.ok ? r.id : null],
    );
    return r;
  }));
}

/** Never throws — notifications must not break the action that triggered them. */
async function safely(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    console.error("notification error", e);
    await reportError(e, { side: "server", path: "notifications" });
  }
}

export function staffTargets(env: Env = process.env): Target[] {
  return [
    ...list(env["STAFF_ALERT_WHATSAPP"]).map((to) => ({ channel: "whatsapp" as const, to })),
    ...list(env["STAFF_ALERT_EMAILS"]).map((to) => ({ channel: "email" as const, to })),
  ];
}

/** `channels` limits the alert, e.g. email only when no approved WhatsApp template exists for it. */
export const notifyStaff = (kind: Kind, msg: Message, patientId: string | null = null, channels?: Target["channel"][]) =>
  safely(async () => {
    await Promise.all([
      deliver(kind, staffTargets().filter((t) => !channels || channels.includes(t.channel)), msg, patientId),
      safely(() => pushToStaff(kind, patientId)), // store-app push (ADR-031); no-op until push keys are set
    ]);
  });

/** Family contacts who signed in, consented, and kept this kind of message switched on. */
export const notifyFamily = (kind: "incident_family" | "daily_report", patientId: string, msg: Message) =>
  safely(async () => {
    const pref = kind === "daily_report" ? "notify_daily" : "notify_incidents";
    const contacts = await query<{ phone: string }>(
      // No family updates once care has closed (journey step 8).
      `select fc.phone from family_contacts fc join patients p on p.id = fc.patient_id
        where fc.patient_id = $1 and fc.active and fc.consent_at is not null and fc.${pref} and p.journey_step < $2`,
      [patientId, CLOSURE_STEP],
    );
    await Promise.all([
      deliver(kind, contacts.map((c) => ({ channel: "whatsapp" as const, to: c.phone })), msg, patientId),
      safely(() => pushToFamily(kind, contacts.map((c) => c.phone), patientId)),
    ]);
  });

/** Billing messages (payment reminders, pause notice): active family contacts who consented in the
 *  portal and kept billing messages on. Unlike daily reports, these still go after care has closed
 *  (a final invoice). Returns how many were sent successfully. */
export async function notifyBilling(patientId: string, msg: Message, kind: Kind = "payment_reminder"): Promise<{ attempted: number; sent: number }> {
  try {
    const contacts = await query<{ phone: string }>(
      `select phone from family_contacts where patient_id = $1 and active and consent_at is not null and notify_billing`, [patientId]);
    if (!contacts.length) return { attempted: 0, sent: 0 };
    const [results] = await Promise.all([
      deliver(kind, contacts.map((c) => ({ channel: "whatsapp" as const, to: c.phone })), msg, patientId),
      safely(() => pushToFamily(kind, contacts.map((c) => c.phone), patientId)),
    ]);
    // Counts WhatsApp only: reminder rules (B2) are judged on the WhatsApp message.
    return { attempted: contacts.length, sent: results.filter((r) => r.ok).length };
  } catch (e) {
    console.error("billing notification error", e);
    await reportError(e, { side: "server", path: "notifications" });
    return { attempted: 0, sent: 0 };
  }
}
