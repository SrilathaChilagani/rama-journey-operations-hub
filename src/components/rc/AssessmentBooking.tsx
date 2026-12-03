import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, ArrowLeft, ArrowRight, Check, CheckCircle2, HeartHandshake, Loader2, MessageCircle, Package, Pencil, ShieldCheck, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enquirySchema, formatEnquiry, SERVICE_LINES, whatsappLink, type Enquiry } from "@/lib/enquiry";
import { submitEnquiry } from "@/lib/api/enquiries";
import { SITE_CONFIG } from "@/lib/site-config";

const STEPS = ["Care needs", "Your details", "Review"];
const ICONS = [Stethoscope, HeartHandshake, Activity, Package];
const INITIAL: Enquiry = { name: "", age: "", condition: "", guardian: "", guardianPhone: "", serviceLine: "Post-hospitalisation", website: "" };
const FIELD = "mt-2 min-h-12 w-full rounded-md border border-input bg-background px-3 py-3 text-base outline-hidden placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary";

export function AssessmentBooking() {
  const [form, setForm] = useState<Enquiry>(INITIAL);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "too-many">("idle");
  const [repeat, setRepeat] = useState(false);
  const [visible, setVisible] = useState(false);
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const wa = whatsappLink(SITE_CONFIG.whatsappNumber, formatEnquiry(form));

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const move = (next: number) => {
    setStep(next);
    setErrors({});
    setStatus("idle");
    window.requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  };
  const update = (key: keyof Enquiry, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  const validate = () => {
    const result = step === 0
      ? enquirySchema.pick({ name: true, age: true, condition: true, serviceLine: true }).safeParse(form)
      : enquirySchema.safeParse(form);
    if (result.success) return true;
    const nextErrors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0]);
      nextErrors[key] ??= issue.message;
    }
    setErrors(nextErrors);
    window.requestAnimationFrame(() => section.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
    return false;
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !validate()) return;
    if (step < 2) return move(step + 1);
    busy.current = true;
    setStatus("sending");
    try {
      const result = await submitEnquiry({ data: form });
      if (!result.ok) { setStatus("too-many"); return; }
      setRepeat(Boolean(result.repeat));
      setStatus("sent");
      window.requestAnimationFrame(() => section.current?.querySelector<HTMLElement>("[role='status']")?.focus());
    } catch {
      setStatus("error");
    } finally {
      busy.current = false;
    }
  };
  const error = (key: keyof Enquiry) => errors[key] && <span id={`booking-${key}-error`} className="mt-2 block text-xs text-destructive">{errors[key]}</span>;
  const accessibility = (key: keyof Enquiry) => ({ "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `booking-${key}-error` : undefined });

  return <>
    <section id="enquire" ref={section} className="home-container grid min-w-0 gap-9 py-12 md:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
      <div className="min-w-0">
        <p className="home-eyebrow">A reassuring first step</p>
        <h2 className="home-heading mt-3">Book a nurse<br />assessment.</h2>
        <p className="mt-5 max-w-sm text-sm leading-7 text-muted-foreground">Tell us who needs care. Our care advisor will call to arrange a nurse assessment at home or hospital in Hyderabad.</p>
        <p className="mt-3 max-w-sm text-xs leading-6 text-muted-foreground">This form is for planned care. <strong className="font-semibold text-foreground">In a medical emergency, call 108.</strong></p>
        <div className="mt-6 flex items-start gap-3 border-t border-border pt-5 text-sm"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" /><p className="max-w-sm leading-6 text-muted-foreground">Your nurse assesses first. Caregiver matching and a written quote follow your care plan.</p></div>
      </div>
      <div className="min-w-0 border-t border-border pt-6 lg:pt-0 lg:border-t-0">
        {status === "sent" ? <div role="status" tabIndex={-1} className="outline-none">
          <CheckCircle2 className="size-11 text-primary" strokeWidth={1.5} />
          <h3 className="mt-5 text-2xl font-semibold">Assessment requested.</h3>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{repeat ? "We already have your earlier request and will call you shortly — no need to send it again." : "We've received your request. Our care advisor will call you to arrange your assessment."}</p>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">Your visit time and caregiver are not confirmed yet.</p>
          {wa && <Button asChild variant="outline" className="mt-5 min-h-12 w-full sm:w-auto"><a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle /> Message us on WhatsApp</a></Button>}
          <Button asChild variant="ghost" className="mt-5 min-h-12 w-full sm:w-auto"><a href="#services"><ArrowLeft /> Back to services</a></Button>
        </div> : <>
          <ol aria-label="Booking progress" className="grid grid-cols-3 gap-2">
            {STEPS.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={`min-w-0 border-t-2 pt-3 ${index <= step ? "border-primary text-primary" : "border-border text-muted-foreground"}`}><span className="flex items-center gap-1.5 text-xs font-semibold"><span className="flex size-5 shrink-0 items-center justify-center">{index < step ? <Check className="size-4" /> : `0${index + 1}`}</span>{label}</span></li>)}
          </ol>
          <h3 ref={title} tabIndex={-1} className="mt-7 scroll-mt-6 text-xl font-semibold outline-none">{step === 0 ? "Who are we caring for?" : step === 1 ? "How can we reach you?" : "Your assessment request"}</h3>
          <form noValidate onSubmit={submit} className="mt-6" aria-busy={status === "sending"}>
            <fieldset disabled={status === "sending"} className="min-w-0 space-y-5">
              {step === 0 && <>
                <fieldset className="min-w-0"><legend className="mb-3 text-sm font-medium">Care service</legend><div className="grid gap-2">{SERVICE_LINES.map((service, index) => {
                  const Icon = ICONS[index] ?? HeartHandshake;
                  return <label key={service} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-4 py-3 ${form.serviceLine === service ? "border-primary bg-secondary" : "border-border bg-background"}`}><input type="radio" name="serviceLine" value={service} checked={form.serviceLine === service} onChange={() => update("serviceLine", service)} className="size-4 shrink-0 accent-primary" /><Icon className="size-5 shrink-0 text-primary" /><span className="min-w-0 text-sm font-medium">{service}</span></label>;
                })}</div></fieldset>
                <div className="grid grid-cols-[minmax(0,1fr)_116px] gap-3">
                  <label className="min-w-0 text-sm font-medium">Patient's name<input required maxLength={100} autoComplete="section-patient name" className={FIELD} placeholder="Full name" value={form.name} onChange={(e) => update("name", e.target.value)} {...accessibility("name")} />{error("name")}</label>
                  <label className="min-w-0 text-sm font-medium">Age <span className="whitespace-nowrap font-normal text-muted-foreground">(optional)</span><input maxLength={3} inputMode="numeric" className={FIELD} placeholder="Years" value={form.age} onChange={(e) => update("age", e.target.value)} {...accessibility("age")} />{error("age")}</label>
                </div>
                <label className="block text-sm font-medium">Care needs <span className="font-normal text-muted-foreground">(optional)</span><textarea maxLength={500} rows={3} className={`${FIELD} resize-y`} placeholder="What support do they need? You can include hospital or discharge details." value={form.condition} onChange={(e) => update("condition", e.target.value)} {...accessibility("condition")} />{error("condition")}</label>
              </>}
              {step === 1 && <>
                <label className="block text-sm font-medium">Your name<input required maxLength={100} autoComplete="section-guardian name" className={FIELD} placeholder="Full name" value={form.guardian} onChange={(e) => update("guardian", e.target.value)} {...accessibility("guardian")} />{error("guardian")}</label>
                <label className="block text-sm font-medium">Phone / WhatsApp<input required type="tel" autoComplete="tel" inputMode="tel" className={FIELD} placeholder="Include country code if outside India" value={form.guardianPhone} onChange={(e) => update("guardianPhone", e.target.value)} {...accessibility("guardianPhone")} />{error("guardianPhone")}</label>
                <p className="text-sm leading-6 text-muted-foreground">Our care advisor will contact you on this number to discuss your needs and arrange the visit.</p>
              </>}
              {step === 2 && <>
                {[{ heading: "Care needs", edit: 0, rows: [["Service", form.serviceLine], ["Patient", `${form.name}${form.age ? ` · ${form.age} years` : ""}`], ["Care needs", form.condition || "Not provided"]] }, { heading: "Your details", edit: 1, rows: [["Contact", form.guardian], ["Phone / WhatsApp", form.guardianPhone]] }].map((group) => <div key={group.heading} className="border-b border-border pb-5"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h4 className="min-w-0 text-sm font-semibold">{group.heading}</h4><Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" title={`Edit ${group.heading.toLowerCase()}`} aria-label={`Edit ${group.heading.toLowerCase()}`} onClick={() => move(group.edit)}><Pencil /></Button></div><dl className="mt-2 space-y-3">{group.rows.map(([label, value]) => <div key={label} className="grid min-w-0 gap-1 sm:grid-cols-[120px_minmax(0,1fr)]"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="min-w-0 whitespace-pre-wrap break-words text-sm">{value}</dd></div>)}</dl></div>)}
                <p className="text-sm leading-6 text-muted-foreground">This requests a callback, not a confirmed appointment. We’ll agree the visit time with you. Care is quoted in writing after assessment.</p>
              </>}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.website} onChange={(e) => update("website", e.target.value)} />
              {(status === "error" || status === "too-many") && <div role="alert" className="text-sm leading-6 text-destructive"><p>{status === "too-many" ? "We've received several requests from this connection. Please try again a little later." : "We couldn't send your request. Your details are still here — please try again."}</p>{wa && <Button asChild variant="outline" className="mt-3 min-h-12 w-full"><a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle /> Message us on WhatsApp</a></Button>}</div>}
              <div className={`grid gap-3 ${step > 0 ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-1"}`}>
                {step > 0 && <Button type="button" variant="outline" className="min-h-12 px-4" onClick={() => move(step - 1)}><ArrowLeft /> Back</Button>}
                <Button type="submit" className="min-h-12 w-full px-4">{status === "sending" ? <><Loader2 className="animate-spin motion-reduce:animate-none" /> Sending…</> : <>{step === 2 ? "Request assessment" : "Continue"}<ArrowRight /></>}</Button>
              </div>
            </fieldset>
            <p className="mt-4 text-xs leading-5 text-muted-foreground">We use your details only to arrange care for your family. See our <Link to="/privacy" className="underline hover:text-primary">privacy policy</Link>.</p>
          </form>
        </>}
      </div>
    </section>
    {!visible && status !== "sent" && <div className="booking-mobile-bar fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-6 pt-3 sm:hidden"><Button asChild className="min-h-12 w-full"><a href="#enquire">Book an assessment <ArrowRight /></a></Button></div>}
  </>;
}