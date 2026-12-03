// @vitest-environment node
// Real PostgreSQL in an isolated in-memory database; Twilio and Resend are faked. No production touched.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => {
  if (!state.db) throw new Error("Test database not ready");
  return (await state.db.query<Record<string, unknown>>(sql, params)).rows;
} }));
const STAFF_ID = "33333333-3333-4333-8333-333333333333";
const staff: Staff = { id: STAFF_ID, name: "Test Nurse", email: "nurse@example.test", role: "staff" };
vi.mock("./auth", () => ({ requireStaff: async () => staff }));

import { twilioSignature } from "./twilio-signature";
import { getConversation, handleInbound, listConversations, markHandled, sendReply } from "./whatsapp-inbox";

const ENV = {
  APP_BASE_URL: "https://ramacares.test", TWILIO_ACCOUNT_SID: "ACtest", TWILIO_AUTH_TOKEN: "tok",
  TWILIO_WHATSAPP_FROM: "whatsapp:+919182683228", RESEND_API_KEY: "re_test", STAFF_ALERT_EMAILS: "staff@example.test",
  STAFF_ALERT_WHATSAPP: "+919000000099", STAFF_AUDIT_ENABLED: "true",
};
const FAMILY = "+919000000001";
const sql = async (text: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(text, params)).rows;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify(String(url).includes("twilio") ? { sid: `SM${Math.random()}` } : { id: "email1" }), { status: 201 }));
const sent = (host: string) => fetchMock.mock.calls.filter(([u]) => String(u).includes(host));
let n = 0;
function inbound(body: string, opts: { from?: string; to?: string; sid?: string; sign?: boolean; media?: number } = {}) {
  const params: Record<string, string> = {
    From: `whatsapp:${opts.from ?? FAMILY}`, To: opts.to ?? ENV.TWILIO_WHATSAPP_FROM, Body: body,
    MessageSid: opts.sid ?? `SMin${++n}`, NumMedia: String(opts.media ?? 0),
  };
  const url = `${ENV.APP_BASE_URL}/api/whatsapp/inbound`;
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (opts.sign !== false) headers["x-twilio-signature"] = twilioSignature(ENV.TWILIO_AUTH_TOKEN, url, params);
  return handleInbound(new Request(url, { method: "POST", headers, body: new URLSearchParams(params).toString() }), ENV);
}

beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fetchMock);
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Nurse', 'nurse@example.test', 'staff', 'x')`, [STAFF_ID]);
  const [p] = await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line) values ('Test Gopal', 80, '', 'Kiran', '9000000001', 'Elderly care') returning id`);
  await sql(`insert into family_contacts (patient_id, name, relationship, phone, consent_at) values ($1, 'Test Kiran', 'son', $2, now())`, [p!["id"], FAMILY]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(async () => {
  fetchMock.mockClear();
  await sql("delete from whatsapp_messages");
  await sql("delete from notifications");
  await sql("update family_contacts set notify_daily = true, notify_incidents = true");
});

describe("incoming WhatsApp", () => {
  it("refuses requests without a valid Twilio signature and stores nothing", async () => {
    expect((await inbound("Fake", { sign: false })).status).toBe(403);
    expect(await sql("select id from whatsapp_messages")).toEqual([]);
  });
  it("stores a family message, emails staff once per 30 minutes, and ignores Twilio retries", async () => {
    const r = await inbound("Is the nurse coming today?", { sid: "SMfirst", media: 1 });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("<Response>");
    await inbound("Is the nurse coming today?", { sid: "SMfirst" }); // retry
    await inbound("Also, the medicines ran out");
    const rows = await sql("select body, media_count, direction from whatsapp_messages order by created_at");
    expect(rows.map((m) => m["body"])).toEqual(["Is the nurse coming today?", "Also, the medicines ran out"]);
    expect(rows[0]!["media_count"]).toBe(1);
    const alerts = await sql("select kind, channel, recipient, subject, status from notifications");
    expect(alerts).toEqual([{ kind: "whatsapp_in", channel: "email", recipient: "staff@example.test", subject: "New WhatsApp about Test Gopal", status: "sent" }]);
    expect(sent("twilio")).toHaveLength(0); // no WhatsApp alert to staff (would need a template)
  });
  it("ignores messages addressed to a different number", async () => {
    await inbound("Hi", { to: "whatsapp:+910000000000" });
    expect(await sql("select id from whatsapp_messages")).toEqual([]);
  });
  it("STOP turns the family's updates off with a confirmation; START turns them on; no staff alert", async () => {
    await inbound("STOP");
    expect((await sql("select notify_daily, notify_incidents from family_contacts"))[0]).toEqual({ notify_daily: false, notify_incidents: false });
    const reply = new URLSearchParams(String(sent("twilio")[0]![1]!.body));
    expect(reply.get("To")).toBe(`whatsapp:${FAMILY}`);
    expect(reply.get("Body")).toContain("won't receive Rama Cares WhatsApp updates");
    expect(await sql("select id from whatsapp_messages where direction = 'in' and handled_at is null")).toEqual([]);
    await inbound("start");
    expect((await sql("select notify_daily from family_contacts"))[0]!["notify_daily"]).toBe(true);
    expect(await sql("select id from notifications")).toEqual([]);
  });
});

describe("staff inbox", () => {
  it("lists the conversation with the family name, patient and unhandled count", async () => {
    await inbound("Hello");
    await inbound("Hi", { from: "+15135550100" });
    const list = await listConversations();
    const fam = list.find((c) => c.phone === FAMILY)!;
    expect(fam.contacts).toEqual([{ name: "Test Kiran", patient: "Test Gopal" }]);
    expect(fam.open).toBe(1);
    expect(list.find((c) => c.phone === "+15135550100")!.contacts).toEqual([]);
    expect((await getConversation(FAMILY)).canReply).toBe(true);
  });
  it("sends a reply within 24 hours, records it with the staff name and audit, and marks it handled", async () => {
    await inbound("Is the nurse coming?");
    await sendReply(FAMILY, "Yes, at 4 pm.");
    const form = new URLSearchParams(String(sent("twilio")[0]![1]!.body));
    expect(form.get("Body")).toBe("Yes, at 4 pm.");
    expect(form.get("From")).toBe(ENV.TWILIO_WHATSAPP_FROM);
    const convo = await getConversation(FAMILY);
    expect(convo.messages.map((m) => [m.direction, m.body, m.sentBy])).toEqual([["in", "Is the nurse coming?", null], ["out", "Yes, at 4 pm.", "Test Nurse"]]);
    expect(convo.messages[0]!.handled).toBe(true);
    expect((await sql("select action, actor_id from audit_events where action = 'whatsapp.reply_sent'"))[0]).toEqual({ action: "whatsapp.reply_sent", actor_id: STAFF_ID });
  });
  it("refuses a typed reply more than 24 hours after the family's last message", async () => {
    await inbound("Old message");
    await sql("update whatsapp_messages set created_at = now() - interval '25 hours'");
    await expect(sendReply(FAMILY, "Sorry for the delay")).rejects.toThrow("within 24 hours");
    expect(sent("twilio")).toHaveLength(0);
    expect((await getConversation(FAMILY)).canReply).toBe(false);
  });
  it("mark handled clears the unhandled count and is audited", async () => {
    await inbound("Thanks!");
    await markHandled(FAMILY);
    expect((await listConversations()).find((c) => c.phone === FAMILY)!.open).toBe(0);
    expect(await sql("select id from audit_events where action = 'whatsapp.handled'")).toHaveLength(1);
  });
});
