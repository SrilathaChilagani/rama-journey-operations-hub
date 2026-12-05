// Care plan & written quote (journey step 3). Shared by the console, the printable quote, the family
// portal and the server (which recalculates every total). Money is whole paise, never floats.
// Prices are NOT built in — staff enter each amount (the owner's price list is still [TO SET]).
import { z } from "zod";

export const SHIFT_PATTERNS = ["12-hour day shift", "12-hour night shift", "24-hour live-in", "Day visits", "Equipment only", "Custom (see routine)"] as const;
export const PACKAGES = { per_shift: "Per shift", "7_day": "7-day package", "15_day": "15-day package", "30_day": "30-day package", monthly: "Monthly (rolling)", one_time: "One-time" } as const;
export type PackageKey = keyof typeof PACKAGES;
export const GST_RATES = [0, 5, 12, 18] as const; // which applies is for the CA to confirm (compliance checklist §3)
export const ACCEPT_METHODS = { in_person: "In person (signed)", phone: "On the phone", whatsapp: "On WhatsApp", email: "By email", family_portal: "In the family portal" } as const;
export type AcceptMethod = keyof typeof ACCEPT_METHODS;
export type PlanStatus = "draft" | "sent" | "accepted" | "declined" | "superseded";

// What the plan covers — ids are stored, so never rename or reuse one.
export const PLAN_SERVICES = [
  { id: "personal_care", label: "Personal care (bathing, toileting, dressing)" },
  { id: "medicines", label: "Medicine reminders / administration" },
  { id: "vitals", label: "Vitals monitoring (BP, oxygen, sugar)" },
  { id: "meals", label: "Meals and feeding support" },
  { id: "mobility", label: "Mobility, transfers and exercises" },
  { id: "wound", label: "Wound, catheter or stoma care" },
  { id: "physio", label: "Physiotherapy sessions" },
  { id: "nurse_visits", label: "Nurse supervision visits" },
  { id: "doctor_on_call", label: "Doctor on call" },
  { id: "companionship", label: "Companionship and engagement" },
  { id: "dementia", label: "Dementia care" },
  { id: "palliative", label: "Palliative care" },
  { id: "equipment", label: "Equipment rental / supply" },
  { id: "daily_report", label: "Daily report to family on WhatsApp" },
] as const;
export type PlanServiceId = (typeof PLAN_SERVICES)[number]["id"];
export const PLAN_SERVICE_IDS = PLAN_SERVICES.map((s) => s.id) as [PlanServiceId, ...PlanServiceId[]];
export const serviceLabel = (id: string) => PLAN_SERVICES.find((s) => s.id === id)?.label ?? id;

/** Common quote lines to start from; staff type the price. */
export const LINE_PRESETS = [
  "Caregiver — 12-hour shift", "Caregiver — 24-hour live-in", "Registered nurse — shift", "Nurse supervision visit",
  "Physiotherapy session", "Home assessment", "Equipment rental (per month)", "Consumables / supplies",
] as const;

export const lineItemSchema = z.object({
  label: z.string().trim().min(1, "Describe each line").max(120),
  qty: z.number().int().min(1).max(1000),
  unit: z.string().trim().max(30).default(""), // e.g. "shifts", "visits", "months"
  unitPricePaise: z.number().int().min(0).max(100_000_000), // agreed price, up to ₹10 lakh per unit
  // Where the line came from on the price list, and the standard price at the time — so a
  // negotiated price is always visible against the list price.
  priceItemId: z.string().uuid().nullable().default(null),
  listPricePaise: z.number().int().min(0).max(100_000_000).nullable().default(null),
});
export type LineItem = z.infer<typeof lineItemSchema>;

export const planFieldsSchema = z.object({
  goals: z.string().trim().max(2000).default(""),
  routine: z.string().trim().max(3000).default(""),
  shiftPattern: z.enum(SHIFT_PATTERNS).or(z.literal("")).default(""),
  services: z.array(z.enum(PLAN_SERVICE_IDS)).max(PLAN_SERVICE_IDS.length).default([]),
  redFlags: z.string().trim().max(2000).default(""),
  startOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  package: z.enum(Object.keys(PACKAGES) as [PackageKey, ...PackageKey[]]).default("monthly"),
  lineItems: z.array(lineItemSchema).max(20).default([]),
  discountPaise: z.number().int().min(0).max(100_000_000).default(0),
  gstPercent: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18)]).default(0),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  notes: z.string().trim().max(2000).default(""),
  /** Internal: why the agreed price differs from the list (who agreed, what was traded). Not shown to the family. */
  priceNote: z.string().trim().max(1000).default(""),
});
export type PlanFields = z.infer<typeof planFieldsSchema>;

export type CarePlan = PlanFields & {
  id: string; patientId: string; version: number; status: PlanStatus;
  subtotalPaise: number; totalPaise: number;
  sentAt: string | null; acceptedAt: string | null; acceptedBy: string | null; acceptedMethod: AcceptMethod | null;
  declinedReason: string; createdBy: string | null; createdAt: string; updatedAt: string;
};

/** Subtotal, discount (never more than the subtotal), GST on the discounted amount, total — all paise. */
export function quoteTotals(lines: Pick<LineItem, "qty" | "unitPricePaise">[], discountPaise: number, gstPercent: number) {
  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitPricePaise, 0);
  const discount = Math.min(Math.max(0, discountPaise), subtotal);
  const taxable = subtotal - discount;
  const gst = Math.round((taxable * gstPercent) / 100);
  return { subtotal, discount, taxable, gst, total: taxable + gst };
}

/** Lines where the agreed price differs from the price list, plus list vs agreed totals (paise). */
export function priceChanges(lines: LineItem[], discountPaise: number) {
  const changed = lines.filter((l) => l.listPricePaise !== null && l.listPricePaise !== l.unitPricePaise)
    .map((l) => ({ label: l.label, list: l.listPricePaise!, agreed: l.unitPricePaise, qty: l.qty }));
  const listTotal = lines.reduce((sum, l) => sum + l.qty * (l.listPricePaise ?? l.unitPricePaise), 0);
  const agreedBeforeDiscount = lines.reduce((sum, l) => sum + l.qty * l.unitPricePaise, 0);
  const agreedTotal = agreedBeforeDiscount - Math.min(Math.max(0, discountPaise), agreedBeforeDiscount);
  return { changed, listTotal, agreedTotal, saving: listTotal - agreedTotal, negotiated: changed.length > 0 || discountPaise > 0 };
}

/** What still stops a plan being sent or accepted (empty = ready). */
export function planMissing(p: Pick<PlanFields, "goals" | "shiftPattern" | "services" | "lineItems" | "startOn"> & Partial<Pick<PlanFields, "discountPaise" | "priceNote">>): string[] {
  const negotiated = priceChanges(p.lineItems, p.discountPaise ?? 0).negotiated;
  return [
    negotiated && !(p.priceNote ?? "").trim() && "why the price differs from the price list",
    !p.goals.trim() && "care goals",
    !p.shiftPattern && "shift pattern",
    p.services.length === 0 && "what's included",
    !p.startOn && "proposed start date",
    p.lineItems.length === 0 && "at least one quote line",
  ].filter((x): x is string => !!x);
}

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** "1,250.50" / "1250" → paise; null if not a valid amount. */
export function toPaise(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return clean === "" ? 0 : null;
  return Math.round(Number(clean) * 100);
}

export type PriceItem = {
  id: string; name: string; unit: string; pricePaise: number; serviceLine: string | null;
  showOnWebsite: boolean; active: boolean; sort: number; note: string; updatedAt: string;
  history: { oldPaise: number | null; newPaise: number; by: string | null; at: string }[];
};

// ---- Package ended early (policy B4, accepted 2026-12-04) ----
/** Days in a fixed-length package; null for plans that aren't packages (per shift, monthly, one-time). */
export const PACKAGE_DAYS: Partial<Record<PackageKey, number>> = { "7_day": 7, "15_day": 15, "30_day": 30 };
export const EARLY_END_NOTICE_DAYS = 2;

/** Standard (list) daily rate implied by a quote: list price × qty for every line, over the package length. */
export function standardDailyPaise(lines: LineItem[], packageDays: number): number {
  const listTotal = lines.reduce((sum, l) => sum + l.qty * (l.listPricePaise ?? l.unitPricePaise), 0);
  return packageDays > 0 ? Math.round(listTotal / packageDays) : 0;
}

/** Calendar days of care from the start date to the last day of care, both included. */
export function daysUsed(startOn: string, lastDay: string): number {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.max(0, Math.round((d(lastDay) - d(startOn)) / 86_400_000) + 1);
}

export type SettlementInput = {
  packageDays: number; daysUsed: number; paidPaise: number; standardDailyPaise: number;
  noticeWaived: boolean; otherDeductionsPaise: number;
};
/** Days used re-charged at the standard daily rate (the package discount is lost), plus 2 days' notice
 *  unless waived. The care charge never exceeds what was paid — the family can lose the balance but
 *  never owes more for the care itself. Unpaid dues / damage (other deductions) can create a balance due. */
export function earlyEndSettlement(i: SettlementInput) {
  const used = Math.min(Math.max(0, i.daysUsed), i.packageDays);
  const usedCharge = used * i.standardDailyPaise;
  const noticeDays = i.noticeWaived ? 0 : Math.min(EARLY_END_NOTICE_DAYS, i.packageDays - used);
  const noticeCharge = noticeDays * i.standardDailyPaise;
  const careCharge = Math.min(usedCharge + noticeCharge, i.paidPaise);
  const other = Math.max(0, i.otherDeductionsPaise);
  const left = i.paidPaise - careCharge;
  const atPackageRate = Math.round((i.paidPaise / Math.max(1, i.packageDays)) * used);
  return {
    daysUsed: used, usedCharge, noticeDays, noticeCharge, careCharge, capped: usedCharge + noticeCharge > i.paidPaise,
    otherDeductions: other, refund: Math.max(0, left - other), balanceDue: Math.max(0, other - left),
    discountLost: Math.max(0, usedCharge - atPackageRate),
  };
}

export type PlanSettlement = {
  id: string; carePlanId: string; patientId: string; endedOn: string; packageDays: number; daysUsed: number;
  paidPaise: number; standardDailyPaise: number; noticeDays: number; usedChargePaise: number; noticeChargePaise: number;
  careChargePaise: number; otherDeductionsPaise: number; deductionNote: string; refundPaise: number; balanceDuePaise: number;
  waiverNote: string; createdBy: string | null; createdAt: string;
  voidedAt: string | null; voidedBy: string | null; voidReason: string; replacesId: string | null;
};
