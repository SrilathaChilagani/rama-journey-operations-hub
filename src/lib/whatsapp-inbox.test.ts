import { describe, expect, it } from "vitest";
import { inboundAlert, phoneFromWhatsApp, replyWindowOpen, updatesKeyword } from "./whatsapp-inbox";

describe("WhatsApp inbox rules", () => {
  it("reads the phone from a WhatsApp address", () => {
    expect(phoneFromWhatsApp("whatsapp:+919000000001")).toBe("+919000000001");
    expect(phoneFromWhatsApp("+15135550100")).toBe("+15135550100");
    expect(phoneFromWhatsApp("whatsapp:12345")).toBeNull();
    expect(phoneFromWhatsApp(undefined)).toBeNull();
  });
  it("allows typed replies only within 24 hours of the last incoming message", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(replyWindowOpen("2026-12-02T12:30:00Z", now)).toBe(true);
    expect(replyWindowOpen("2026-12-02T11:59:00Z", now)).toBe(false);
    expect(replyWindowOpen(null, now)).toBe(false);
  });
  it("recognises STOP / START on their own, not inside a sentence", () => {
    expect(updatesKeyword(" Stop ")).toBe("stop");
    expect(updatesKeyword("UNSUBSCRIBE.")).toBe("stop");
    expect(updatesKeyword("start")).toBe("start");
    expect(updatesKeyword("Please don't stop the visits")).toBeNull();
  });
  it("staff alert names the family and patient and links to the inbox", () => {
    const m = inboundAlert({ from: "+919000000001", who: "Kiran", patients: ["Gopal"], body: "Is the nurse coming today?", mediaCount: 1 }, "https://ramacares.in");
    expect(m.subject).toBe("New WhatsApp about Gopal");
    expect(m.body).toContain("From: Kiran (+919000000001)");
    expect(m.body).toContain('"Is the nurse coming today?"');
    expect(m.body).toContain("1 attachment");
    expect(m.body).toContain("https://ramacares.in/whatsapp");
    expect(inboundAlert({ from: "+15135550100", who: null, patients: [], body: "Hi", mediaCount: 0 }, "").body).toContain("not a registered family contact");
  });
});
