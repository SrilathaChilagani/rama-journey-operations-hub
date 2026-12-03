import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls, useSignedInStaff } from "@/components/rc/AppShell";
import { getPriceList, savePriceItem } from "@/lib/api/price-list";
import { rupees, toPaise, type PriceItem } from "@/lib/care-plan";
import { SERVICE_LINES } from "@/lib/enquiry";
import { fmt, run } from "@/lib/store";

export const Route = createFileRoute("/prices")({
  head: head("Price list", "Rama Cares standard prices that quotes start from."),
  component: () => (
    <AppShell title="Price list" subtitle="Standard prices. Quotes start from these; if the family settles on a different price, the quote records the list price, the agreed price and why. Every change here is kept." loadConsoleData={false}>
      <Prices />
    </AppShell>
  ),
});

type Draft = { id?: string; name: string; unit: string; price: string; serviceLine: string; showOnWebsite: boolean; active: boolean; sort: string; note: string };
const blank: Draft = { name: "", unit: "", price: "", serviceLine: "", showOnWebsite: false, active: true, sort: "0", note: "" };
const toDraft = (p: PriceItem): Draft => ({ id: p.id, name: p.name, unit: p.unit, price: String(p.pricePaise / 100), serviceLine: p.serviceLine ?? "", showOnWebsite: p.showOnWebsite, active: p.active, sort: String(p.sort), note: p.note });

function Prices() {
  const staff = useSignedInStaff();
  const admin = staff?.role === "admin";
  const [items, setItems] = useState<PriceItem[] | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const load = useCallback(() => getPriceList().then(setItems, () => setItems([])), []);
  useEffect(() => { void load(); }, [load]);
  const groups = [...SERVICE_LINES, null].map((line) => ({ line, rows: (items ?? []).filter((x) => x.serviceLine === line) })).filter((g) => g.rows.length > 0);
  return (
    <>
      {admin && !editing && <button className={btnCls} onClick={() => setEditing(blank)}>Add a price</button>}
      {!admin && <p className="text-sm text-muted-foreground">Only admins can change prices.</p>}
      {editing && <Editor draft={editing} onDone={async (saved) => { setEditing(null); if (saved) await load(); }} />}
      {items === null ? <p className="mt-6 text-sm text-muted-foreground">Loading…</p> : items.length === 0 ? (
        <Card className="mt-6"><p className="text-sm text-muted-foreground">No prices yet. Add your standard prices — e.g. “Caregiver — 12-hour shift”, unit “shift”.</p></Card>
      ) : groups.map((g) => (
        <section key={g.line ?? "all"} className="mt-8">
          <h2 className="text-sm font-medium text-muted-foreground">{g.line ?? "Any service"}</h2>
          <div className="mt-2 space-y-2">{g.rows.map((p) => <Row key={p.id} p={p} admin={admin} onEdit={() => setEditing(toDraft(p))} />)}</div>
        </section>
      ))}
    </>
  );
}

function Row({ p, admin, onEdit }: { p: PriceItem; admin: boolean; onEdit: () => void }) {
  const [hist, setHist] = useState(false);
  return (
    <Card className={p.active ? "" : "opacity-60"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{p.name}</p>
          {p.note && <p className="text-xs text-muted-foreground">{p.note}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{rupees(p.pricePaise)}{p.unit && <span className="text-sm font-normal text-muted-foreground"> / {p.unit}</span>}</span>
          {p.showOnWebsite && <Badge tone="primary">On website</Badge>}
          {!p.active && <Badge>Retired</Badge>}
          {admin && <button className="text-xs text-primary underline" onClick={onEdit}>Edit</button>}
        </div>
      </div>
      {p.history.length > 0 && (
        <div className="mt-2">
          <button className="text-xs text-muted-foreground underline" onClick={() => setHist(!hist)} aria-expanded={hist}>{hist ? "Hide" : "Show"} price history ({p.history.length})</button>
          {hist && <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{p.history.map((h, i) => <li key={i}>{fmt(h.at)} · {h.oldPaise === null ? `added at ${rupees(h.newPaise)}` : `${rupees(h.oldPaise)} → ${rupees(h.newPaise)}`}{h.by && ` · ${h.by}`}</li>)}</ul>}
        </div>
      )}
    </Card>
  );
}

function Editor({ draft, onDone }: { draft: Draft; onDone: (saved: boolean) => void }) {
  const [f, setF] = useState(draft);
  const price = toPaise(f.price);
  const save = async () => {
    if (price === null) return;
    const ok = await run(() => savePriceItem({ data: {
      ...(f.id ? { id: f.id } : {}), name: f.name, unit: f.unit, pricePaise: price, serviceLine: (f.serviceLine || null) as (typeof SERVICE_LINES)[number] | null,
      showOnWebsite: f.showOnWebsite, active: f.active, sort: parseInt(f.sort, 10) || 0, note: f.note,
    } }));
    if (ok) onDone(true);
  };
  return (
    <Card className="mt-4">
      <div className="grid gap-3 md:grid-cols-4">
        <label className="text-xs text-muted-foreground md:col-span-2">Item *<input className={inputCls} value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Caregiver — 12-hour shift" /></label>
        <label className="text-xs text-muted-foreground">Price (₹) *<input inputMode="decimal" className={inputCls} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="e.g. 1500" /></label>
        <label className="text-xs text-muted-foreground">Per (unit)<input className={inputCls} value={f.unit} maxLength={30} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="shift, visit, month" /></label>
        <label className="text-xs text-muted-foreground">Service
          <select className={inputCls} value={f.serviceLine} onChange={(e) => setF({ ...f, serviceLine: e.target.value })}><option value="">Any service</option>{SERVICE_LINES.map((l) => <option key={l}>{l}</option>)}</select>
        </label>
        <label className="text-xs text-muted-foreground">Order<input inputMode="numeric" className={inputCls} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="text-xs text-muted-foreground md:col-span-2">Note (shown under the price on the website if listed)<input className={inputCls} value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Minimum 7 days" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={f.showOnWebsite} onChange={(e) => setF({ ...f, showOnWebsite: e.target.checked })} />Show on the website</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active (uncheck to retire)</label>
      </div>
      {price === null && <p className="mt-2 text-xs text-destructive">Enter the price as a number, e.g. 1500 or 1500.50.</p>}
      <div className="mt-3 flex gap-2">
        <button className={btnCls} disabled={!f.name.trim() || price === null || f.price === ""} onClick={save}>Save price</button>
        <button className="text-xs text-muted-foreground underline" onClick={() => onDone(false)}>Cancel</button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Changing a price doesn't change quotes already written — each quote keeps the price it was made with.</p>
    </Card>
  );
}
