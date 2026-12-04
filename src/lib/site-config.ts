// Business settings the owner fills in. These end up in the public browser bundle, so never
// put a secret here. Secrets (DATABASE_URL etc.) live in Vercel env vars / .env.local.
export const SITE_CONFIG = {
  // Business WhatsApp number, digits only with country code, e.g. "919876543210".
  // Empty = WhatsApp buttons are hidden.
  whatsappNumber: "",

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
  // ---- Terms of service (/terms). "draft" = banner + noindex + not in the footer. Set to
  // "approved" only after the lawyer has signed off every [T1]…[T19] point in
  // docs/terms-legal-review.md, and update termsUpdated. ----
  termsStatus: "draft" as "draft" | "approved",
  termsUpdated: "3 December 2026",

  // Date the policy text was last changed (shown at the top of the page).
  privacyUpdated: "28 November 2026",
};
