// @vitest-environment node
// Refund reminders and notices on real PostgreSQL (in-memory) with every migration applied;
// WhatsApp and email are faked — nothing leaves the machine.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";
import type { PlanFields } from "@/lib/care-plan";

const state = vi.hoisted(() => ({ db: null as PGlite | null, today: "2026-12-04" }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));
vi.mock("@/lib/leads", async (orig) => ({ ...(await orig<typeof import("@/lib/leads")>()), todayIST: () => state.today }));

import { listRefundNotices, notifyRefundPaid, notifyRefundScheduled, runRefundReminders } from "./refund-reminders";
import { acceptPlan, savePlan } from "./care-plans";
import { settleEarlyEnd, voidSettlement } from "./settlements";
import { recordPayment } from "./payments";
import { refundStaffReminder, workingDaysUntil } from "@/lib/payments";

const ADMIN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const admin: Staff = { id: ADMIN, name: "Test Admin", email: "a@example.test", role: "admin" };
const ENV = { TWILIO_ACCOUNT_SID: "ACt", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "whatsapp:+919182683228", RESEND_API_KEY: "re", STAFF_ALERT_EMAILS: "staff@example.test",
  STAFF_ALERT_WHATSAPP: "+919000000099", TWILIO_WA_CONTENT_RAMA_REFUND_STAFF: "HXrs", TWILIO_WA_CONTENT_RAMA_REFUND_SCHEDULED: "HXsch", TWILIO_WA_CONTENT_RAMA_REFUND_PAID: "HXpaid", STAFF_AUDIT_ENABLED: "true" };
const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify(String(url).includes("twilio") ? { sid: "SM1" } : { id: "e1" }), { status: String(url).includes("twilio") ? 201 : 200 }));
const wa = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("twilio")).map(([, i]) => new URLSearchParams(String(i!.body)));
let pid = "", planId = "", settlementId = "";

beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", fetchMock);
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Admin', 'a@example.test', 'admin', 'x')`, [ADMIN]);
  pid = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Gopal', 80, '', 'Test Kiran', '9', 'Elderly care', 5, 'T2') returning id`))[0]!["id"]);
  await sql(`insert into family_contacts (patient_id, name, relationship, phone, consent_at) values ($1, 'Test Kiran', 'son', '+919000000020', now())`, [pid]);
  const plan: PlanFields = { goals: "Recovery", routine: "", shiftPattern: "24-hour live-in", services: ["personal_care"], redFlags: "", startOn: "2026-12-01", package: "30_day",
    lineItems: [{ label: "Caregiver", qty: 30, unit: "days", unitPricePaise: 160000, priceItemId: null, listPricePaise: 200000 }], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "", priceNote: "3 months" };
  planId = (await savePlan(admin, pid, plan)).id;
  await acceptPlan(admin, planId, "Test Kiran", "phone");
  await recordPayment(admin, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 4800000, method: "upi", reference: "UTR-IN", paidOn: "2026-12-01", payer: "Test Kiran", invoiceRef: "", note: "" });
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(() => { fetchMock.mockClear(); });

describe("refund reminder rules", () => {
  it("2 working days before, on the deadline, then each overdue working day; nothing at weekends or once paid", () => {
    expect(workingDaysUntil("2026-12-10", "2026-12-14")).toBe(2); // Thu → Mon
    const none = new Set<never>();
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-10", none, false)).toBeNull();          // 3 working days left
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-11", none, false)).toBe("staff_soon");  // Fri, 2 left
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-14", new Set(["staff_soon"]), false)).toBeNull();
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-15", new Set(["staff_soon"]), false)).toBe("staff_due");
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-16", new Set(["staff_soon", "staff_due"]), false)).toBe("staff_overdue");
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-16", none, true)).toBeNull();           // already today
    expect(refundStaffReminder(100, "2026-12-15", "2026-12-19", none, false)).toBeNull();          // Saturday
    expect(refundStaffReminder(0, "2026-12-15", "2026-12-16", none, false)).toBeNull();            // paid
  });
});

describe("refund notices", () => {
  it("family told the refund is approved and by when, once", async () => {
    state.today = "2026-12-04"; // Friday
    ({ id: settlementId } = await settleEarlyEnd(admin, { carePlanId: planId, endedOn: "2026-12-04", daysUsed: 4, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, waiverNote: "", otherDeductionsPaise: 0, deductionNote: "" }));
    // The refund deadline counts from the settlement's created_at (the real clock), so pin it to the test's "today".
    await sql(`update plan_settlements set created_at = '2026-12-04T10:00:00+05:30' where id = $1`, [settlementId]);
    expect(await notifyRefundScheduled(settlementId)).toEqual({ attempted: 1, sent: 1 }); // refund 48,000 − 12,000 = ₹36,000
    const f = wa().at(-1)!;
    expect([f.get("To"), f.get("ContentSid")]).toEqual(["whatsapp:+919000000020", "HXsch"]);
    expect(JSON.parse(f.get("ContentVariables")!)).toMatchObject({ 1: "₹36,000", 2: "Test Gopal", 3: "15 Dec 2026" });
    await notifyRefundScheduled(settlementId);
    expect((await listRefundNotices()).filter((n) => n.kind === "scheduled")).toHaveLength(1);
  });
  it("staff reminded before and on the deadline, then daily while overdue (WhatsApp + email)", async () => {
    expect((await runRefundReminders("2026-12-10")).reminded).toEqual([]);
    const soon = await runRefundReminders("2026-12-11");
    expect(soon.reminded).toEqual([{ patient: "Test Gopal", kind: "staff_soon" }]);
    expect(wa().map((x) => [x.get("To"), x.get("ContentSid")])).toEqual([["whatsapp:+919000000099", "HXrs"]]);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("resend"))).toBe(true);
    expect((await runRefundReminders("2026-12-15")).reminded[0]!.kind).toBe("staff_due");
    expect((await runRefundReminders("2026-12-16")).reminded[0]!.kind).toBe("staff_overdue");
    expect((await runRefundReminders("2026-12-16")).reminded).toEqual([]); // once a day
    expect((await runRefundReminders("2026-12-17")).reminded[0]!.kind).toBe("staff_overdue");
  });
  it("recording the refund tells the family with the reference and stops staff reminders", async () => {
    state.today = "2026-12-17";
    const { id } = await recordPayment(admin, { patientId: pid, carePlanId: planId, kind: "refund", amountPaise: 3600000, method: "bank_transfer", reference: "UTR-REF-9", paidOn: "2026-12-17", payer: "Test Kiran", invoiceRef: "", note: "" });
    expect(await notifyRefundPaid(id)).toEqual({ attempted: 1, sent: 1 });
    expect(JSON.parse(wa().at(-1)!.get("ContentVariables")!)).toMatchObject({ 1: "₹36,000", 3: "17 Dec 2026", 4: "UTR-REF-9" });
    expect((await runRefundReminders("2026-12-18")).reminded).toEqual([]);
    expect((await listRefundNotices()).filter((n) => n.kind === "paid")).toHaveLength(1);
  });
  it("a voided settlement gets no reminders", async () => {
    await voidSettlement(admin, settlementId, "test correction");
    expect((await runRefundReminders("2026-12-21")).reminded).toEqual([]);
  });
});
