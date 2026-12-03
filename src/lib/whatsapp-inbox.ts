// WhatsApp inbox rules shared by the server and the console page. No server-only imports.
import type { Message } from "./notify-messages";

/** WhatsApp lets a business send free text only within 24 hours of the person's last message. */
export const REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;
/** At most one staff alert per conversation in this period, however many messages arrive. */
export const ALERT_QUIET_MS = 30 * 60 * 1000;
export const MAX_REPLY_LENGTH = 1000;

export type Contact = { name: string; patient: string };
export type Conversation = {
  phone: string; lastAt: string; lastBody: string; lastDirection: "in" | "out"; open: number;
  lastInboundAt: string | null; contacts: Contact[];
};
export type InboxMessage = {
  id: string; direction: "in" | "out"; body: string; mediaCount: number; status: string; error: string | null;
  at: string; sentBy: string | null; handled: boolean;
};

export const replyWindowOpen = (lastInboundAt: string | Date | null, now: Date = new Date()) =>
  lastInboundAt !== null && now.getTime() - new Date(lastInboundAt).getTime() < REPLY_WINDOW_MS;

/** "whatsapp:+919876543210" → "+919876543210"; null if it isn't a valid E.164 number. */
export function phoneFromWhatsApp(address: string | null | undefined): string | null {
  const phone = (address ?? "").replace(/^whatsapp:/, "").trim();
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

/** Families can switch WhatsApp updates off/on by replying with one word. */
export function updatesKeyword(body: string): "stop" | "start" | null {
  const word = body.trim().toLowerCase().replace(/[.!]+$/, "");
  if (["stop", "unsubscribe", "stop updates"].includes(word)) return "stop";
  if (["start", "subscribe", "start updates"].includes(word)) return "start";
  return null;
}

export const STOP_CONFIRMATION = "You won't receive Rama Cares WhatsApp updates any more. Reply START to turn them back on. For anything urgent, please call us.";
export const START_CONFIRMATION = "Rama Cares WhatsApp updates are on again. Reply STOP at any time to turn them off.";

export function inboundAlert(m: { from: string; who: string | null; patients: string[]; body: string; mediaCount: number }, consoleUrl: string): Message {
  const about = m.patients.length ? ` about ${m.patients.join(", ")}` : "";
  const sender = m.who ? `${m.who} (${m.from})` : `${m.from} (not a registered family contact)`;
  return {
    subject: `New WhatsApp${about}`,
    body: [
      "Rama Cares — new WhatsApp message",
      `From: ${sender}`,
      m.patients.length ? `Patient: ${m.patients.join(", ")}` : null,
      m.body ? `"${m.body.slice(0, 500)}"` : null,
      m.mediaCount ? `(${m.mediaCount} attachment${m.mediaCount > 1 ? "s" : ""} — not shown in the console)` : null,
      "",
      "Reply within 24 hours from the WhatsApp inbox (after that, call them).",
      consoleUrl ? `Open: ${consoleUrl}/whatsapp` : null,
    ].filter((l) => l !== null).join("\n"),
  };
}
