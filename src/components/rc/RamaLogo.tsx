/** Rama Cares brand mark: teal figure under an arch with a smaller orange figure. */
export function RamaLogo({ className = "", showTagline = true }: { className?: string; showTagline?: boolean }) {
  return (
    <span className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 48 48" aria-hidden="true" className="size-11 shrink-0">
        <path d="M6 42V24a18 18 0 0 1 36 0v18" fill="none" stroke="var(--brand-teal)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="20" cy="17" r="4.2" fill="var(--brand-teal)" />
        <path d="M13 40v-9a7 7 0 0 1 14 0v9" fill="var(--brand-teal)" />
        <circle cx="32" cy="25" r="3.2" fill="var(--brand-orange)" />
        <path d="M27 40v-6a5 5 0 0 1 10 0v6" fill="var(--brand-orange)" />
      </svg>
      <span className="min-w-0 leading-none">
        <span className="block truncate text-[22px] font-semibold tracking-tight" style={{ color: "var(--brand-teal)" }}>Rama <span style={{ color: "var(--brand-orange)" }}>Cares</span></span>
        {showTagline && <span className="mt-1 block truncate text-[8.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Home care · Nursing · Elder care</span>}
      </span>
    </span>
  );
}
