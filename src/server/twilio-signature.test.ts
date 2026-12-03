// @vitest-environment node
import { describe, expect, it } from "vitest";
import { twilioSignature, validTwilioSignature } from "./twilio-signature";

const url = "https://ramacares.in/api/whatsapp/inbound";
const params = { From: "whatsapp:+919000000001", To: "whatsapp:+919182683228", Body: "Hello", MessageSid: "SM1" };

describe("Twilio webhook signature", () => {
  it("accepts a correctly signed request, whatever order the params arrive in", () => {
    const sig = twilioSignature("secret", url, params);
    const reordered = { MessageSid: "SM1", Body: "Hello", To: params.To, From: params.From };
    expect(validTwilioSignature("secret", sig, [url], reordered)).toBe(true);
  });
  it("rejects a changed message, a wrong token, a wrong URL or a missing signature", () => {
    const sig = twilioSignature("secret", url, params);
    expect(validTwilioSignature("secret", sig, [url], { ...params, Body: "Hello!" })).toBe(false);
    expect(validTwilioSignature("other", sig, [url], params)).toBe(false);
    expect(validTwilioSignature("secret", sig, ["https://evil.test/x"], params)).toBe(false);
    expect(validTwilioSignature("secret", null, [url], params)).toBe(false);
    expect(validTwilioSignature("", sig, [url], params)).toBe(false);
  });
  it("tries each candidate URL", () => {
    const sig = twilioSignature("secret", "https://x.vercel.app/api/whatsapp/inbound", params);
    expect(validTwilioSignature("secret", sig, [url, "https://x.vercel.app/api/whatsapp/inbound"], params)).toBe(true);
  });
});
