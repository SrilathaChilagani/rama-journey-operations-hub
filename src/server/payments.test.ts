// @vitest-environment node
// Payments ledger + settlement corrections on real PostgreSQL (in-memory) with every migration applied.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";
import type { PlanFields } from "@/lib/care-plan";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));

import { listPayments, recordPayment, reversePayment } from "./payments";
import { acceptPlan, savePlan } from "./care-plans";
import { listSettlements, settleEarlyEnd, voidSettlement } from "./settlements";
import { addWorkingDays, effective, ledgerTotals, settlementStatus, type Payment } from "@/lib/payments";

const ADMIN = "77777777-7777-4777-8777-777777777777";
const STAFF = "88888888-8888-4888-8888-888888888888";
const admin: Staff = { id: ADMIN, name: "Test Admin", email: "a@example.test", role: "admin" };
const staff: Staff = { id: STAFF, name: "Test Staff", email: "s@example.test", role: "staff" };
const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
let pid = "", planId = "";
const pay = (over: Partial<Parameters<typeof recordPayment>[1]> = {}) => ({
  patientId: pid, carePlanId: planId, kind: "received" as const, amountPaise: 4800000, method: "upi" as const, reference: "UTR123456",
  paidOn: "2026-12-01", payer: "Test G", invoiceRef: "INV-1", note: "", ...over,
});

beforeAll(async () => {
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Admin', 'a@example.test', 'admin', 'x'), ($2, 'Test Staff', 's@example.test', 'staff', 'x')`, [ADMIN, STAFF]);
  pid = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Ledger', 80, '', 'G', '9', 'Elderly care', 5, 'T2') returning id`))[0]!["id"]);
  const plan: PlanFields = { goals: "Recovery", routine: "", shiftPattern: "24-hour live-in", services: ["personal_care"], redFlags: "", startOn: "2026-12-01", package: "30_day",
    lineItems: [{ label: "Caregiver", qty: 30, unit: "days", unitPricePaise: 160000, priceItemId: null, listPricePaise: 200000 }], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "", priceNote: "3 months" };
  planId = (await savePlan(admin, pid, plan)).id;
  await acceptPlan(admin, planId, "Test G", "phone");
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); });

describe("ledger rules", () => {
  it("working days skip weekends; reversed entries stop counting", () => {
    expect(addWorkingDays("2026-12-04", 7)).toBe("2026-12-15"); // Fri + 7 working days
    const base = { patientId: "p", carePlanId: null, method: "upi" as const, reference: "r", paidOn: "2026-12-01", payer: "", invoiceRef: "", note: "", recordedBy: null, createdAt: "", invoiceId: null };
    const all: Payment[] = [
      { ...base, id: "a", kind: "received", amountPaise: 1000, reversesId: null },
      { ...base, id: "b", kind: "received", amountPaise: 500, reversesId: null },
      { ...base, id: "c", kind: "reversal", amountPaise: 500, reversesId: "b" },
      { ...base, id: "d", kind: "refund", amountPaise: 200, reversesId: null },
    ];
    expect(effective(all).map((p) => p.id)).toEqual(["a", "d"]);
    expect(ledgerTotals(all)).toEqual({ received: 1000, refunded: 200, net: 800 });
  });
});

describe("payments ledger", () => {
  it("staff record money received; only admins record refunds; a reference is required; no future dates", async () => {
    await recordPayment(staff, pay());
    await expect(recordPayment(staff, pay({ kind: "refund", amountPaise: 1000 }))).rejects.toThrow(/Only admins/);
    await expect(recordPayment(staff, pay({ reference: "x" }))).rejects.toThrow(/transaction reference/);
    await expect(recordPayment(staff, pay({ paidOn: "2099-01-01" }))).rejects.toThrow(/future/);
    await expect(recordPayment(admin, pay({ kind: "refund", amountPaise: 9_000_000 }))).rejects.toThrow(/more than the money received/);
    expect(ledgerTotals(await listPayments(pid)).received).toBe(4800000);
  });
  it("entries can't be edited or deleted — the database refuses; a wrong entry is reversed once, with a reason, by an admin", async () => {
    await expect(sql("update payments set amount_paise = 1")).rejects.toThrow(/append-only/);
    await expect(sql("delete from payments")).rejects.toThrow(/append-only/);
    const { id: dup } = await recordPayment(staff, pay({ reference: "UTR-DUPLICATE" }));
    await expect(reversePayment(staff, dup, "Entered twice")).rejects.toThrow(/Only admins/);
    await expect(reversePayment(admin, dup, " ")).rejects.toThrow(/why/);
    const { id: rev } = await reversePayment(admin, dup, "Entered twice");
    await expect(reversePayment(admin, dup, "again")).rejects.toThrow(/already been reversed/);
    await expect(reversePayment(admin, rev, "undo")).rejects.toThrow(/can't itself be reversed/);
    expect(ledgerTotals(await listPayments(pid)).received).toBe(4800000);
    const actions = (await sql("select action from audit_events where action like 'payment.%' order by occurred_at")).map((r) => r["action"]);
    expect(actions.filter((a) => a === "payment.reversed")).toHaveLength(1);
  });
});

describe("settlement corrections", () => {
  it("void and re-issue (admins only, with a reason); refunds already paid count against the corrected settlement", async () => {
    const base = { carePlanId: planId, endedOn: "2026-12-10", daysUsed: 10, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, waiverNote: "", otherDeductionsPaise: 0, deductionNote: "" };
    const { id: first } = await settleEarlyEnd(admin, base); // refund 48,000 − 24,000 = ₹24,000
    await recordPayment(admin, pay({ kind: "refund", amountPaise: 1000000, reference: "UTR-REFUND-1" })); // ₹10,000 paid so far
    await expect(settleEarlyEnd(admin, { ...base, daysUsed: 8 })).rejects.toThrow(/already been settled/);
    await expect(voidSettlement(staff, first, "wrong days")).rejects.toThrow(/Only admins/);
    await expect(voidSettlement(admin, first, "")).rejects.toThrow(/why/);
    await voidSettlement(admin, first, "2 hospital days missed");
    await expect(voidSettlement(admin, first, "again")).rejects.toThrow(/already voided/);
    const { id: second } = await settleEarlyEnd(admin, { ...base, daysUsed: 8 }); // refund 48,000 − 20,000 = ₹28,000
    const all = await listSettlements();
    const old = all.find((x) => x.id === first)!;
    const now = all.find((x) => x.id === second)!;
    expect(old).toMatchObject({ voidReason: "2 hospital days missed", voidedBy: "Test Admin" });
    expect(now).toMatchObject({ replacesId: first, refundPaise: 2800000, voidedAt: null });
    const st = settlementStatus(now, (await listPayments(pid)).filter((p) => p.carePlanId === planId), "2026-12-04");
    expect(st).toMatchObject({ refunded: 1000000, refundOwed: 1800000, overRefunded: 0, refundDueBy: addWorkingDays(now.createdAt.slice(0, 10), 7) });
    expect(settlementStatus(now, [], "2099-01-01").refundOverdue).toBe(true);
    expect((await sql("select action from audit_events where action = 'care_plan.settlement_voided'"))).toHaveLength(1);
  });
});
