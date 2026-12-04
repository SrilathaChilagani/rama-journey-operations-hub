import { ContactLine } from "@/components/rc/ContactLine";
import { SITE_CONFIG } from "@/lib/site-config";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowRight, CheckCircle2, Heart, HeartHandshake, MapPin, Menu, MessageCircle, ShieldCheck, Stethoscope, Activity, Package, X } from "lucide-react";
import { getWeeklyPhoto, HOME_PHOTOS } from "@/lib/home-photos";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { Button } from "@/components/ui/button";
import { TIERS, type Tier } from "@/lib/care-rules";
import { SERVICES } from "@/lib/services";
import { AssessmentBooking } from "@/components/rc/AssessmentBooking";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Rama Cares — Nurse-led home care in Hyderabad" },
    { name: "description", content: "Trained caregivers and nurses at home after hospital and for elderly parents in Hyderabad. Nurse-assessed, supervised, with a daily report to family anywhere in the world." },
    { property: "og:title", content: "Rama Cares — Nurse-led home care in Hyderabad" },
    { property: "og:description", content: "Care with the attention your own children would give — supervised by nurses, reported to you daily." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Home,
});

const PROMISES = [
  ["Assessment within 24 hours", "A registered nurse visits before anyone is sent."],
  ["A written care plan", "Goals, routine, red flags — signed by you."],
  ["Nurse visit within 48 hours", "Then on a fixed supervision cycle."],
  ["A daily report to you", "On WhatsApp, wherever in the world you are."],
  ["A named backup caregiver", "Introduced in week one, so care never stops."],
  ["Escalation by rule", "Written red-flag thresholds — no guesswork."],
];
const STEPS = ["Tell us about your parent", "A nurse assesses at home or hospital", "We agree a care plan together", "Meet your caregiver and backup", "Care begins — with daily updates"];
const SERVICE_ICONS = [Stethoscope, HeartHandshake, Activity, Package];
const NAV = [["Services", "#services"], ["Our promise", "#promise"], ["How it works", "#how"]];

function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [heroPhoto, setHeroPhoto] = useState<(typeof HOME_PHOTOS)[number]>(HOME_PHOTOS[0]);
  useEffect(() => {
    const refreshPhoto = () => setHeroPhoto(getWeeklyPhoto(new Date()));
    refreshPhoto();
    const timer = window.setInterval(refreshPhoto, 60_000);
    window.addEventListener("focus", refreshPhoto);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshPhoto);
    };
  }, []);
  return (
    <div className="patient-home pb-20 bg-background text-foreground sm:pb-0">
      <header className="relative z-20 border-b border-border bg-background">
        <div className="home-container grid h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:justify-between">
          <a href="#" aria-label="Rama Cares home" className="flex min-w-0 items-center gap-2.5">
            <RamaLogo />
          </a>
          <nav aria-label="Main navigation" className="hidden items-center gap-8 text-[13px] font-medium md:flex">
            {NAV.map(([label, href]) => <a key={label} href={href} className="transition-colors hover:text-primary">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild className="hidden h-10 rounded-full px-5 text-xs sm:inline-flex"><a href="#enquire">Book an assessment <ArrowRight /></a></Button>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</Button>
          </div>
        </div>
        {menuOpen && <nav aria-label="Mobile navigation" className="absolute inset-x-0 top-20 flex flex-col gap-1 border-b border-border bg-background px-6 py-4 shadow-sm">{NAV.map(([label, href]) => <Button key={label} asChild variant="ghost" className="justify-start"><a href={href} onClick={() => setMenuOpen(false)}>{label}</a></Button>)}<Button asChild className="mt-2"><a href="#enquire" onClick={() => setMenuOpen(false)}>Book an assessment <ArrowRight /></a></Button></nav>}
      </header>

      <main>
        <section className="home-hero relative overflow-hidden bg-home-surface">
          <img src={heroPhoto.src} alt={heroPhoto.alt} width={1672} height={941} fetchPriority="high" className="home-hero-image absolute inset-0 h-full w-full object-cover" />
          <div className="home-container relative z-10 flex h-full items-center">
            <div className="home-hero-copy max-w-[470px] py-12">
              <p className="mb-5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase text-primary"><span className="size-1.5 rounded-full bg-primary" /> Nurse-led home care in Hyderabad</p>
              <h1 className="text-[48px] font-medium leading-[1.08] xl:text-[60px]">Rama Cares.<br />Expert care.<br /><span className="text-primary">Right at home.</span></h1>
              <p className="mt-5 max-w-[340px] text-sm leading-6 text-muted-foreground">For the people who mean everything to you. Compassionate caregivers, supervised by nurses, with daily updates to your family.</p>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Button asChild className="h-12 rounded-full px-6"><a href="#enquire">Request an assessment <ArrowRight /></a></Button>
                <a href="#services" className="inline-flex items-center gap-2 text-xs font-semibold">Explore care <ArrowDown className="size-3.5" /></a>
              </div>
              <p className="mt-5 flex items-center gap-1.5 text-[11px] text-muted-foreground"><ShieldCheck className="size-3.5 text-primary" /> Nurse assessed. Family approved.</p>
            </div>
          </div>
        </section>

        <section aria-label="Our care standards" className="border-b border-border bg-background">
          <div className="home-container grid grid-cols-2 gap-x-5 gap-y-5 py-6 md:grid-cols-4">
            {[[ShieldCheck, "Nurse-supervised care", "Clinical oversight, always"], [Heart, "Care, not just placement", "A plan built around your family"], [MessageCircle, "Daily family updates", "Stay close, wherever you are"], [MapPin, "At home in Hyderabad", "Familiar surroundings. Better care."]].map(([Icon, title, detail]) => {
              const TrustIcon = Icon as typeof ShieldCheck;
              return <div key={String(title)} className="flex items-center gap-3"><TrustIcon className="size-5 shrink-0 text-primary" strokeWidth={1.5} /><div><p className="text-[11px] font-semibold">{String(title)}</p><p className="mt-1 text-[10px] text-muted-foreground">{String(detail)}</p></div></div>;
            })}
          </div>
        </section>

        <section id="services" className="home-container pb-16 pt-10 md:pb-20">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div><p className="home-eyebrow">Care for every chapter</p><h2 className="home-heading mt-3">A little support.<br className="sm:hidden" /> A world of difference.</h2></div>
            <p className="max-w-[300px] text-sm leading-6 text-muted-foreground">From recovering after hospital to everyday companionship. Find care that fits your family.</p>
          </div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map((s, i) => {
              const Icon = SERVICE_ICONS[i] ?? Heart;
              return <Link key={s.slug} to="/services/$slug" params={{ slug: s.slug }} className="home-service group flex min-h-[265px] flex-col rounded-lg border border-border bg-card p-6 transition-all duration-200 hover:-translate-y-1 hover:border-primary/40">
                <div className="flex items-center justify-between"><span className="flex size-11 items-center justify-center rounded-full bg-secondary text-primary"><Icon className="size-5" strokeWidth={1.5} /></span><span className="text-[10px] text-muted-foreground">0{i + 1}</span></div>
                <h3 className="mt-6 text-lg font-semibold">{s.name}</h3><p className="mb-6 mt-2 text-xs leading-5 text-muted-foreground">{s.short}</p>
                <span className="mt-auto flex items-center justify-between text-xs font-semibold text-primary">Explore service <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
              </Link>;
            })}
          </div>
        </section>

        <section id="promise" className="bg-home-ink text-home-on-ink">
          <div className="home-container grid gap-12 py-16 md:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <div><p className="home-eyebrow text-home-soft">The Rama Cares difference</p><h2 className="home-heading mt-4">Warm hearts.<br />Clinical minds.</h2><p className="mt-5 max-w-sm text-sm leading-7 text-home-soft">Not a placement agency. Every placement is led and supervised by a nurse — with the attention your own children would give.</p><Button asChild variant="outline" className="mt-7 h-11 rounded-full border-home-on-ink/30 bg-transparent text-home-on-ink hover:bg-home-on-ink/10 hover:text-home-on-ink"><a href="#enquire">Let's talk about your family <ArrowRight /></a></Button></div>
            <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2">{PROMISES.map(([title, detail]) => <div key={title} className="border-t border-home-on-ink/20 pt-5"><CheckCircle2 className="mb-3 size-5 text-home-soft" strokeWidth={1.5} /><h3 className="text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-6 text-home-soft">{detail}</p></div>)}</div>
          </div>
        </section>

        <section className="home-container py-16 md:py-20">
          <p className="home-eyebrow">Personal, never one-size-fits-all</p><h2 className="home-heading mt-3">The right care. Not more. Not less.</h2><p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">Your nurse sets the level of care after an assessment — never a sales call. So your parent gets someone trained for what they need.</p>
          <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{(Object.keys(TIERS) as Tier[]).map((t) => <div key={t} className="border-t-2 border-primary/30 pt-5"><span className="text-[10px] font-semibold text-primary">{t}</span><h3 className="mt-2 text-base font-semibold">{TIERS[t].name}</h3><p className="mt-3 text-xs leading-6 text-muted-foreground">{TIERS[t].staff}</p><p className="mt-1 text-xs leading-6 text-muted-foreground">{TIERS[t].supervision}</p></div>)}</div>
        </section>

        <section id="how" className="border-y border-border bg-secondary">
          <div className="home-container py-16 md:py-20"><p className="home-eyebrow">A reassuring start</p><h2 className="home-heading mt-3">From the first hello, we're with you.</h2><ol className="mt-10 grid gap-7 sm:grid-cols-2 md:grid-cols-5">{STEPS.map((s, i) => <li key={s} className="relative"><span className="flex size-9 items-center justify-center rounded-full border border-primary/25 text-xs font-semibold text-primary">0{i + 1}</span><p className="mt-4 max-w-[170px] text-sm font-medium leading-6">{s}</p></li>)}</ol></div>
        </section>
        <AssessmentBooking />
      </main>

      <footer className="border-t border-border"><div className="home-container flex flex-wrap items-center justify-between gap-6 py-8"><div><p className="text-xl font-semibold">rama<span className="font-normal text-primary">cares</span></p><p className="mt-2 text-xs text-muted-foreground">Nurse-led home care · Hyderabad</p></div><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><a href="#services" className="inline-block py-2 hover:text-primary">Our services</a><a href="#enquire" className="inline-block py-2 hover:text-primary">Get in touch</a><Link to="/family" className="inline-block py-2 hover:text-primary">Family portal</Link><Link to="/privacy" className="inline-block py-2 hover:text-primary">Privacy</Link>{SITE_CONFIG.termsStatus === "approved" && <Link to="/terms" className="inline-block py-2 hover:text-primary">Terms</Link>}</div><ContactLine className="w-full text-xs text-muted-foreground" /><p className="w-full text-xs text-muted-foreground">Rama Cares is not an emergency service. In a medical emergency, call 108.</p></div></footer>
    </div>
  );
}
