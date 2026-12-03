// Twilio request signing (server only): every webhook Twilio sends carries X-Twilio-Signature =
// base64(HMAC-SHA1(auth token, full URL + each POST param name and value, params sorted by name)).
// Checking it proves the request came from our Twilio account, not someone posting fake messages.
import { createHmac, timingSafeEqual } from "node:crypto";

export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

/** True if `signature` matches for any of the candidate URLs (public URL, then the request URL). */
export function validTwilioSignature(authToken: string, signature: string | null, urls: string[], params: Record<string, string>): boolean {
  if (!authToken || !signature) return false;
  const given = Buffer.from(signature);
  return urls.some((url) => {
    const expected = Buffer.from(twilioSignature(authToken, url, params));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}
