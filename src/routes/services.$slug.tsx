import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPublicPrices } from "@/lib/api/price-list";
import { rupees } from "@/lib/care-plan";
import { ContactLine } from "@/components/rc/ContactLine";
import { SITE_CONFIG } from "@/lib/site-config";
import { RamaLogo } from "@/components/rc/RamaLogo";
import { TIERS } from "@/lib/care-rules";
import { SERVICES, serviceBySlug, type Service } from "@/lib/services";

export const Route = createFileRoute("/services/$slug")({
  loader: ({ params }): Service => {
    const found = serviceBySlug(params.slug);
    if (!found) throw notFound();
    return found;
  },
  head: ({ params }) => {
    const s = serviceBySlug(params.slug);
    if (!s) return { meta: [{ title: "Service — Rama Cares" }] };
    return {
      meta: [
        { title: `${s.name} — Rama Cares` },
        { name: "description", content: s.short },
        { property: "og:title", content: `${s.name} — Rama Cares` },
        { property: "og:description", content: s.tagline },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: ServicePage,
});

const SERVICE_LINE_FOR: Record<Service["slug"], string> = {
  "after-hospital-stay": "Post-hospitalisation", "elderly-care": "Elderly care", rehabilitation: "Rehabilitation", "equipment-and-supplies": "Equipment & supplies",
};
const NAV = [["Services", "/#services"], ["Our promise", "/#promise"], ["How it works", "/#how"]] as const;

function ServicePage() {
  const s = Route.useLoaderData();
  const others = SERVICES.filter((x) => x.slug !== s.slug);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="patient-home bg-background text-foreground">
      <header className="relative z-20 border-b border-border bg-background">
        <div className="home-container grid h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:justify-between">
          <Link to="/" aria-label="Rama Cares home" className="flex min-w-0 items-center gap-2.5"><RamaLogo /></Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-8 text-[13px] font-medium md:flex">
            {NAV.map(([label, href]) => <a key={label} href={href} className="transition-colors hover:text-primary">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild className="hidden h-10 rounded-full px-5 text-xs sm:inline-flex"><a href="/#enquire">Book an assessment <ArrowRight /></a></Button>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</Button>
          </div>
        </div>
        {menuOpen && <nav aria-label="Mobile navigation" className="absolute inset-x-0 top-20 flex flex-col gap-1 border-b border-border bg-background px-6 py-4 shadow-sm">{NAV.map(([label, href]) => <Button key={label} asChild variant="ghost" className="justify-start"><a href={href} onClick={() => setMenuOpen(false)}>{label}</a></Button>)}<Button asChild className="mt-2"><a href="/#enquire" onClick={() => setMenuOpen(false)}>Book an assessment <ArrowRight /></a></Button></nav>}
      </header>

      <main>
        <section className="bg-home-surface">
          <div className="home-container py-14 md:py-20">
            <p className="home-eyebrow">{s.n} · Service</p>
            <h1 className="mt-4 max-w-3xl text-[40px] font-medium leading-[1.1] md:text-[52px]">{s.name}</h1>
            <p className="mt-5 max-w-2xl text-lg font-medium leading-8 text-primary">{s.tagline}</p>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">{s.intro}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild className="h-12 rounded-full px-7"><a href="/#enquire">Request a nurse assessment <ArrowRight /></a></Button>
              <Link to="/" className="text-sm font-semibold text-primary hover:underline">Back to home</Link>
            </div>
          </div>
        </section>

        <section className="home-container grid gap-12 py-16 md:py-20 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
          <div>
            <p className="home-eyebrow">The service</p>
            <h2 className="home-heading mt-3">What's included</h2>
            <ul className="mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {s.included.map((i) => <li key={i} className="flex gap-3 text-sm leading-6"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.5} />{i}</li>)}
            </ul>
            <p className="home-eyebrow mt-14">Who this is for</p>
            <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {s.forWhom.map((i) => <li key={i} className="border-t border-border pt-3 text-sm leading-6 text-muted-foreground">{i}</li>)}
            </ul>
          </div>
          <aside className="space-y-4">
            <div className="rounded-lg border border-border bg-secondary p-6">
              <p className="home-eyebrow">Who we send</p>
              <p className="mt-3 text-lg font-semibold leading-7">{s.staff}</p>
              {s.tiers.length > 0 && (
                <ul className="mt-4 space-y-3">
                  {s.tiers.map((t) => <li key={t} className="border-t border-border pt-3 text-sm"><span className="font-semibold text-primary">{t} · {TIERS[t].name}</span><span className="block text-xs text-muted-foreground">{TIERS[t].supervision}</span></li>)}
                </ul>
              )}
            </div>
            <div className="rounded-lg border border-border bg-card p-6">
              <p className="home-eyebrow">How it's priced</p>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{s.pricing}</p>
              <PublicPrices serviceLine={SERVICE_LINE_FOR[s.slug]} />
            </div>
            <div className="rounded-lg border border-border bg-card p-6">
              <p className="home-eyebrow">Not sure this is the one?</p>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">A nurse decides the level of care after seeing your parent — not from a phone call. Start with an assessment and we will tell you honestly what they need.</p>
              <Button asChild className="mt-5 h-11 rounded-full px-6"><a href="/#enquire">Request an assessment <ArrowRight /></a></Button>
            </div>
          </aside>
        </section>

        <section className="bg-home-ink text-home-on-ink">
          <div className="home-container py-16 md:py-20">
            <p className="home-eyebrow text-home-soft">Supervision, not a placement</p>
            <h2 className="home-heading mt-4 max-w-2xl">A nurse stays responsible for the care.</h2>
            <ul className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
              {s.supervision.map((x) => <li key={x} className="border-t border-home-on-ink/20 pt-5"><CheckCircle2 className="mb-3 size-5 text-home-soft" strokeWidth={1.5} /><p className="text-sm leading-6">{x}</p></li>)}
            </ul>
          </div>
        </section>

        <section className="border-b border-border bg-secondary">
          <div className="home-container py-16 md:py-20">
            <p className="home-eyebrow">A reassuring start</p>
            <h2 className="home-heading mt-3">How it starts</h2>
            <ol className="mt-10 grid gap-7 sm:grid-cols-2 md:grid-cols-5">
              {s.starts.map((x, i) => <li key={x}><span className="flex size-9 items-center justify-center rounded-full border border-primary/25 text-xs font-semibold text-primary">0{i + 1}</span><p className="mt-4 max-w-[200px] text-sm font-medium leading-6">{x}</p></li>)}
            </ol>
          </div>
        </section>

        <section className="home-container py-16 md:py-20">
          <p className="home-eyebrow">Questions families ask</p>
          <h2 className="home-heading mt-3">Honest answers.</h2>
          <dl className="mt-9 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {s.faqs.map((f) => <div key={f.q} className="border-t border-border pt-5"><dt className="text-base font-semibold leading-7">{f.q}</dt><dd className="mt-2 text-sm leading-7 text-muted-foreground">{f.a}</dd></div>)}
          </dl>
        </section>

        <section className="border-t border-border bg-home-surface">
          <div className="home-container py-16 md:py-20">
            <p className="home-eyebrow">Care for every chapter</p>
            <h2 className="home-heading mt-3">Other ways we care</h2>
            <div className="mt-9 grid gap-4 md:grid-cols-3">
              {others.map((o) => (
                <Link key={o.slug} to="/services/$slug" params={{ slug: o.slug }} className="home-service group flex min-h-[220px] flex-col rounded-lg border border-border bg-card p-6 transition-all duration-200 hover:-translate-y-1 hover:border-primary/40">
                  <span className="text-[10px] text-muted-foreground">{o.n}</span>
                  <h3 className="mt-4 text-lg font-semibold">{o.name}</h3>
                  <p className="mb-6 mt-2 text-xs leading-5 text-muted-foreground">{o.short}</p>
                  <span className="mt-auto flex items-center justify-between text-xs font-semibold text-primary">Read the full detail <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="home-container flex flex-wrap items-center justify-between gap-6 py-8">
          <div><p className="text-xl font-semibold">rama<span className="font-normal text-primary">cares</span></p><p className="mt-2 text-xs text-muted-foreground">Nurse-led home care · Hyderabad</p></div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <a href="/#services" className="inline-block py-2 hover:text-primary">Our services</a>
            <a href="/#enquire" className="inline-block py-2 hover:text-primary">Get in touch</a>
            <Link to="/family" className="inline-block py-2 hover:text-primary">Family portal</Link>
            <Link to="/privacy" className="inline-block py-2 hover:text-primary">Privacy</Link>{SITE_CONFIG.termsStatus === "approved" && <Link to="/terms" className="inline-block py-2 hover:text-primary">Terms</Link>}
          </nav>
          <ContactLine className="w-full text-xs text-muted-foreground" />
          <p className="w-full text-xs text-muted-foreground">Rama Cares is not an emergency service. In a medical emergency, call 108.</p>
        </div>
      </footer>
    </div>
  );
}

/** Standard prices marked "show on website" for this service (from the price list). */
function PublicPrices({ serviceLine }: { serviceLine: string }) {
  const [rows, setRows] = useState<{ name: string; unit: string; pricePaise: number; serviceLine: string | null; note: string }[]>([]);
  useEffect(() => { getPublicPrices().then((all) => setRows(all.filter((r) => r.serviceLine === serviceLine || r.serviceLine === null)), () => setRows([])); }, [serviceLine]);
  if (rows.length === 0) return null;
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="text-xs font-semibold">Standard prices</p>
      <ul className="mt-2 space-y-1.5 text-sm">{rows.map((r) => <li key={r.name} className="flex justify-between gap-3"><span className="text-muted-foreground">{r.name}{r.note && <span className="block text-[11px]">{r.note}</span>}</span><span className="font-semibold">{rupees(r.pricePaise)}{r.unit && <span className="font-normal text-muted-foreground"> / {r.unit}</span>}</span></li>)}</ul>
      <p className="mt-2 text-[11px] leading-5 text-muted-foreground">Your exact quote follows the nurse assessment and is agreed with you in writing.</p>
    </div>
  );
}
