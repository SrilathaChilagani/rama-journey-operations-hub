// Price list (server only): standard prices staff start quotes from. Admins edit; every price
// change is kept in price_list_history. Only items marked show_on_website reach the public site.
import type { PriceItem } from "@/lib/care-plan";
import { Refusal } from "@/lib/errors";
import { auditedQuery } from "./audit";
import { requireStaff, type Staff } from "./auth";
import { query } from "./db";

type Row = { id: string; name: string; unit: string; price_paise: string | number; service_line: string | null; show_on_website: boolean; active: boolean; sort: number; note: string; updated_at: Date | string };
const toItem = (r: Row, history: PriceItem["history"] = []): PriceItem => ({
  id: r.id, name: r.name, unit: r.unit, pricePaise: Number(r.price_paise), serviceLine: r.service_line, showOnWebsite: r.show_on_website,
  active: r.active, sort: r.sort, note: r.note, updatedAt: new Date(r.updated_at).toISOString(), history,
});

export async function listPrices(): Promise<PriceItem[]> {
  await requireStaff();
  const rows = await query<Row>(`select * from price_list order by active desc, sort, name`);
  const hist = await query<{ price_id: string; old_paise: string | null; new_paise: string; by: string | null; changed_at: Date | string }>(
    `select h.price_id, h.old_paise, h.new_paise, u.name as by, h.changed_at from price_list_history h
       left join staff_users u on u.id = h.changed_by order by h.changed_at desc limit 2000`);
  return rows.map((r) => toItem(r, hist.filter((h) => h.price_id === r.id).map((h) => ({
    oldPaise: h.old_paise === null ? null : Number(h.old_paise), newPaise: Number(h.new_paise), by: h.by, at: new Date(h.changed_at).toISOString(),
  }))));
}

/** Public: active items marked for the website. No staff session needed; no internal fields. */
export async function listPublicPrices(): Promise<{ name: string; unit: string; pricePaise: number; serviceLine: string | null; note: string }[]> {
  const rows = await query<Row>(`select * from price_list where active and show_on_website order by sort, name`);
  return rows.map((r) => ({ name: r.name, unit: r.unit, pricePaise: Number(r.price_paise), serviceLine: r.service_line, note: r.note }));
}

async function requireAdmin(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role !== "admin") throw new Refusal("Only admins can change the price list.");
  return staff;
}

export type PriceInput = { id?: string | undefined; name: string; unit: string; pricePaise: number; serviceLine: string | null; showOnWebsite: boolean; active: boolean; sort: number; note: string };

export async function savePrice(input: PriceInput): Promise<{ id: string }> {
  const staff = await requireAdmin();
  const vals = [input.name, input.unit, input.pricePaise, input.serviceLine, input.showOnWebsite, input.active, input.sort, input.note];
  if (!input.id) {
    const [row] = await auditedQuery<{ id: string }>(
      `insert into price_list (name, unit, price_paise, service_line, show_on_website, active, sort, note, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`, [...vals, staff.id],
      { actor: staff, action: "price_list.saved", targetType: "price_list" });
    await query(`insert into price_list_history (price_id, old_paise, new_paise, changed_by) values ($1, null, $2, $3)`, [row!.id, input.pricePaise, staff.id]);
    return { id: row!.id };
  }
  const [before] = await query<{ price_paise: string | number }>(`select price_paise from price_list where id = $1`, [input.id]);
  if (!before) throw new Refusal("That price no longer exists. Refresh the page.");
  await auditedQuery(
    `update price_list set name = $2, unit = $3, price_paise = $4, service_line = $5, show_on_website = $6, active = $7, sort = $8, note = $9, updated_at = now()
      where id = $1 returning id`, [input.id, ...vals],
    { actor: staff, action: "price_list.saved", targetType: "price_list", ...(Number(before.price_paise) !== input.pricePaise ? { details: { fields: ["price"] } } : {}) });
  if (Number(before.price_paise) !== input.pricePaise) {
    await query(`insert into price_list_history (price_id, old_paise, new_paise, changed_by) values ($1, $2, $3, $4)`, [input.id, before.price_paise, input.pricePaise, staff.id]);
  }
  return { id: input.id };
}
