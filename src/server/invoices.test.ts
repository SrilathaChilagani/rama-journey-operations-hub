// @vitest-environment node
// Invoices and due dates on real PostgreSQL (in-memory) with every migration applied.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Staff } from "./auth";
import type { PlanFields } from "@/lib/care-plan";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));

import { cancelInvoice, createInvoice, listInvoices } from "./invoices";
import { listPayments, recordPayment, reversePayment } from "./payments";
import { acceptPlan, savePlan } from "./care-plans";
import { addDays, financialYear, invoiceNumber, invoiceStatus, lateInLastSixMonths, nextMonth, periodsOverlap } from "@/lib/invoices";

const ADMIN = "99999999-9999-4999-8999-999999999999";
const STAFF = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const admin: Staff = { id: ADMIN, name: "Test Admin", email: "a@example.test", role: "admin" };
const staff: Staff = { id: STAFF, name: "Test Staff", email: "s@example.test", role: "staff" };
const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
let pid = "", planId = "";
const line = { label: "Caregiver — 12-hour shift", qty: 31, unit: "shifts", unitPricePaise: 150000, priceItemId: null, listPricePaise: null };
const inv = (over: Partial<Parameters<typeof createInvoice>[1]> = {}) => ({
  patientId: pid, carePlanId: planId, issuedOn: "2026-11-28", periodStart: "2026-12-01", periodEnd: "2026-12-31", dueOn: "2026-12-01",
  billTo: "Test Kiran", lineItems: [line], discountPaise: 0, gstPercent: 0 as const, notes: "", extra: false, ...over,
});

beforeAll(async () => {
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Admin', 'a@example.test', 'admin', 'x'), ($2, 'Test Staff', 's@example.test', 'staff', 'x')`, [ADMIN, STAFF]);
  pid = String((await sql(`insert into patients (name, age, condition, guardian_name, guardian_phone, service_line, journey_step, tier) values ('Test Billing', 80, '', 'Test Kiran', '9', 'Elderly care', 5, 'T2') returning id`))[0]!["id"]);
  const plan: PlanFields = { goals: "Daily support", routine: "", shiftPattern: "12-hour day shift", services: ["personal_care"], redFlags: "", startOn: "2026-12-01", package: "monthly",
    lineItems: [line], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "", priceNote: "" };
  planId = (await savePlan(admin, pid, plan)).id;
  await acceptPlan(admin, planId, "Test Kiran", "phone");
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); });

describe("invoice rules", () => {
  it("financial years, numbers, months and overlaps", () => {
    expect(financialYear("2026-12-04")).toBe("26-27");
    expect(financialYear("2027-03-31")).toBe("26-27");
    expect(financialYear("2027-04-01")).toBe("27-28");
    expect(invoiceNumber("26-27", 7)).toBe("RC/26-27/0007");
    expect(nextMonth("2026-12-15")).toEqual({ start: "2027-01-01", end: "2027-01-31" });
    expect(nextMonth("2027-01-10")).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(periodsOverlap({ start: "2026-12-01", end: "2026-12-31" }, { start: "2026-12-31", end: "2027-01-30" })).toBe(true);
    expect(periodsOverlap({ start: "2026-12-01", end: "2026-12-31" }, { start: "2027-01-01", end: "2027-01-31" })).toBe(false);
  });
});

describe("invoices", () => {
  it("numbers run in order per financial year; refuses future dates, due before issue, double billing", async () => {
    const a = await createInvoice(staff, inv());
    expect(a.number).toBe("RC/26-27/0001");
    await expect(createInvoice(staff, inv({ periodStart: "2026-12-15", periodEnd: "2027-01-14" }))).rejects.toThrow(/already bills/);
    const extra = await createInvoice(staff, inv({ extra: true, lineItems: [{ ...line, label: "Extra hours", qty: 4, unitPricePaise: 20000 }] }));
    expect(extra.number).toBe("RC/26-27/0002");
    await expect(createInvoice(staff, inv({ issuedOn: "2099-01-01" }))).rejects.toThrow(/future/);
    await expect(createInvoice(staff, inv({ periodStart: "2027-01-01", periodEnd: "2027-01-31", dueOn: "2026-11-01" }))).rejects.toThrow(/due date/);
    const january = await createInvoice(staff, inv({ issuedOn: "2026-12-04", periodStart: "2027-01-01", periodEnd: "2027-01-31", dueOn: "2026-12-07" }));
    expect(january.number).toBe("RC/26-27/0003");
    // A new financial year has its own counter, starting again at 0001 (same statement the server uses).
    const next = (await sql(`with c as (insert into invoice_counters (fy, last_no) values ('27-28', 1) on conflict (fy) do update set last_no = invoice_counters.last_no + 1 returning last_no) select last_no from c`))[0]!["last_no"];
    expect(next).toBe(1);
  });
  it("an issued invoice can't be edited or deleted; only cancelled (admin, reason, no payments applied)", async () => {
    const [first] = (await listInvoices(pid)).filter((i) => i.number === "RC/26-27/0001");
    await expect(sql("update invoices set total_paise = 1 where id = $1", [first!.id])).rejects.toThrow(/cannot be changed/);
    await expect(sql("delete from invoices where id = $1", [first!.id])).rejects.toThrow(/cannot be deleted/);
    await expect(cancelInvoice(staff, first!.id, "wrong")).rejects.toThrow(/Only admins/);
    const { id: payId } = await recordPayment(staff, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 1000000, method: "upi", reference: "UTR-INV-1", paidOn: "2026-12-02", payer: "Test Kiran", invoiceRef: "", note: "", invoiceId: first!.id });
    await expect(cancelInvoice(admin, first!.id, "wrong days")).rejects.toThrow(/Payments are applied/);
    await reversePayment(admin, payId, "Applied to the wrong invoice");
    await cancelInvoice(admin, first!.id, "wrong days");
    const [after] = (await listInvoices(pid)).filter((i) => i.id === first!.id);
    expect(after).toMatchObject({ status: "cancelled", cancelReason: "wrong days", cancelledBy: "Test Admin", number: "RC/26-27/0001" });
    await expect(recordPayment(staff, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 100, method: "upi", reference: "UTR-X", paidOn: "2026-12-02", payer: "", invoiceRef: "", note: "", invoiceId: first!.id })).rejects.toThrow(/cancelled/);
  });
  it("payments settle invoices; overdue stages follow B2; late payers are counted", async () => {
    const re = await createInvoice(staff, inv({ issuedOn: "2026-11-28", dueOn: "2026-12-01" })); // re-issued December (first was cancelled)
    expect(re.number).toBe("RC/26-27/0004");
    const [i] = (await listInvoices(pid)).filter((x) => x.id === re.id);
    expect(i!.totalPaise).toBe(4650000);
    let pays = await listPayments(pid);
    expect(invoiceStatus(i!, pays, "2026-12-01").stage).toBe("due");
    expect(invoiceStatus(i!, pays, "2026-12-02")).toMatchObject({ stage: "reminder", daysOverdue: 1 });
    expect(invoiceStatus(i!, pays, "2026-12-04").stage).toBe("call");
    expect(invoiceStatus(i!, pays, "2026-12-08").stage).toBe("pause_notice");
    await recordPayment(staff, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 2000000, method: "bank_transfer", reference: "UTR-INV-2", paidOn: "2026-12-03", payer: "Test Kiran", invoiceRef: "", note: "", invoiceId: re.id });
    pays = await listPayments(pid);
    expect(invoiceStatus(i!, pays, "2026-12-03")).toMatchObject({ paid: 2000000, balance: 2650000, partlyPaid: true });
    await recordPayment(staff, { patientId: pid, carePlanId: planId, kind: "received", amountPaise: 2650000, method: "upi", reference: "UTR-INV-3", paidOn: "2026-12-04", payer: "Test Kiran", invoiceRef: "", note: "", invoiceId: re.id });
    pays = await listPayments(pid);
    expect(invoiceStatus(i!, pays, "2026-12-04")).toMatchObject({ stage: "paid", balance: 0, late: true });
    const all = (await listInvoices(pid)).filter((x) => x.status === "issued");
    expect(lateInLastSixMonths(all, pays, "2026-12-10")).toBeGreaterThanOrEqual(2); // the paid-late one + the unpaid extra past its due date
    const actions = (await sql("select action from audit_events where action like 'invoice.%'")).map((r) => r["action"]);
    expect(actions.filter((a) => a === "invoice.issued").length).toBeGreaterThanOrEqual(4);
    expect(actions).toContain("invoice.cancelled");
  });
});
