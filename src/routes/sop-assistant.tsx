import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { ArrowRight, ClipboardCheck, Loader2, ShieldCheck, Sparkles, RotateCcw } from "lucide-react";
import { AppShell, Badge, head, inputCls } from "@/components/rc/AppShell";
import { Button } from "@/components/ui/button";
import { JOURNEY, SEVERITY, TIERS, type Tier } from "@/lib/care-rules";
import { CONCERNS, REQUEST_SERVICES, SUPPORT_NEEDS, sopReference, sopRequestSchema, type SopRecommendation, type SopRequest } from "@/lib/sop-assistant";
import { recommendSop } from "@/lib/api/sop-assistant";

export const Route = createFileRoute("/sop-assistant")({
  head: head("SOP assistant", "Private Rama Cares staff AI recommendations for non-identifying service requests, relevant SOP steps and the next action."),
  component: () => <AppShell title="SOP assistant" loadConsoleData={false}><SopAssistant /></AppShell>,
});

const INITIAL: SopRequest = { service: "After hospital stay", needs: [], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };

export function SopAssistant() {
  const [draft, setDraft] = useState<SopRequest>(INITIAL);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SopRecommendation | null>(null);
  const call = useServerFn(recommendSop);
  const change = (patch: Partial<SopRequest>) => { setDraft((current) => ({ ...current, ...patch })); setResult(null); setError(null); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = sopRequestSchema.safeParse(draft);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the service request."); return; }
    if (!confirmed) { setError("Confirm the request contains no identifying details."); return; }
    setBusy(true); setResult(null); setError(null);
    try {
      const response = await call({ data: parsed.data });
      if (response.ok) setResult(response.recommendation);
      else setError(response.error);
    } catch {
      setError("The request could not be completed. Check your staff sign-in and connection. Your selections have been kept.");
    } finally { setBusy(false); }
  };
  const urgent = draft.concern === "Red incident" ? "Red" : draft.concern === "Amber incident" ? "Amber" : null;
  return <>
    <div className="flex items-start gap-3 border-y border-border py-4 text-sm">
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
      <p className="max-w-3xl text-muted-foreground">Non-identifying care needs only. No names, phone numbers, addresses, patient IDs or notes are sent. Selections and answers are not saved to patient records. Requests are processed by AI Gateway and its model provider.</p>
    </div>
    {urgent && <div role="alert" className="mt-5 border-l-4 border-destructive bg-destructive/10 p-4"><p className="font-semibold text-destructive">{urgent} incident — do not wait for AI</p><p className="mt-2 text-sm">{SEVERITY[urgent].action} {SEVERITY[urgent].response}</p></div>}
    <div className="grid min-w-0 gap-8 pt-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form onSubmit={submit} className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ClipboardCheck className="size-5 text-primary" />Service request</h2>
        <fieldset disabled={busy} className="mt-5 grid min-w-0 gap-5 disabled:opacity-70">
          <label className="min-w-0 text-sm font-medium">Service<select className={`mt-2 min-h-11 ${inputCls}`} value={draft.service} onChange={(e) => { const value = REQUEST_SERVICES.find((s) => s === e.target.value); if (value) change({ service: value }); }}>{REQUEST_SERVICES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <fieldset><legend className="text-sm font-medium">Care needs</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{SUPPORT_NEEDS.map((need) => <label key={need} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-input px-3 py-2 text-sm"><input type="checkbox" className="size-4 shrink-0 accent-primary" checked={draft.needs.includes(need)} onChange={(e) => change({ needs: e.target.checked ? [...draft.needs, need] : draft.needs.filter((n) => n !== need) })} /><span>{need}</span></label>)}</div></fieldset>
          <label className="min-w-0 text-sm font-medium">Current SOP step<select className={`mt-2 min-h-11 ${inputCls}`} value={draft.journeyStep} onChange={(e) => { const step = Number(e.target.value); change({ journeyStep: step, tier: step < 3 ? null : draft.tier }); }}>{JOURNEY.map((step) => <option key={step.step} value={step.step}>{step.step}. {step.name}</option>)}</select></label>
          <label className="min-w-0 text-sm font-medium">Nurse-set tier<select disabled={busy || draft.journeyStep < 3} className={`mt-2 min-h-11 disabled:opacity-60 ${inputCls}`} value={draft.tier ?? ""} onChange={(e) => { const tier = Object.keys(TIERS).find((t) => t === e.target.value) as Tier | undefined; change({ tier: tier ?? null }); }}><option value="">Not assessed / not known</option>{Object.entries(TIERS).map(([key, tier]) => <option key={key} value={key}>{key} — {tier.name}</option>)}</select></label>
          <label className="min-w-0 text-sm font-medium">Request category<select className={`mt-2 min-h-11 ${inputCls}`} value={draft.concern} onChange={(e) => { const concern = CONCERNS.find((c) => c === e.target.value); if (concern) change({ concern }); }}>{CONCERNS.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>I confirm this request contains only non-identifying care needs.</span></label>
        </fieldset>
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-3"><Button type="submit" disabled={busy} className="min-h-11">{busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Sparkles />}{busy ? "Reviewing SOP…" : "Recommend SOP steps"}</Button><Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => { setDraft(INITIAL); setConfirmed(false); setError(null); setResult(null); }}><RotateCcw />Clear</Button></div>
      </form>
      <section aria-label="SOP recommendation" aria-live="polite" aria-busy={busy} className="min-w-0 border-t border-border pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">Recommended approach</h2><Badge tone="primary">AI · staff review required</Badge></div>
        {busy ? <p role="status" className="mt-8 text-sm text-muted-foreground">Checking the request against the Rama Cares SOP…</p> : result ? <>
          <p className="mt-5 text-sm leading-6">{result.summary}</p>
          <div className="mt-6 border-l-4 border-primary bg-primary/5 p-4"><p className="flex items-center gap-2 text-xs font-semibold uppercase text-primary"><ArrowRight className="size-4" />Next action · SOP-checked</p><h3 className="mt-2 font-semibold">{result.action.title}</h3><p className="mt-2 text-sm leading-6">{result.action.detail}</p><p className="mt-3 text-xs text-muted-foreground">Owner: {result.action.owner}</p></div>
          <h3 className="mt-6 text-sm font-semibold">Relevant SOP steps</h3><ol className="mt-2 divide-y divide-border">{result.steps.map((number) => { const step = JOURNEY.find((s) => s.step === number); return step ? <li key={number} className="flex items-start gap-3 py-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{number}</span><div><p className="text-sm font-medium">{step.name}</p><p className="mt-1 text-xs text-muted-foreground">{step.owner}</p></div></li> : null; })}</ol>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{result.rationale}</p>
          {draft.tier && <p className="mt-4 text-sm"><strong>{draft.tier} supervision:</strong> {TIERS[draft.tier].supervision}. First visit within {sopReference().firstNurseVisitHours} hours of care start.</p>}
          <div className="mt-6 border-t border-border pt-4"><h3 className="text-xs font-semibold uppercase text-muted-foreground">SOP safeguards</h3>{result.guardrails.map((rule) => <p key={rule} className="mt-2 text-xs leading-5 text-muted-foreground">{rule}</p>)}</div>
        </> : <div className="mt-8"><Sparkles className="size-8 text-muted-foreground" /><p className="mt-4 text-sm text-muted-foreground">No recommendation yet.</p></div>}
        <p className="mt-6 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">AI suggestions are not clinical advice or an approved care plan. Verify with the Care Manager. No appointments, assignments or record changes are made.</p>
      </section>
    </div>
  </>;
}