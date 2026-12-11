import { RamaLogo } from "@/components/rc/RamaLogo";
import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, BriefcaseMedical, CalendarPlus, Download, HeartHandshake, Phone } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

// App home: where the installed app opens (manifest start_url). One tap to each portal; remembers the
// last portal used on this phone. Holds no patient data, so it needs no sign-in itself (ADR-030).
export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Rama Cares app" },
      { name: "description", content: "Open the Rama Cares family portal or staff console." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppHome,
});

type PortalKey = "family" | "staff";
const PORTALS: Record<PortalKey, { href: string; label: string }> = {
  family: { href: "/family", label: "Family portal" },
  staff: { href: "/console", label: "Staff console" },
};
const LAST_KEY = "rc_app_portal";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function AppHome() {
  const [last, setLast] = useState<PortalKey | null>(null);
  const [installed, setInstalled] = useState(true);
  const [isIos, setIsIos] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(LAST_KEY);
    if (saved === "family" || saved === "staff") setLast(saved);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const remember = (key: PortalKey) => localStorage.setItem(LAST_KEY, key);

  return (
    <div className="patient-home min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-background">
        <div className="home-container flex h-20 items-center">
          <RamaLogo />
        </div>
      </header>
      <main className="home-container max-w-xl py-8">
        <p className="home-eyebrow">Welcome</p>
        <h1 className="mt-2 text-2xl font-semibold">Where would you like to go?</h1>

        {last && (
          <Button asChild className="mt-6 h-12 w-full rounded-full text-base">
            <a href={PORTALS[last].href} onClick={() => remember(last)}>
              Continue to {PORTALS[last].label} <ArrowRight />
            </a>
          </Button>
        )}

        <div className="mt-6 space-y-3">
          <PortalCard
            href="/family"
            onClick={() => remember("family")}
            icon={<HeartHandshake className="size-6" />}
            title="Family and patients"
            text="Daily care updates, the care plan, bills and receipts, and raising a concern. Sign in with your mobile number."
          />
          <PortalCard
            href="/console"
            onClick={() => remember("staff")}
            icon={<BriefcaseMedical className="size-6" />}
            title="Rama Cares staff and admins"
            text="Patients, caregivers, shifts, incidents, billing and the WhatsApp inbox. Sign in with your work email."
          />
          <PortalCard
            href="/#enquire"
            icon={<CalendarPlus className="size-6" />}
            title="Need care for someone?"
            text="Book a home assessment with our nurse."
          />
        </div>

        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Phone className="size-4" /> In a medical emergency, call <a href="tel:108" className="font-semibold text-foreground underline">108</a> first.
        </p>

        {!installed && (
          <section className="mt-8 rounded-2xl border border-border p-5">
            <h2 className="flex items-center gap-2 font-semibold"><Download className="size-5" /> Add Rama Cares to your phone</h2>
            {prompt ? (
              <>
                <p className="mt-2 text-sm text-muted-foreground">Install the app to open your portal in one tap from your home screen.</p>
                <Button className="mt-4 rounded-full" onClick={async () => { await prompt.prompt(); setPrompt(null); }}>Install app</Button>
              </>
            ) : isIos ? (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Open this page in Safari.</li>
                <li>Tap the Share button (the square with an arrow).</li>
                <li>Tap <strong className="font-medium text-foreground">Add to Home Screen</strong>, then <strong className="font-medium text-foreground">Add</strong>.</li>
              </ol>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                On an Android phone, open this page in Chrome and tap <strong className="font-medium text-foreground">Install app</strong> (or ⋮ menu → Add to Home screen).
                On an iPhone, open it in Safari, tap Share, then Add to Home Screen.
              </p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function PortalCard({ href, onClick, icon, title, text }: { href: string; onClick?: () => void; icon: ReactNode; title: string; text: string }) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="flex items-start gap-4 rounded-2xl border border-border bg-background p-5 transition-colors hover:border-[var(--brand-teal)] active:bg-muted"
    >
      <span className="mt-0.5 shrink-0" style={{ color: "var(--brand-teal)" }}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-1 block text-sm leading-6 text-muted-foreground">{text}</span>
      </span>
      <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground" />
    </a>
  );
}
