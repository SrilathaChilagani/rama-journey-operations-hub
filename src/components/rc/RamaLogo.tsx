import mark from "@/assets/rama-cares-mark.png";

/** Rama Cares brand logo: the official mark beside the "Rama Cares" wordmark. */
export function RamaLogo({ className = "", showTagline = false }: { className?: string; showTagline?: boolean }) {
  return (
    <span className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <img src={mark} alt="" width={46} height={44} className="h-11 w-auto shrink-0" />
      <span className="min-w-0 leading-none" style={{ color: "var(--brand-teal)" }}>
        <span className="block truncate text-[23px] tracking-tight"><span className="font-bold">Rama</span> <span className="font-light">Cares</span></span>
        {showTagline && <span className="mt-1 block truncate text-[8px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Nursing · Elderly care · Rehabilitation · Equipment</span>}
      </span>
    </span>
  );
}
