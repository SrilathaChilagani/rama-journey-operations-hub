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
} as const;

/** Meta rejects empty values, line breaks, tabs and 4+ spaces in a filled variable. */
export function waParam(v: string | undefined | null, fallback = "-"): string {
  const s = (v ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 500);
  return s || fallback;
}
