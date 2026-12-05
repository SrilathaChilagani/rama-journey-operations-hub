// WhatsApp inbox (server only). Twilio posts every message sent to the Rama Cares WhatsApp sender
// to /api/whatsapp/inbound; we verify Twilio's signature, store it, alert staff (email, at most
// once per conversation per 30 min), and let staff reply from the console within WhatsApp's 24 h window.
import { type Contact, type Conversation, type InboxMessage, ALERT_QUIET_MS, inboundAlert, MAX_REPLY_LENGTH, phoneFromWhatsApp, replyWindowOpen, START_CONFIRMATION, STOP_CONFIRMATION, updatesKeyword } from "@/lib/whatsapp-inbox";
import { Refusal } from "@/lib/errors";
import { auditedQuery } from "./audit";
import { requireStaff } from "./auth";
import { query } from "./db";
import { baseUrl, notifyStaff, sendWhatsAppText } from "./notify";
import { validTwilioSignature } from "./twilio-signature";

type Env = Record<string, string | undefined>;
const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const twiml = (status = 200) => new Response(EMPTY_TWIML, { status, headers: { "content-type": "text/xml" } });

export const INBOUND_PATH = "/api/whatsapp/inbound";

async function contactsFor(phone: string): Promise<Contact[]> {
  return query<Contact>(
    `select fc.name, p.name as patient from family_contacts fc join patients p on p.id = fc.patient_id
      where fc.phone = $1 and fc.active order by fc.created_at`, [phone]);
}

/** Handles Twilio's POST for an incoming WhatsApp message. Always answers with empty TwiML. */
export async function handleInbound(request: Request, env: Env = process.env): Promise<Response> {
  const params = Object.fromEntries(new URLSearchParams(await request.text())) as Record<string, string>;
  const urls = [`${baseUrl(env)}${INBOUND_PATH}`, request.url];
  if (!validTwilioSignature(env["TWILIO_AUTH_TOKEN"] ?? "", request.headers.get("x-twilio-signature"), urls, params)) {
    return new Response("Forbidden", { status: 403 });
  }
  const phone = phoneFromWhatsApp(params["From"]);
  const ours = phoneFromWhatsApp(env["TWILIO_WHATSAPP_FROM"]);
  const sid = params["MessageSid"] ?? params["SmsMessageSid"];
  // Only messages to our own sender; ignore anything else Twilio might post here.
  if (!phone || !sid || (ours && phoneFromWhatsApp(params["To"]) !== ours)) return twiml();

  const body = (params["Body"] ?? "").replace(/\u0000/g, "").slice(0, 4000);
  const mediaCount = Math.max(0, Math.min(10, Number(params["NumMedia"] ?? 0) || 0));
  const [quietSince] = await query<{ recent: number }>(
    `select count(*)::int as recent from whatsapp_messages
      where phone = $1 and direction = 'in' and created_at > now() - ($2::int * interval '1 millisecond')`,
    [phone, ALERT_QUIET_MS]);
  const inserted = await query<{ id: string }>(
    `insert into whatsapp_messages (direction, phone, body, media_count, provider_id)
     values ('in', $1, $2, $3, $4) on conflict (provider_id) do nothing returning id`,
    [phone, body, mediaCount, sid]);
  if (!inserted.length) return twiml(); // Twilio retry of a message we already have

  const contacts = await contactsFor(phone);
  const keyword = updatesKeyword(body);
  if (keyword && contacts.length) {
    const on = keyword === "start";
    await query(`update family_contacts set notify_daily = $2, notify_incidents = $2, notify_billing = $2 where phone = $1 and active`, [phone, on]);
    const text = on ? START_CONFIRMATION : STOP_CONFIRMATION;
    const r = await sendWhatsAppText(phone, text, env);
    await query(
      `insert into whatsapp_messages (direction, phone, body, provider_id, status, error, handled_at)
       values ('out', $1, $2, $3, $4, $5, now())`,
      [phone, text, r.ok ? r.id : null, r.ok ? "sent" : "failed", r.ok ? null : r.error]);
    // An opt-out/opt-in is self-service: mark it handled so it doesn't sit in the inbox.
    await query(`update whatsapp_messages set handled_at = now() where id = $1`, [inserted[0]!.id]);
    return twiml();
  }

  if ((quietSince?.recent ?? 0) === 0) {
    const msg = inboundAlert({
      from: phone, who: contacts[0]?.name ?? null, patients: [...new Set(contacts.map((c) => c.patient))], body, mediaCount,
    }, baseUrl(env));
    await notifyStaff("whatsapp_in", msg, null, ["email"]);
  }
  return twiml();
}


export async function listConversations(): Promise<Conversation[]> {
  await requireStaff();
  const rows = await query<{ phone: string; last_at: string; last_body: string; last_direction: "in" | "out"; open: number; last_inbound_at: string | null }>(
    `select distinct on (m.phone) m.phone, m.created_at as last_at, m.body as last_body, m.direction as last_direction,
            (select count(*)::int from whatsapp_messages o where o.phone = m.phone and o.direction = 'in' and o.handled_at is null) as open,
            (select max(i.created_at) from whatsapp_messages i where i.phone = m.phone and i.direction = 'in') as last_inbound_at
       from whatsapp_messages m order by m.phone, m.created_at desc`, []);
  const list = await Promise.all(rows.map(async (r) => ({
    phone: r.phone, lastAt: new Date(r.last_at).toISOString(), lastBody: r.last_body, lastDirection: r.last_direction, open: Number(r.open),
    lastInboundAt: r.last_inbound_at ? new Date(r.last_inbound_at).toISOString() : null, contacts: await contactsFor(r.phone),
  })));
  // Unhandled conversations first, then newest.
  return list.sort((a, b) => (b.open > 0 ? 1 : 0) - (a.open > 0 ? 1 : 0) || b.lastAt.localeCompare(a.lastAt));
}

export async function getConversation(phone: string): Promise<{ messages: InboxMessage[]; contacts: Contact[]; canReply: boolean }> {
  await requireStaff();
  const rows = await query<{ id: string; direction: "in" | "out"; body: string; media_count: number; status: string; error: string | null; created_at: string; sent_by: string | null; handled_at: string | null }>(
    `select * from (select m.id, m.direction, m.body, m.media_count, m.status, m.error, m.created_at, u.name as sent_by, m.handled_at
       from whatsapp_messages m left join staff_users u on u.id = m.sent_by
      where m.phone = $1 order by m.created_at desc limit 200) recent order by created_at`, [phone]);
  const lastIn = [...rows].reverse().find((r) => r.direction === "in")?.created_at ?? null;
  return {
    messages: rows.map((r) => ({
      id: r.id, direction: r.direction, body: r.body, mediaCount: Number(r.media_count), status: r.status, error: r.error,
      at: new Date(r.created_at).toISOString(), sentBy: r.sent_by, handled: r.handled_at !== null,
    })),
    contacts: await contactsFor(phone),
    canReply: replyWindowOpen(lastIn),
  };
}

export async function sendReply(phone: string, text: string): Promise<{ ok: true }> {
  const staff = await requireStaff();
  const body = text.trim().slice(0, MAX_REPLY_LENGTH);
  if (!body) throw new Refusal("Type a reply first.");
  const [last] = await query<{ at: string | null }>(
    `select max(created_at) as at from whatsapp_messages where phone = $1 and direction = 'in'`, [phone]);
  if (!replyWindowOpen(last?.at ?? null)) {
    throw new Refusal("WhatsApp only allows replies within 24 hours of the family's last message. Please call them instead.");
  }
  const r = await sendWhatsAppText(phone, body);
  await auditedQuery(
    `insert into whatsapp_messages (direction, phone, body, provider_id, status, error, sent_by)
     values ('out', $1, $2, $3, $4, $5, $6) returning id`,
    [phone, body, r.ok ? r.id : null, r.ok ? "sent" : "failed", r.ok ? null : r.error, staff.id],
    { actor: staff, action: "whatsapp.reply_sent", targetType: "whatsapp", outcome: r.ok ? "success" : "failure" });
  if (!r.ok) throw new Refusal("The reply couldn't be sent. Please try again, or call the family.");
  // Replying deals with the conversation.
  await query(`update whatsapp_messages set handled_at = now(), handled_by = $2 where phone = $1 and direction = 'in' and handled_at is null`, [phone, staff.id]);
  return { ok: true };
}

export async function markHandled(phone: string): Promise<{ ok: true }> {
  const staff = await requireStaff();
  await auditedQuery(
    `update whatsapp_messages set handled_at = now(), handled_by = $2
      where id = (select id from whatsapp_messages where phone = $1 and direction = 'in' and handled_at is null order by created_at desc limit 1)
      returning id`, [phone, staff.id],
    { actor: staff, action: "whatsapp.handled", targetType: "whatsapp" });
  await query(`update whatsapp_messages set handled_at = now(), handled_by = $2 where phone = $1 and direction = 'in' and handled_at is null`, [phone, staff.id]);
  return { ok: true };
}
