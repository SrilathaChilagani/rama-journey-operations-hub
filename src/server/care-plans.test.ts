// @vitest-environment node
// Care plan & quote lifecycle on real PostgreSQL (in-memory) with every migration applied.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";
import type { PlanFields } from "@/lib/care-plan";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));
const who = vi.hoisted(() => ({ role: "admin" as "admin" | "staff" }));
vi.mock("./auth", () => ({ requireStaff: async () => ({ id: "66666666-6666-4666-8666-666666666666", name: "Test Care Manager", email: "cm@example.test", role: who.role }) }));
const ADMIN = "66666666-6666-4666-8666-666666666666";
const staff: Staff = { id: ADMIN, name: "Test Care Manager", email: "cm@example.test", role: "admin" };

import { acceptPlan, declinePlan, listPlanRows, revisePlan, savePlan, sendPlan } from "./care-plans";
import { quoteTotals, toPaise, rupees, planMissing, priceChanges, earlyEndSettlement, daysUsed, standardDailyPaise } from "@/lib/care-plan";
import { listSettlements, settleEarlyEnd } from "./settlements";
import { listPrices, listPublicPrices, savePrice } from "./price-list";

const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const PLAN: PlanFields = {
  goals: "Safe recovery", routine: "", shiftPattern: "24-hour live-in", services: ["personal_care", "medicines"], redFlags: "",
  startOn: "2026-12-10", package: "30_day", validUntil: "2026-12-20", notes: "Includes weekends", priceNote: "Agreed with son: ₹1,000 off",
  lineItems: [{ label: "Caregiver — 24-hour live-in", qty: 30, unit: "days", unitPricePaise: 200000, priceItemId: null, listPricePaise: null }, { label: "Nurse supervision visit", qty: 4, unit: "visits", unitPricePaise: 75050, priceItemId: null, listPricePaise: null }],
  discountPaise: 100000, gstPercent: 5,
};
let pid = "";

beforeAll(async () => {
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Care Manager', 'cm@example.test', 'admin', 'x')`, [ADMIN]);
  pid = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Plan Patient', 80, '', 'Test G', '9000000003', 'Elderly care', 3, 'T2') returning id`))[0]!["id"]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); });

describe("quote maths", () => {
  it("adds lines, caps the discount at the subtotal, applies GST after discount, and parses rupees", () => {
    expect(quoteTotals(PLAN.lineItems, PLAN.discountPaise, 5)).toEqual({ subtotal: 6300200, discount: 100000, taxable: 6200200, gst: 310010, total: 6510210 });
    expect(quoteTotals([{ qty: 1, unitPricePaise: 5000 }], 999999, 0).total).toBe(0);
    expect(toPaise("1,500.50")).toBe(150050);
    expect(toPaise("")).toBe(0);
    expect(toPaise("12.345")).toBeNull();
    expect(rupees(150050)).toBe("₹1,500.50");
    expect(planMissing({ ...PLAN, goals: "", lineItems: [], discountPaise: 0 })).toEqual(["care goals", "at least one quote line"]);
  });
  it("a price below or above the list, or a discount, needs a reason before sending", () => {
    const lines = [{ label: "Caregiver — 12-hour shift", qty: 30, unit: "shifts", unitPricePaise: 135000, priceItemId: null, listPricePaise: 150000 }];
    const pc = priceChanges(lines, 0);
    expect(pc).toMatchObject({ listTotal: 4500000, agreedTotal: 4050000, saving: 450000, negotiated: true });
    expect(pc.changed).toEqual([{ label: "Caregiver — 12-hour shift", list: 150000, agreed: 135000, qty: 30 }]);
    expect(planMissing({ ...PLAN, lineItems: lines, discountPaise: 0, priceNote: "" })).toEqual(["why the price differs from the price list"]);
    expect(planMissing({ ...PLAN, lineItems: lines, discountPaise: 0, priceNote: "Agreed with Kiran for 3 months" })).toEqual([]);
    expect(priceChanges([{ ...lines[0]!, unitPricePaise: 150000 }], 0).negotiated).toBe(false); // at list price: no reason needed
  });
});

describe("care plan lifecycle", () => {
  it("saves a draft with server-calculated totals; only one open plan per patient", async () => {
    const { id } = await savePlan(staff, pid, PLAN);
    const again = await savePlan(staff, pid, { ...PLAN, notes: "Updated" });
    expect(again.id).toBe(id); // same open draft, updated
    const [plan] = await listPlanRows(pid);
    expect(plan).toMatchObject({ version: 1, status: "draft", subtotalPaise: 6300200, totalPaise: 6510210, notes: "Updated", createdBy: "Test Care Manager" });
  });
  it("won't send an incomplete plan; editing a sent plan puts it back to draft", async () => {
    const [draft] = await listPlanRows(pid);
    await savePlan(staff, pid, { ...PLAN, startOn: null });
    await expect(sendPlan(staff, draft!.id)).rejects.toThrow(/proposed start date/);
    await savePlan(staff, pid, PLAN);
    await sendPlan(staff, draft!.id);
    expect((await listPlanRows(pid))[0]!.status).toBe("sent");
    await savePlan(staff, pid, { ...PLAN, notes: "Changed after sending" });
    expect((await listPlanRows(pid))[0]).toMatchObject({ status: "draft", sentAt: null });
  });
  it("a family member can accept only a plan that was sent to them", async () => {
    const [draft] = await listPlanRows(pid);
    await expect(acceptPlan(null, draft!.id, "Test Family", "family_portal")).rejects.toThrow(/isn't ready/);
    await sendPlan(staff, draft!.id);
    await acceptPlan(null, draft!.id, "Test Family", "family_portal");
    expect((await listPlanRows(pid))[0]).toMatchObject({ status: "accepted", acceptedBy: "Test Family", acceptedMethod: "family_portal" });
    await expect(sendPlan(staff, draft!.id)).rejects.toThrow(/already accepted/);
  });
  it("a revision is a new version; accepting it supersedes the old one; declines are recorded", async () => {
    const { id: v2 } = await revisePlan(staff, pid);
    await savePlan(staff, pid, { ...PLAN, lineItems: [PLAN.lineItems[0]!] });
    await declinePlan(staff, v2, "Wants fewer hours");
    const { id: v3 } = await revisePlan(staff, pid);
    await acceptPlan(staff, v3, "Test G", "in_person");
    const versions = (await listPlanRows(pid)).map((p) => [p.version, p.status]);
    expect(versions).toEqual([[3, "accepted"], [2, "declined"], [1, "superseded"]]);
    const actions = (await sql("select action, actor_id is null as family from audit_events where action like 'care_plan.%' order by occurred_at")).map((r) => `${r["action"]}${r["family"] ? "(family)" : ""}`);
    expect(actions).toContain("care_plan.accepted(family)");
    expect(actions.filter((a) => a === "care_plan.revised")).toHaveLength(2);
  });
  it("no plans before the assessment or after closure", async () => {
    const early = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line) values ('Test Early', 70, '', 'G', '9', 'Elderly care') returning id`))[0]!["id"]);
    await expect(savePlan(staff, early, PLAN)).rejects.toThrow(/home assessment/);
    await sql("update patients set journey_step = 8 where id = $1", [pid]);
    await expect(revisePlan(staff, pid)).rejects.toThrow(/closed/);
  });
});

describe("price list", () => {
  it("admins add and change prices; every change is kept; staff can read but not change", async () => {
    const { id } = await savePrice({ name: "Caregiver — 12-hour shift", unit: "shift", pricePaise: 150000, serviceLine: "Elderly care", showOnWebsite: true, active: true, sort: 1, note: "Minimum 7 days" });
    await savePrice({ id, name: "Caregiver — 12-hour shift", unit: "shift", pricePaise: 160000, serviceLine: "Elderly care", showOnWebsite: true, active: true, sort: 1, note: "Minimum 7 days" });
    await savePrice({ name: "Internal rate", unit: "", pricePaise: 1, serviceLine: null, showOnWebsite: false, active: true, sort: 2, note: "" });
    const all = await listPrices();
    const shift = all.find((p) => p.id === id)!;
    expect(shift.pricePaise).toBe(160000);
    // Same-millisecond rows can tie in PGlite, so compare as a set.
    expect(shift.history.map((h) => `${h.oldPaise}→${h.newPaise} by ${h.by}`).sort()).toEqual(["150000→160000 by Test Care Manager", "null→150000 by Test Care Manager"]);
    expect(await listPublicPrices()).toEqual([{ name: "Caregiver — 12-hour shift", unit: "shift", pricePaise: 160000, serviceLine: "Elderly care", note: "Minimum 7 days" }]);
    who.role = "staff";
    await expect(savePrice({ name: "X", unit: "", pricePaise: 1, serviceLine: null, showOnWebsite: false, active: true, sort: 0, note: "" })).rejects.toThrow(/Only admins/);
    expect((await listPrices()).length).toBe(2);
    who.role = "admin";
  });
  it("a quote line keeps the list price it was made with, and the reason is saved", async () => {
    const p2 = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Negotiated', 75, '', 'G', '9', 'Elderly care', 3, 'T1') returning id`))[0]!["id"]);
    const line = { label: "Caregiver — 12-hour shift", qty: 30, unit: "shift", unitPricePaise: 140000, priceItemId: null, listPricePaise: 160000 };
    const { id } = await savePlan(staff, p2, { ...PLAN, lineItems: [line], discountPaise: 0, gstPercent: 0, priceNote: "" });
    await expect(sendPlan(staff, id)).rejects.toThrow(/why the price differs/);
    await savePlan(staff, p2, { ...PLAN, lineItems: [line], discountPaise: 0, gstPercent: 0, priceNote: "Agreed with the daughter on the call; 3-month commitment" });
    await sendPlan(staff, id);
    const [saved] = await listPlanRows(p2);
    expect(saved!.lineItems[0]).toMatchObject({ unitPricePaise: 140000, listPricePaise: 160000 });
    expect(saved!.priceNote).toMatch(/3-month/);
    expect(saved!.totalPaise).toBe(4200000);
  });
});

describe("package ended early (policy B4)", () => {
  it("re-charges days used at the standard rate plus 2 days' notice, capped at what was paid", () => {
    // 30-day package: list ₹2,000/day (₹60,000) sold at ₹48,000. Used 10 days.
    const r = earlyEndSettlement({ packageDays: 30, daysUsed: 10, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, otherDeductionsPaise: 0 });
    expect(r).toMatchObject({ usedCharge: 2000000, noticeDays: 2, noticeCharge: 400000, careCharge: 2400000, refund: 2400000, balanceDue: 0, capped: false, discountLost: 400000 });
    // Used 25 days: 25×2,000 + 2×2,000 = ₹54,000 > ₹48,000 paid → nothing back, nothing more owed for care.
    expect(earlyEndSettlement({ packageDays: 30, daysUsed: 25, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, otherDeductionsPaise: 0 })).toMatchObject({ careCharge: 4800000, refund: 0, balanceDue: 0, capped: true });
    // Damage beyond the remaining balance creates an amount due.
    expect(earlyEndSettlement({ packageDays: 30, daysUsed: 25, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, otherDeductionsPaise: 300000 })).toMatchObject({ refund: 0, balanceDue: 300000 });
    // Waived notice; notice never runs past the package end.
    expect(earlyEndSettlement({ packageDays: 7, daysUsed: 3, paidPaise: 1000000, standardDailyPaise: 150000, noticeWaived: true, otherDeductionsPaise: 0 })).toMatchObject({ noticeDays: 0, careCharge: 450000, refund: 550000 });
    expect(earlyEndSettlement({ packageDays: 7, daysUsed: 6, paidPaise: 1000000, standardDailyPaise: 100000, noticeWaived: false, otherDeductionsPaise: 0 }).noticeDays).toBe(1);
    expect(daysUsed("2026-12-01", "2026-12-10")).toBe(10);
    expect(daysUsed("2026-12-10", "2026-12-01")).toBe(0);
    expect(standardDailyPaise([{ label: "Caregiver", qty: 30, unit: "days", unitPricePaise: 160000, priceItemId: null, listPricePaise: 200000 }], 30)).toBe(200000);
  });
  it("records one settlement per accepted package, with reasons for waivers and deductions; recalculated on the server", async () => {
    const p3 = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Early End', 79, '', 'G', '9', 'Elderly care', 5, 'T2') returning id`))[0]!["id"]);
    const line = { label: "Caregiver — 24-hour live-in", qty: 30, unit: "days", unitPricePaise: 160000, priceItemId: null, listPricePaise: 200000 };
    const { id } = await savePlan(staff, p3, { ...PLAN, startOn: "2026-12-01", package: "30_day", lineItems: [line], discountPaise: 0, gstPercent: 0, priceNote: "3-month commitment" });
    const base = { carePlanId: id, endedOn: "2026-12-10", daysUsed: 10, paidPaise: 4800000, standardDailyPaise: 200000, noticeWaived: false, waiverNote: "", otherDeductionsPaise: 0, deductionNote: "" };
    await expect(settleEarlyEnd(staff, base)).rejects.toThrow(/Only an accepted plan/);
    await acceptPlan(staff, id, "Test G", "phone");
    await expect(settleEarlyEnd(staff, { ...base, daysUsed: 12 })).rejects.toThrow(/days between the start/);
    await expect(settleEarlyEnd(staff, { ...base, endedOn: "2026-11-30" })).rejects.toThrow(/before the start/);
    await expect(settleEarlyEnd(staff, { ...base, noticeWaived: true })).rejects.toThrow(/written reason/);
    await expect(settleEarlyEnd(staff, { ...base, otherDeductionsPaise: 50000 })).rejects.toThrow(/what the other deductions/);
    await settleEarlyEnd(staff, { ...base, otherDeductionsPaise: 50000, deductionNote: "Unpaid equipment rent" });
    const [saved] = (await listSettlements()).filter((x) => x.carePlanId === id);
    expect(saved).toMatchObject({ daysUsed: 10, noticeDays: 2, careChargePaise: 2400000, otherDeductionsPaise: 50000, refundPaise: 2350000, balanceDuePaise: 0, createdBy: "Test Care Manager" });
    await expect(settleEarlyEnd(staff, base)).rejects.toThrow(/already been settled/);
    expect((await sql("select action from audit_events where action = 'care_plan.settled'"))).toHaveLength(1);
  });
  it("only applies to 7, 15 and 30-day packages", async () => {
    const p4 = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Monthly', 70, '', 'G', '9', 'Elderly care', 5, 'T1') returning id`))[0]!["id"]);
    const { id } = await savePlan(staff, p4, { ...PLAN, package: "monthly", priceNote: "x" });
    await acceptPlan(staff, id, "G", "phone");
    await expect(settleEarlyEnd(staff, { carePlanId: id, endedOn: "2026-12-10", daysUsed: 5, paidPaise: 1, standardDailyPaise: 1, noticeWaived: false, waiverNote: "", otherDeductionsPaise: 0, deductionNote: "" })).rejects.toThrow(/packages only/);
  });
});
