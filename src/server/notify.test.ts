import { describe, expect, it, vi } from "vitest";
import { baseUrl, sendEmail, sendWhatsApp, staffTargets } from "./notify";

const msg = { subject: "S", body: "Hello", wa: { template: "rama_daily_report" as const, params: ["Gopal", "27 Nov"] } };
const ok = (body: object, status = 201) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
const wa = { WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "123" };
const tw = { TWILIO_ACCOUNT_SID: "ACx", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886" };

describe("notification channels", () => {
  it("skips (doesn't fail) when a channel isn't configured or a message has no template", async () => {
    expect(await sendWhatsApp("+919000000000", msg, {}, vi.fn())).toMatchObject({ ok: false, skipped: true });
    expect(await sendWhatsApp("+919000000000", { subject: "S", body: "x" }, wa, vi.fn())).toMatchObject({ ok: false, skipped: true });
    expect(await sendEmail("a@b.c", msg, {}, vi.fn())).toMatchObject({ ok: false, skipped: true });
  });
  it("sends WhatsApp through Meta's Cloud API as an approved template", async () => {
    const f = ok({ messages: [{ id: "wamid.1" }] }, 200);
    expect(await sendWhatsApp("+91 90000 00000", msg, wa, f)).toEqual({ ok: true, id: "wamid.1" });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://graph.facebook.com/v23.0/123/messages");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: "whatsapp", to: "919000000000", type: "template",
      template: {
        name: "rama_daily_report", language: { code: "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Gopal" }, { type: "text", text: "27 Nov" }] }],
      },
    });
  });
  it("uses Twilio when Meta isn't set up: approved Content template if configured, else free text", async () => {
    const f = ok({ sid: "SM1" });
    expect(await sendWhatsApp("+91 90000 00000", msg, tw, f)).toEqual({ ok: true, id: "SM1" });
    const free = new URLSearchParams(f.mock.calls[0]![1].body);
    expect(f.mock.calls[0]![0]).toBe("https://api.twilio.com/2010-04-01/Accounts/ACx/Messages.json");
    expect(free.get("To")).toBe("whatsapp:+919000000000");
    expect(free.get("Body")).toBe("Hello");
    const g = ok({ sid: "SM2" });
    await sendWhatsApp("+919000000000", msg, { ...tw, TWILIO_WA_CONTENT_RAMA_DAILY_REPORT: "HX1" }, g);
    const t = new URLSearchParams(g.mock.calls[0]![1].body);
    expect(t.get("ContentSid")).toBe("HX1");
    expect(JSON.parse(t.get("ContentVariables")!)).toEqual({ 1: "Gopal", 2: "27 Nov" });
    expect(t.get("Body")).toBeNull();
    expect(await sendWhatsApp("+91900", msg, tw, ok({ code: 63016, message: "outside window" }, 400)))
      .toEqual({ ok: false, error: "Twilio 63016: outside window" });
  });
  it("prefers Meta when both providers are configured", async () => {
    const f = ok({ messages: [{ id: "wamid.2" }] }, 200);
    expect(await sendWhatsApp("+919000000000", msg, { ...tw, ...wa }, f)).toEqual({ ok: true, id: "wamid.2" });
    expect(f.mock.calls[0]![0]).toContain("graph.facebook.com");
  });
  it("reports Meta and Resend errors with the provider's reason", async () => {
    expect(await sendWhatsApp("+91900", msg, wa, ok({ error: { code: 132001, message: "Template name does not exist" } }, 400)))
      .toEqual({ ok: false, error: "WhatsApp 132001: Template name does not exist" });
    expect(await sendEmail("a@b.c", msg, { RESEND_API_KEY: "k" }, ok({ message: "bad from" }, 422)))
      .toEqual({ ok: false, error: "Resend 422: bad from" });
    expect(await sendEmail("a@b.c", msg, { RESEND_API_KEY: "k" }, ok({ id: "e1" }, 200))).toEqual({ ok: true, id: "e1" });
  });
  it("builds staff targets and the public base URL", () => {
    expect(staffTargets({ STAFF_ALERT_WHATSAPP: "+911, +912", STAFF_ALERT_EMAILS: "a@b.c" })).toEqual([
      { channel: "whatsapp", to: "+911" }, { channel: "whatsapp", to: "+912" }, { channel: "email", to: "a@b.c" },
    ]);
    expect(baseUrl({ APP_BASE_URL: "https://ramacares.in/" })).toBe("https://ramacares.in");
    expect(baseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://x.vercel.app");
    expect(baseUrl({})).toBe("");
  });
});
