// Push notification wording for the store apps (ADR-031). Pushes show on lock screens and shared phones,
// so they NEVER carry names, conditions, amounts or other patient details — they only say that something
// is waiting and open the right page. The full message still goes by WhatsApp/email as before.
import type { Kind } from "@/server/notify";

export type PushMessage = { title: string; body: string; url: string };
export type PushAudience = "staff" | "family";

const STAFF: Partial<Record<Kind, PushMessage>> = {
  enquiry_new: { title: "New enquiry", body: "A family has asked about care. Open the console to follow up.", url: "/enquiries" },
  concern_new: { title: "New concern raised", body: "A family has raised a concern. Acknowledge it within 2 hours.", url: "/incidents" },
  whatsapp_in: { title: "New WhatsApp message", body: "Open the inbox to read and reply.", url: "/whatsapp" },
  plan_accepted: { title: "Care plan accepted", body: "A family has accepted a care plan. Open the console for the next step.", url: "/patients" },
  refund: { title: "Refund reminder", body: "A refund is due. Open the console for details.", url: "/patients" },
  payment_reminder: { title: "Payment follow-up", body: "An invoice needs follow-up. Open the console for details.", url: "/patients" },
};

const FAMILY: Partial<Record<Kind, PushMessage>> = {
  daily_report: { title: "Daily care report", body: "Today's care report is ready.", url: "/family" },
  incident_family: { title: "Care update", body: "There's an update about your family member's care.", url: "/family" },
  payment_reminder: { title: "Bill from Rama Cares", body: "You have a bill or payment update. Open the app for details.", url: "/family" },
  refund: { title: "Refund update", body: "There's an update about your refund.", url: "/family" },
};

/** The push for this kind of notification, or null when this audience gets no push for it. */
export function pushMessage(kind: Kind, audience: PushAudience): PushMessage | null {
  return (audience === "staff" ? STAFF : FAMILY)[kind] ?? null;
}
