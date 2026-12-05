import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell, btnCls, head } from "@/components/rc/AppShell";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { getReceipt } from "@/lib/api/payments";
import { rupees } from "@/lib/care-plan";
import { PAYMENT_METHODS } from "@/lib/payments";
import { SITE_CONFIG } from "@/lib/site-config";

export const Route = createFileRoute("/receipt/$id")({
  head: head("Payment receipt", "Receipt for a payment received by Rama Cares."),
  component: () => (
    <AppShell title="Payment receipt" subtitle="Print or save as PDF to send to the family." loadConsoleData={false}>
      <Receipt />
    </AppShell>
  ),
});

type Data = Awaited<ReturnType<typeof getReceipt>>;
const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

function Receipt() {
  const { id } = Route.useParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getReceipt({ data: { id } }).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this receipt.")); }, [id]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { payment: p, reversed, patientName } = data;
  const c = SITE_CONFIG;
  return (
    <>
      <div className="mb-4 print:hidden"><button className={btnCls} disabled={reversed} onClick={() => window.print()}>Print / Save as PDF</button></div>
      {reversed && <p className="mx-auto mb-4 max-w-2xl rounded-lg border-2 border-red-500 bg-red-50 p-3 text-sm text-red-900"><strong>VOID</strong> — this payment entry was reversed and is no longer valid.</p>}
      <article className="mx-auto max-w-2xl rounded-lg border border-border bg-white p-8 text-[13px] leading-6 text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <RamaLogo />
          <div className="text-right text-xs text-neutral-600">
            <p className="font-medium text-neutral-900">Rama Cares</p>
            {c.legalName && <p>A service of {c.legalName}</p>}
            {c.contactPhone && <p>{c.contactPhone}</p>}
            {c.contactEmail && <p>{c.contactEmail}</p>}
          </div>
        </header>
        <h2 className="mt-5 text-xl font-semibold">Payment receipt</h2>
        <p className="text-xs text-neutral-600">Receipt no. {p.id.slice(0, 8).toUpperCase()}</p>
        <dl className="mt-5 grid grid-cols-[160px_1fr] gap-y-1.5">
          <dt className="text-neutral-500">Received from</dt><dd>{p.payer || "—"}</dd>
          <dt className="text-neutral-500">For the care of</dt><dd>{patientName}</dd>
          <dt className="text-neutral-500">Amount</dt><dd className="text-base font-semibold">{rupees(p.amountPaise)}</dd>
          <dt className="text-neutral-500">Date</dt><dd>{day(p.paidOn)}</dd>
          <dt className="text-neutral-500">Method</dt><dd>{PAYMENT_METHODS[p.method]}</dd>
          <dt className="text-neutral-500">Transaction ref.</dt><dd>{p.reference}</dd>
          {p.invoiceRef && <><dt className="text-neutral-500">Invoice no.</dt><dd>{p.invoiceRef}</dd></>}
          {p.recordedBy && <><dt className="text-neutral-500">Recorded by</dt><dd>{p.recordedBy}</dd></>}
        </dl>
        <p className="mt-6 text-xs text-neutral-500">This receipt confirms the payment above. A GST invoice, where applicable, is issued separately. Questions: {c.contactPhone}{c.contactEmail && ` · ${c.contactEmail}`}.</p>
      </article>
    </>
  );
}
