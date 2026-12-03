import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell, btnCls, head } from "@/components/rc/AppShell";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { getCarePlanForPrint } from "@/lib/api/care-plans";
import { ACCEPT_METHODS, PACKAGES, quoteTotals, rupees, serviceLabel, type CarePlan } from "@/lib/care-plan";
import { TIERS, type Tier } from "@/lib/care-rules";
import { SITE_CONFIG } from "@/lib/site-config";

export const Route = createFileRoute("/plan/$id")({
  head: head("Care plan & quote", "Printable Rama Cares care plan and written quote."),
  component: () => (
    <AppShell title="Care plan & quote" subtitle="Print or save as PDF to share with the family." loadConsoleData={false}>
      <PrintablePlan />
    </AppShell>
  ),
});

type Data = Awaited<ReturnType<typeof getCarePlanForPrint>>;
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—");

function PrintablePlan() {
  const { id } = Route.useParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getCarePlanForPrint({ data: { id } }).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this plan.")); }, [id]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { plan, patient } = data;
  const t = quoteTotals(plan.lineItems, plan.discountPaise, plan.gstPercent);
  const c = SITE_CONFIG;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <button className={btnCls} onClick={() => window.print()}>Print / Save as PDF</button>
        {plan.status === "draft" && <p className="text-sm text-amber-700">Draft — not yet sent to the family.</p>}
        {plan.status === "superseded" && <p className="text-sm text-muted-foreground">An older version — a newer plan has replaced it.</p>}
      </div>
      <article className="mx-auto max-w-3xl rounded-lg border border-border bg-white p-8 text-[13px] leading-6 text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <RamaLogo />
          <div className="text-right text-xs text-neutral-600">
            <p className="font-medium text-neutral-900">Rama Cares</p>
            {c.legalName && <p>A service of {c.legalName}</p>}
            <p>Nurse-led home care · Hyderabad</p>
            {c.contactPhone && <p>{c.contactPhone}</p>}
            {c.contactEmail && <p>{c.contactEmail}</p>}
            <p>ramacares.in</p>
          </div>
        </header>
        <h2 className="mt-5 text-xl font-semibold">Care plan & written quote</h2>
        <p className="text-xs text-neutral-600">Version {plan.version} · prepared {day(plan.updatedAt)}{plan.createdBy && ` by ${plan.createdBy}`}{plan.validUntil && ` · quote valid until ${day(plan.validUntil)}`}</p>

        {patient && (
          <section className="mt-5 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <p><span className="text-neutral-500">Patient:</span> {patient.name}{patient.age ? `, ${patient.age}` : ""}</p>
            <p><span className="text-neutral-500">Family contact:</span> {patient.guardian} {patient.guardianPhone}</p>
            <p><span className="text-neutral-500">Service:</span> {patient.serviceLine}</p>
            {patient.tier && <p><span className="text-neutral-500">Level of care:</span> {patient.tier} {TIERS[patient.tier as Tier]?.name} — {TIERS[patient.tier as Tier]?.supervision}</p>}
            {patient.address && <p className="sm:col-span-2"><span className="text-neutral-500">Address:</span> {patient.address}</p>}
          </section>
        )}

        <Section title="Care goals"><p className="whitespace-pre-wrap">{plan.goals || "—"}</p></Section>
        <Section title="Care arrangement">
          <p>{[plan.shiftPattern, PACKAGES[plan.package]].filter(Boolean).join(" · ")}{plan.startOn && ` · proposed start ${day(plan.startOn)}`}</p>
          {plan.services.length > 0 && <ul className="mt-2 grid list-disc gap-x-6 pl-5 sm:grid-cols-2">{plan.services.map((s) => <li key={s}>{serviceLabel(s)}</li>)}</ul>}
        </Section>
        {plan.routine && <Section title="Daily routine"><p className="whitespace-pre-wrap">{plan.routine}</p></Section>}
        {plan.redFlags && <Section title="Red flags — when we call the nurse or 108"><p className="whitespace-pre-wrap">{plan.redFlags}</p></Section>}

        <Section title="Quote">
          <table className="w-full border-collapse text-left">
            <thead><tr className="border-b border-neutral-300 text-xs text-neutral-500"><th className="py-1.5 font-medium">Item</th><th className="py-1.5 text-right font-medium">Qty</th><th className="py-1.5 text-right font-medium">Price each</th><th className="py-1.5 text-right font-medium">Amount</th></tr></thead>
            <tbody>
              {plan.lineItems.map((l, i) => (
                <tr key={i} className="border-b border-neutral-100"><td className="py-1.5">{l.label}</td><td className="py-1.5 text-right">{l.qty}{l.unit && ` ${l.unit}`}</td><td className="py-1.5 text-right">{l.listPricePaise !== null && l.listPricePaise > l.unitPricePaise && <span className="mr-1 text-xs text-neutral-400 line-through">{rupees(l.listPricePaise)}</span>}{rupees(l.unitPricePaise)}</td><td className="py-1.5 text-right">{rupees(l.qty * l.unitPricePaise)}</td></tr>
              ))}
            </tbody>
            <tfoot className="text-right">
              <tr><td colSpan={3} className="pt-2 text-neutral-500">Subtotal</td><td className="pt-2">{rupees(t.subtotal)}</td></tr>
              {t.discount > 0 && <tr><td colSpan={3} className="text-neutral-500">Discount</td><td>− {rupees(t.discount)}</td></tr>}
              {plan.gstPercent > 0 && <tr><td colSpan={3} className="text-neutral-500">GST {plan.gstPercent}%</td><td>{rupees(t.gst)}</td></tr>}
              <tr className="text-base font-semibold"><td colSpan={3} className="pt-1">Total</td><td className="pt-1">{rupees(t.total)}</td></tr>
            </tfoot>
          </table>
          {plan.notes && <p className="mt-3 whitespace-pre-wrap text-neutral-700">{plan.notes}</p>}
        </Section>

        <Section title="Agreement">
          {plan.status === "accepted"
            ? <p>Accepted by <strong>{plan.acceptedBy}</strong>{plan.acceptedMethod && ` (${ACCEPT_METHODS[plan.acceptedMethod].toLowerCase()})`} on {day(plan.acceptedAt)}.</p>
            : <div className="grid gap-8 pt-6 sm:grid-cols-2"><p className="border-t border-neutral-400 pt-1 text-xs text-neutral-500">Family member — name, signature, date</p><p className="border-t border-neutral-400 pt-1 text-xs text-neutral-500">For Rama Cares — name, signature, date</p></div>}
          <p className="mt-4 text-xs text-neutral-500">Care is supervised by a registered nurse and reviewed as the patient's needs change; a change in the level of care may change the quote. Rama Cares is not an emergency service — in a medical emergency, call 108. How we use personal information: ramacares.in/privacy.</p>
        </Section>
      </article>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-5 break-inside-avoid"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{title}</h3>{children}</section>;
}
