import { whatsappLink } from "@/lib/enquiry";
import { SITE_CONFIG } from "@/lib/site-config";

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;

/** Public contact details (from site-config): phone and email as tappable links. */
export function ContactLine({ className = "" }: { className?: string }) {
  const c = SITE_CONFIG;
  if (!c.contactPhone && !c.contactEmail) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${className}`}>
      {c.contactName && <span>Contact: {c.contactName}</span>}
      {c.contactPhone && <a href={tel(c.contactPhone)} className="inline-block py-2 hover:text-primary">Call {c.contactPhone}</a>}
      {c.contactEmail && <a href={`mailto:${c.contactEmail}`} className="inline-block py-2 hover:text-primary">{c.contactEmail}</a>}
      {c.whatsappNumber && <a href={whatsappLink(c.whatsappNumber, "Hello Rama Cares, I'd like to know more about your care.") ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-block py-2 hover:text-primary">WhatsApp us</a>}
      {c.legalName && <span className="w-full">Rama Cares is a service of {c.legalName}.</span>}
    </p>
  );
}
