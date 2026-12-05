// @vitest-environment node
// Automatic payment reminders on real PostgreSQL (in-memory) with every migration applied;
// Twilio (WhatsApp) and Resend (email) are faked — nothing leaves the machine.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";
import type { PlanFields } from "@/lib/care-plan";

const state = vi.hoisted(() => ({ db: null as PGlite | null, today: "2026-12-04", waOk: true }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));
vi.mock("@/lib/leads", async (orig) => ({ ...(await orig<typeof import("@/lib/leads")>()), todayIST: () => state.today }));

import { notifyInvoiceIssued, runPaymentReminders, sendPauseNotice, sendReminderNow, setBillingHold, listReminders } from "./payment-reminders";
import { createInvoice } from "./invoices";
import { acceptPlan, savePlan } from "./care-plans";
import { recordPayment } from "./payments";
import { nextAutomaticReminder } from "@/lib/invoices";

const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const admin: Staff = { id: ADMIN, name: "Test Admin", email: "a@example.test", role: "admin" };
const ENV = { TWILIO_ACCOUNT_SID: "ACt", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "whatsapp:+919182683228", RESEND_API_KEY: "re", STAFF_ALERT_EMAILS: "staff@example.test",
  TWILIO_WA_CONTENT_RAMA_PAYMENT_DUE: "HXdue", TWILIO_WA_CONTENT_RAMA_PAYMENT_OVERDUE: "HXover", TWILIO_WA_CONTENT_RAMA_PAUSE_NOTICE: "HXpause", TWILIO_WA_CONTENT_RAMA_INVOICE_NEW: "HXnew", APP_BASE_URL: "https://ramacares.test", STAFF_AUDIT_ENABLED: "true", CRON_SECRET: "s3cret" };
const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => String(url).includes("twilio")
  ? (state.waOk ? new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }) : new Response(JSON.stringify({ code: 63016, message: "template not approved" }), { status: 400 }))
  : new Response(JSON.stringify({ id: "e1" }), { status: 200 }));
const wa = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("twilio")).map(([, i]) => new URLSearchParams(String(i!.body)));
const emails = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("resend")).map(([, i]) => JSON.parse(String(i!.body)) as { subject: string; text: string });
let pid = "", planId = "", invId = "", pid2 = "", inv2 = "";

async function patientWithInvoice(name: string, phone: string | null) {
  const id = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ($1, 80, '', 'Test Kiran', '9', 'Elderly care', 5, 'T2') returning id`, [name]))[0]!["id"]);
  if (phone) await sql(`insert into family_contacts (patient_id, name, relationship, phone, consent_at) values ($1, 'Test Kiran', 'son', $2, now())`, [id, phone]);
  const plan: PlanFields = { goals: "Support", routine: "", shiftPattern: "12-hour day shift", services: ["personal_care"], redFlags: "", startOn: "2026-12-01", package: "monthly",
    lineItems: [{ label: "Caregiver", qty: 31, unit: "shifts", unitPricePaise: 150000, priceItemId: null, listPricePaise: null }], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "", priceNote: "" };
  const plan_ = (await savePlan(admin, id, plan)).id;
  await acceptPlan(admin, plan_, "Test Kiran", "phone");
  const inv = await createInvoice(admin, { patientId: id, carePlanId: plan_, issuedOn: "2026-12-01", periodStart: "2026-12-01", periodEnd: "2026-12-31", dueOn: "2026-12-04", billTo: "Test Kiran", lineItems: plan.lineItems, discountPaise: 0, gstPercent: 0, notes: "", extra: false });
  return { id, planId: plan_, invId: inv.id };
}

beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fetchMock);
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Admin', 'a@example.test', 'admin', 'x')`, [ADMIN]);
  ({ id: pid, planId, invId } = await patientWithInvoice("Test Gopal", "+919000000010"));
  ({ id: pid2, invId: inv2 } = await patientWithInvoice("Test Lakshmi", null)); // no consented WhatsApp contact
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(() => { fetchMock.mockClear(); state.waOk = true; });

describe("reminder schedule", () => {
  it("due date → day 1 → day 3 → day 7 staff alert; each step once; nothing when paid or cancelled", () => {
    const inv = { status: "issued" as const, dueOn: "2026-12-04" };
    const none = new Set<never>();
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 0 }, "2026-12-03", none)).toBe("issued"); // new-invoice message not delivered yet → retry
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 0 }, "2026-12-03", new Set(["issued"]))).toBeNull();
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 0 }, "2026-12-04", none)).toBe("due");
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 1 }, "2026-12-05", new Set(["due"]))).toBe("overdue_1");
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 2 }, "2026-12-06", new Set(["due", "overdue_1"]))).toBeNull();
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 3 }, "2026-12-07", new Set(["overdue_1"]))).toBe("overdue_3");
    expect(nextAutomaticReminder(inv, { balance: 1, daysOverdue: 9 }, "2026-12-13", none)).toBe("pause_staff_alert"); // a missed week catches up, no old reminders
    expect(nextAutomaticReminder(inv, { balance: 0, daysOverdue: 0 }, "2026-12-04", none)).toBeNull();
    expect(nextAutomaticReminder({ ...inv, status: "cancelled" }, { balance: 1, daysOverdue: 5 }, "2026-12-09", none)).toBeNull();
  });
});

describe("daily run", () => {
  it("due date: WhatsApp to the consented family member; staff told to call where nobody can be messaged; runs are idempotent", async () => {
    state.today = "2026-12-04";
    const r = await runPaymentReminders("2026-12-04");
    expect(Object.fromEntries(r.sent.map((x) => [x.invoice, [x.kind, x.recipients]]))).toEqual({ "RC/26-27/0001": ["due", 1], "RC/26-27/0002": ["due", 0] });
    expect(wa().map((f) => [f.get("To"), f.get("ContentSid")])).toEqual([["whatsapp:+919000000010", "HXdue"]]);
    expect(JSON.parse(wa()[0]!.get("ContentVariables")!)).toMatchObject({ 1: "RC/26-27/0001", 2: "Test Gopal", 3: "₹46,500" });
    expect(emails()[0]!.text).toContain("Test Lakshmi"); // no WhatsApp contact → call
    fetchMock.mockClear();
    const again = await runPaymentReminders("2026-12-04");
    expect(again.sent).toEqual([]);
    expect(wa()).toHaveLength(0);
  });
  it("day 1 reminder; a failed WhatsApp isn't recorded so tomorrow retries; billing opt-out and holds are respected", async () => {
    state.waOk = false;
    const failed = await runPaymentReminders("2026-12-05");
    expect(failed.failed).toEqual(["RC/26-27/0001"]);
    state.waOk = true;
    const retry = await runPaymentReminders("2026-12-05");
    expect(retry.sent.find((x) => x.invoice === "RC/26-27/0001")).toMatchObject({ kind: "overdue_1", recipients: 1 });
    expect(wa().at(-1)!.get("ContentSid")).toBe("HXover");
    await sql("update family_contacts set notify_billing = false");
    await setBillingHold(admin, pid2, "2026-12-08", "Patient in hospital");
    fetchMock.mockClear();
    const day3 = await runPaymentReminders("2026-12-07");
    expect(wa()).toHaveLength(0); // opted out
    expect(day3.held).toBe(1);   // Lakshmi on hold
    expect(emails()[0]!.text).toMatch(/Test Gopal.*call the family today/);
    await expect(setBillingHold(admin, pid2, "2026-12-20", "")).rejects.toThrow(/why/);
    await sql("update family_contacts set notify_billing = true");
  });
  it("day 7: staff alerted to decide; the pause notice is sent by a person, once, from day 7", async () => {
    state.today = "2026-12-06";
    await expect(sendPauseNotice(admin, invId)).rejects.toThrow(/7 or more days/);
    state.today = "2026-12-11";
    fetchMock.mockClear();
    const r = await runPaymentReminders("2026-12-11");
    expect(r.sent.find((x) => x.invoice === "RC/26-27/0001")!.kind).toBe("pause_staff_alert");
    expect(wa()).toHaveLength(0); // never automatic
    expect(emails()[0]!.text).toContain("48-hour pause notice");
    const sent = await sendPauseNotice(admin, invId);
    expect(sent).toEqual({ sent: 1, pauseOn: "2026-12-13" });
    expect(JSON.parse(wa().at(-1)!.get("ContentVariables")!)).toMatchObject({ 4: "7", 5: "13 Dec 2026" });
    await expect(sendPauseNotice(admin, invId)).rejects.toThrow(/already sent/);
    await expect(sendPauseNotice(admin, inv2)).rejects.toThrow(/No family member has agreed/);
  });
  it("send now: at most once a day; none once the invoice is paid", async () => {
    state.today = "2026-12-12";
    await expect(sendReminderNow(admin, invId)).rejects.toThrow(/last 24 hours/); // pause notice just went
    await sql("update invoice_reminders set sent_at = now() - interval '2 days'");
    expect(await sendReminderNow(admin, invId)).toEqual({ sent: 1 });
    await recordPayment(admin, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 4650000, method: "upi", reference: "UTR-PAID", paidOn: "2026-12-12", payer: "Test Kiran", invoiceRef: "", note: "", invoiceId: invId });
    await expect(sendReminderNow(admin, invId)).rejects.toThrow(/already paid/);
    expect((await runPaymentReminders("2026-12-20")).sent.find((x) => x.invoice === "RC/26-27/0001")).toBeUndefined();
    expect((await listReminders()).filter((x) => x.invoiceId === invId).map((x) => x.kind).sort()).toEqual(["due", "manual", "overdue_1", "overdue_3", "pause_notice", "pause_staff_alert"]);
  });
});

describe("cron endpoint", () => {
  it("refuses calls without Vercel's secret", async () => {
    const { Route } = await import("@/routes/api/cron/payment-reminders");
    const GET = (Route.options as unknown as { server: { handlers: { GET: (a: { request: Request }) => Promise<Response> } } }).server.handlers.GET;
    expect((await GET({ request: new Request("https://x/api/cron/payment-reminders") })).status).toBe(401);
    expect((await GET({ request: new Request("https://x/api/cron/payment-reminders", { headers: { authorization: "Bearer wrong" } }) })).status).toBe(401);
    const ok = await GET({ request: new Request("https://x/api/cron/payment-reminders", { headers: { authorization: "Bearer s3cret" } }) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toHaveProperty("checked");
  });
});

describe("new-invoice message", () => {
  it("goes to the family when an invoice is issued; a failed send is retried by the daily run until the due date", async () => {
    state.today = "2026-12-20";
    fetchMock.mockClear();
    const plan = (await sql("select id from care_plans where patient_id = $1 and status = 'accepted'", [pid]))[0]!["id"] as string;
    const next = await createInvoice(admin, { patientId: pid, carePlanId: plan, issuedOn: "2026-12-20", periodStart: "2027-01-01", periodEnd: "2027-01-31", dueOn: "2026-12-23", billTo: "Test Kiran",
      lineItems: [{ label: "Caregiver", qty: 31, unit: "shifts", unitPricePaise: 150000, priceItemId: null, listPricePaise: null }], discountPaise: 0, gstPercent: 0, notes: "", extra: false });
    expect(await notifyInvoiceIssued(next.id)).toEqual({ attempted: 1, sent: 1 });
    const f = wa().at(-1)!;
    expect(f.get("ContentSid")).toBe("HXnew");
    expect(JSON.parse(f.get("ContentVariables")!)).toMatchObject({ 1: next.number, 2: "Test Gopal", 3: "₹46,500", 4: "1 Jan 2027 – 31 Jan 2027", 5: "23 Dec 2026", 6: "https://ramacares.test/family" });
    expect((await runPaymentReminders("2026-12-21")).sent.find((x) => x.invoice === next.number)).toBeUndefined(); // already sent
    // A second invoice whose message fails at issue time is retried the next morning.
    const extra = await createInvoice(admin, { patientId: pid, carePlanId: plan, issuedOn: "2026-12-20", periodStart: "2027-01-01", periodEnd: "2027-01-31", dueOn: "2026-12-23", billTo: "Test Kiran",
      lineItems: [{ label: "Extra hours", qty: 4, unit: "hours", unitPricePaise: 20000, priceItemId: null, listPricePaise: null }], discountPaise: 0, gstPercent: 0, notes: "", extra: true });
    state.waOk = false;
    expect(await notifyInvoiceIssued(extra.id)).toEqual({ attempted: 1, sent: 0 });
    state.waOk = true;
    const retry = await runPaymentReminders("2026-12-21");
    expect(retry.sent.find((x) => x.invoice === extra.number)).toMatchObject({ kind: "issued", recipients: 1 });
    expect(emails().some((e) => e.text.includes(extra.number))).toBe(false); // a new-invoice notice never triggers a staff "call"
  });
});

