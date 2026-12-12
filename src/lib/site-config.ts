// Business settings the owner fills in. These end up in the public browser bundle, so never
// put a secret here. Secrets (DATABASE_URL etc.) live in Vercel env vars / .env.local.
export const SITE_CONFIG = {
  // Chat number for the "Message us on WhatsApp" buttons, digits only with country code.
  // This is the WhatsApp Business APP on a staff phone (people chat with staff directly).
  // Not the Twilio sender +91 91826 83228, which sends alerts/reports (replies to it land in /whatsapp).
  // Empty = WhatsApp buttons are hidden.
  whatsappNumber: "916300632863",

  // ---- Public contact (website footer, service pages, privacy policy). ----
  contactName: "Pavan Kumar Chilagani",
  contactPhone: "+91 91826 83228",
  contactEmail: "admin@ramacares.in",

  // ---- Shown on the privacy policy (/privacy). [TO SET] by the owner. ----
  // Registered business name, e.g. "Rama Cares Private Limited". Empty = "Rama Cares".
  legalName: "TRICON CODE PRIVATE LIMITED",
  // Business address for privacy requests and complaints.
  address: "",
  // Grievance officer under India's DPDP Act: who handles privacy requests and complaints.
  grievanceOfficerName: "Pavan Kumar Chilagani",
  privacyEmail: "admin@ramacares.in",
  privacyPhone: "+91 91826 83228",
  // ---- Invoices (/invoice/$id). [TO SET] by the owner with the CA. Empty values aren't printed. ----
  // With a GSTIN the invoice prints as "Tax invoice" with CGST/SGST; without one, as "Invoice".
  gstin: "",
  sacCode: "",            // e.g. the SAC your CA confirms for home healthcare services
  invoiceAddress: "",     // registered office / billing address printed on invoices
  upiId: "",              // e.g. "ramacares@okhdfcbank" — shown under "How to pay"
  bankDetails: "",        // e.g. "TRICON CODE PRIVATE LIMITED · A/c 1234… · IFSC HDFC0…"

  // ---- Terms of service (/terms). "draft" = banner + noindex + not in the footer. Set to
  // "approved" only after the lawyer has signed off every [T1]…[T19] point in
  // docs/terms-legal-review.md, and update termsUpdated. ----
  termsStatus: "draft" as "draft" | "approved",
  termsUpdated: "3 December 2026",

  // Date the policy text was last changed (shown at the top of the page).
  privacyUpdated: "12 December 2026",
};
