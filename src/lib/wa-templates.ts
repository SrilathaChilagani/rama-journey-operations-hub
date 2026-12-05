// WhatsApp message templates (Meta Cloud API). Business-started WhatsApp messages must use a
// template Meta has approved; each {{n}} is filled from `params` at send time. One source of truth:
// notify-messages.ts fills them, scripts/wa-templates.ts submits them to Meta for approval.
// Meta rules: a variable can't start or end the text, and filled values can't contain line breaks.
// Changing a template's text after approval → give it a new name (e.g. _v2) and resubmit.

export type WaTemplateName = keyof typeof WA_TEMPLATES;

export const WA_TEMPLATES = {
  rama_enquiry_new: {
    text:
      "New assessment request for Rama Cares.\n\nPatient: {{1}}\nService: {{2}}\nCare needs: {{3}}\nFamily contact: {{4}}\n\n" +
      "Please call back and book the nurse assessment within 24 hours. See {{5}} for details.",
    example: ["Gopal Rao, 79", "Post-hospitalisation", "Hip surgery, discharged today", "Kiran, +91 98765 43210", "https://ramacares.in/enquiries"],
  },
  rama_concern_new: {
    text:
      "A family has raised a concern with Rama Cares.\n\nPatient: {{1}}\nRaised by: {{2}}\nConcern: {{3}}\n\n" +
      "As per our SOP, acknowledge within 2 hours and resolve or share a plan within 48 hours. Respond at {{4}} today.",
    example: ["Gopal Rao", "Kiran (son)", "The caregiver arrived late this morning.", "https://ramacares.in/incidents"],
  },
  rama_incident_update: {
    text:
      "Hello from Rama Cares. We have logged an incident for {{1}}: {{2}}.\n\n{{3}}\n\n" +
      "You can see details and updates at {{4}} at any time.",
    example: ["Gopal Rao", "Fall", "Our Care Manager is handling it now and will call you.", "https://ramacares.in/family"],
  },
  rama_daily_report: {
    text:
      "Rama Cares daily report for {{1}}, {{2}}.\n\nVitals: {{3}}\nMeals and fluids: {{4}}\nMedicines: {{5}}\nMood: {{6}}\nNotes: {{7}}\n\n" +
      "You can see all reports at {{8}} at any time.",
    example: ["Gopal Rao", "27 Nov", "BP 128/82, Oxygen 97%", "3 meals, 1.5 L water", "All given on time", "Cheerful", "Walked twice with support", "https://ramacares.in/family"],
  },
  rama_invoice_new: {
    text:
      "Hello from Rama Cares. A new invoice {{1}} for {{2}}'s care is ready: {{3}} for {{4}}, due on {{5}}.\n\n" +
      "You can see your bills at {{6}} at any time. Payment details are on the invoice; please quote the invoice number when you pay.",
    example: ["RC/26-27/0005", "Gopal Rao", "₹46,500", "1 Jan – 31 Jan 2027", "4 Jan 2027", "https://ramacares.in/family"],
  },
  rama_payment_due: {
    text:
      "Hello from Rama Cares. Invoice {{1}} for {{2}}'s care, {{3}}, is due on {{4}}.\n\n" +
      "Payment details are on your invoice; please quote the invoice number. If you have already paid, kindly send us the transaction reference. Thank you.",
    example: ["RC/26-27/0004", "Gopal Rao", "₹46,500", "4 Dec 2026"],
  },
  rama_payment_overdue: {
    text:
      "Rama Cares payment reminder: invoice {{1}} for {{2}}'s care has a balance of {{3}}, which was due on {{4}}.\n\n" +
      "Please pay at your earliest convenience and send us the transaction reference. Questions? Call us on {{5}} at any time.",
    example: ["RC/26-27/0004", "Gopal Rao", "₹46,500", "4 Dec 2026", "+91 91826 83228"],
  },
  rama_pause_notice: {
    text:
      "Important notice from Rama Cares: invoice {{1}} for {{2}}'s care has a balance of {{3}}, now {{4}} days overdue.\n\n" +
      "As per our payment policy, care will pause on {{5}} unless it is paid. Our Care Manager will arrange a safe handover with you. Please call us on {{6}} today.",
    example: ["RC/26-27/0004", "Gopal Rao", "₹46,500", "7", "13 Dec 2026", "+91 91826 83228"],
  },
  rama_refund_staff: {
    text:
      "Rama Cares refund reminder: {{1}} is owed a refund of {{2}} for {{3}}'s package, due by {{4}} ({{5}}).\n\n" +
      "Please pay it to the original payment method and record it in the console at {{6}} so the family is told.",
    example: ["Kiran Rao", "₹23,500", "Gopal Rao", "15 Dec 2026", "due today", "https://ramacares.in/patients"],
  },
  rama_refund_scheduled: {
    text:
      "Hello from Rama Cares. Your refund of {{1}} for {{2}}'s care has been approved and will be paid by {{3}} to your original payment method.\n\n" +
      "We will message you when it has been sent. Questions? Call us on {{4}} at any time.",
    example: ["₹23,500", "Gopal Rao", "15 Dec 2026", "+91 91826 83228"],
  },
  rama_refund_paid: {
    text:
      "Rama Cares: we have paid your refund of {{1}} for {{2}}'s care on {{3}}. Transaction reference: {{4}}.\n\n" +
      "It may take 1 to 2 working days to show in your account. Thank you for choosing Rama Cares.",
    example: ["₹23,500", "Gopal Rao", "12 Dec 2026", "UTR 412345678901"],
  },
} as const;

/** Meta rejects empty values, line breaks, tabs and 4+ spaces in a filled variable. */
export function waParam(v: string | undefined | null, fallback = "-"): string {
  const s = (v ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 500);
  return s || fallback;
}
