import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell, btnCls, head } from "@/components/rc/AppShell";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { getInvoiceForPrint } from "@/lib/api/invoices";
import { rupees } from "@/lib/care-plan";
import { invoiceStatus } from "@/lib/invoices";
import { todayIST } from "@/lib/leads";
import { SITE_CONFIG } from "@/lib/site-config";

export const Route = createFileRoute("/invoice/$id")({
  head: head("Invoice", "Rama Cares invoice."),
  component: () => (
    <AppShell title="Invoice" subtitle="Print or save as PDF to send to the family." loadConsoleData={false}>
      <InvoiceDoc />
    </AppShell>
  ),
});

type Data = Awaited<ReturnType<typeof getInvoiceForPrint>>;
const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

function InvoiceDoc() {
  const { id } = Route.useParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getInvoiceForPrint({ data: { id } }).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this invoice.")); }, [id]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { invoice: i, payments, patientName, address } = data;
  const c = SITE_CONFIG;
  const st = invoiceStatus(i, payments, todayIST());
  const tax = !!c.gstin && i.gstPercent > 0;
  const half = Math.round(i.gstPaise / 2);
  return (
    <>
      <div className="mb-4 print:hidden"><button className={btnCls} onClick={() => window.print()}>Print / Save as PDF</button></div>
      {i.status === "cancelled" && <p className="mx-auto mb-4 max-w-3xl rounded-lg border-2 border-red-500 bg-red-50 p-3 text-sm text-red-900"><strong>CANCELLED</strong> on {day(i.cancelledAt!)}{i.cancelledBy && ` by ${i.cancelledBy}`}: {i.cancelReason}. This invoice is not payable.</p>}
      <article className="mx-auto max-w-3xl rounded-lg border border-border bg-white p-8 text-[13px] leading-6 text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <RamaLogo />
          <div className="text-right text-xs text-neutral-600">
            <p className="font-medium text-neutral-900">{c.legalName || "Rama Cares"}</p>
            {c.legalName && <p>operating Rama Cares</p>}
            {c.invoiceAddress && <p className="max-w-xs whitespace-pre-wrap">{c.invoiceAddress}</p>}
            {c.gstin && <p>GSTIN {c.gstin}</p>}
            {c.contactPhone && <p>{c.contactPhone}</p>}
            {c.contactEmail && <p>{c.contactEmail}</p>}
          </div>
        </header>
        <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{tax ? "Tax invoice" : "Invoice"}</h2>
            <p className="text-xs text-neutral-600">No. <strong className="text-neutral-900">{i.number}</strong> · dated {day(i.issuedOn)}</p>
          </div>
          <div className="text-right text-xs">
            <p><span className="text-neutral-500">Due on</span> <strong className="text-sm">{day(i.dueOn)}</strong></p>
            {i.status === "issued" && <p className={st.balance > 0 ? "text-neutral-900" : "text-green-700"}>{st.balance > 0 ? `Balance due ${rupees(st.balance)}` : "Paid in full"}</p>}
          </div>
        </div>
        <section className="mt-5 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <p><span className="text-neutral-500">Bill to:</span> {i.billTo}</p>
          <p><span className="text-neutral-500">For the care of:</span> {patientName}</p>
          {address && <p className="sm:col-span-2"><span className="text-neutral-500">Service address:</span> {address}</p>}
          <p><span className="text-neutral-500">Period:</span> {day(i.periodStart)} – {day(i.periodEnd)}</p>
          {tax && c.sacCode && <p><span className="text-neutral-500">SAC:</span> {c.sacCode}</p>}
        </section>
        <table className="mt-6 w-full border-collapse text-left">
          <thead><tr className="border-b border-neutral-300 text-xs text-neutral-500"><th className="py-1.5 font-medium">Description</th><th className="py-1.5 text-right font-medium">Qty</th><th className="py-1.5 text-right font-medium">Rate</th><th className="py-1.5 text-right font-medium">Amount</th></tr></thead>
          <tbody>{i.lineItems.map((l, k) => <tr key={k} className="border-b border-neutral-100"><td className="py-1.5">{l.label}</td><td className="py-1.5 text-right">{l.qty}{l.unit && ` ${l.unit}`}</td><td className="py-1.5 text-right">{rupees(l.unitPricePaise)}</td><td className="py-1.5 text-right">{rupees(l.qty * l.unitPricePaise)}</td></tr>)}</tbody>
          <tfoot className="text-right">
            <tr><td colSpan={3} className="pt-2 text-neutral-500">Subtotal</td><td className="pt-2">{rupees(i.subtotalPaise)}</td></tr>
            {i.discountPaise > 0 && <tr><td colSpan={3} className="text-neutral-500">Discount</td><td>− {rupees(i.discountPaise)}</td></tr>}
            {i.gstPercent > 0 && (tax
              ? <><tr><td colSpan={3} className="text-neutral-500">CGST {i.gstPercent / 2}%</td><td>{rupees(half)}</td></tr><tr><td colSpan={3} className="text-neutral-500">SGST {i.gstPercent / 2}%</td><td>{rupees(i.gstPaise - half)}</td></tr></>
              : <tr><td colSpan={3} className="text-neutral-500">GST {i.gstPercent}%</td><td>{rupees(i.gstPaise)}</td></tr>)}
            <tr className="text-base font-semibold"><td colSpan={3} className="pt-1">Total</td><td className="pt-1">{rupees(i.totalPaise)}</td></tr>
            {st.paid > 0 && <tr><td colSpan={3} className="text-neutral-500">Paid</td><td>− {rupees(st.paid)}</td></tr>}
            {st.paid > 0 && <tr className="font-semibold"><td colSpan={3}>Balance due</td><td>{rupees(st.balance)}</td></tr>}
          </tfoot>
        </table>
        {i.notes && <p className="mt-3 whitespace-pre-wrap text-neutral-700">{i.notes}</p>}
        {(c.upiId || c.bankDetails) && (
          <section className="mt-6 rounded-md bg-neutral-50 p-3 text-xs">
            <p className="font-semibold">How to pay</p>
            {c.upiId && <p>UPI: {c.upiId}</p>}
            {c.bankDetails && <p className="whitespace-pre-wrap">Bank transfer: {c.bankDetails}</p>}
            <p className="mt-1 text-neutral-600">Please quote {i.number} and send the transaction reference on WhatsApp or email.</p>
          </section>
        )}
        <p className="mt-6 text-xs text-neutral-500">Payment is due by {day(i.dueOn)}. If it isn't received 7 days after the due date, care may be paused after 48 hours' written notice (our payment policy). Questions: {c.contactPhone}{c.contactEmail && ` · ${c.contactEmail}`}.</p>
      </article>
    </>
  );
}
