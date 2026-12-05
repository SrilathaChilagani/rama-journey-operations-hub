import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell, btnCls, head } from "@/components/rc/AppShell";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { getSettlementForPrint } from "@/lib/api/care-plans";
import { PACKAGES, rupees } from "@/lib/care-plan";
import { settlementStatus } from "@/lib/payments";
import { todayIST } from "@/lib/leads";
import { SITE_CONFIG } from "@/lib/site-config";

export const Route = createFileRoute("/settlement/$id")({
  head: head("Settlement statement", "Itemised settlement when a Rama Cares package ends early."),
  component: () => (
    <AppShell title="Settlement statement" subtitle="Print or save as PDF to share with the family." loadConsoleData={false}>
      <Statement />
    </AppShell>
  ),
});

type Data = Awaited<ReturnType<typeof getSettlementForPrint>>;
const day = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—");

function Statement() {
  const { id } = Route.useParams();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getSettlementForPrint({ data: { id } }).then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load this statement.")); }, [id]);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { settlement: s, plan, patient, planPayments, replacedBy } = data;
  const st = settlementStatus(s, planPayments, todayIST());
  const c = SITE_CONFIG;
  const row = (label: string, amount: string, strong = false) => (
    <tr className={strong ? "text-base font-semibold" : "border-b border-neutral-100"}><td className="py-1.5">{label}</td><td className="py-1.5 text-right">{amount}</td></tr>
  );
  return (
    <>
      <div className="mb-4 print:hidden"><button className={btnCls} onClick={() => window.print()}>Print / Save as PDF</button></div>
      {s.voidedAt && (
        <div role="note" className="mx-auto mb-4 max-w-3xl rounded-lg border-2 border-red-500 bg-red-50 p-4 text-sm text-red-900">
          <strong>VOID</strong> — this statement was voided on {day(s.voidedAt)}{s.voidedBy && ` by ${s.voidedBy}`}: {s.voidReason}.{" "}
          {replacedBy ? <a className="underline" href={`/settlement/${replacedBy}`}>See the corrected statement</a> : "A corrected statement has not been issued yet."}
        </div>
      )}
      <article className="mx-auto max-w-3xl rounded-lg border border-border bg-white p-8 text-[13px] leading-6 text-neutral-900 print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <RamaLogo />
          <div className="text-right text-xs text-neutral-600">
            <p className="font-medium text-neutral-900">Rama Cares</p>
            {c.legalName && <p>A service of {c.legalName}</p>}
            {c.contactPhone && <p>{c.contactPhone}</p>}
            {c.contactEmail && <p>{c.contactEmail}</p>}
          </div>
        </header>
        <h2 className="mt-5 text-xl font-semibold">Settlement statement — package ended early</h2>
        <p className="text-xs text-neutral-600">Prepared {day(s.createdAt)}{s.createdBy && ` by ${s.createdBy}`}</p>
        <section className="mt-5 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {patient && <p><span className="text-neutral-500">Patient:</span> {patient.name}</p>}
          {patient && <p><span className="text-neutral-500">Family contact:</span> {patient.guardian} {patient.guardianPhone}</p>}
          {plan && <p><span className="text-neutral-500">Package:</span> {PACKAGES[plan.package]} (care plan v{plan.version})</p>}
          {plan?.startOn && <p><span className="text-neutral-500">Care:</span> {day(plan.startOn)} – {day(s.endedOn)}</p>}
        </section>
        <table className="mt-6 w-full border-collapse text-left">
          <tbody>
            {row("Amount paid for the package", rupees(s.paidPaise))}
            {row(`Care used: ${s.daysUsed} of ${s.packageDays} days × ${rupees(s.standardDailyPaise)} standard daily rate`, rupees(s.usedChargePaise))}
            {row(`Notice: ${s.noticeDays} day${s.noticeDays === 1 ? "" : "s"}${s.waiverNote ? " (waived)" : ""}`, rupees(s.noticeChargePaise))}
            {row(`Care charge${s.careChargePaise < s.usedChargePaise + s.noticeChargePaise ? " (capped at the amount paid)" : ""}`, `− ${rupees(s.careChargePaise)}`)}
            {s.otherDeductionsPaise > 0 && row(`Other deductions: ${s.deductionNote}`, `− ${rupees(s.otherDeductionsPaise)}`)}
            {s.balanceDuePaise > 0 ? row("Balance payable to Rama Cares", rupees(s.balanceDuePaise), true) : row("Refund to you", rupees(s.refundPaise), true)}
            {!s.voidedAt && st.refunded > 0 && row("Refund already paid", `− ${rupees(st.refunded)}`)}
            {!s.voidedAt && st.refunded > 0 && row("Refund still owed", rupees(st.refundOwed), true)}
          </tbody>
        </table>
        <section className="mt-6 space-y-2 text-xs text-neutral-600">
          <p>When a package ends before its last day, the package discount no longer applies: the days used are charged at the standard daily rate, with {s.noticeDays > 0 ? `${s.noticeDays} days' notice` : "no notice charge"}. The care charge is never more than the amount you paid.</p>
          {s.refundPaise > 0 && <p>Your refund is paid within 7 working days (by {day(st.refundDueBy)}), to the original payment method or the payer's own bank account.</p>}
          {s.replacesId && <p>This statement replaces an earlier one that was corrected. Refunds already paid are counted above.</p>}
          {s.balanceDuePaise > 0 && <p>Please pay the balance within 7 days.</p>}
          <p>Questions about this statement: {c.contactPhone}{c.contactEmail && ` · ${c.contactEmail}`}.</p>
        </section>
      </article>
    </>
  );
}
