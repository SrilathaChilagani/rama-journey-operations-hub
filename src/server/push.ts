// Push notifications for the store apps (server only, ADR-031). Android via Firebase Cloud Messaging
// (HTTP v1, service-account JWT); iPhone via Apple Push Notification service (token-based .p8 key,
// HTTP/2). Both are optional: with no keys set, nothing is sent and nothing is queried. Every attempt is
// logged in `notifications` (channel 'push'); tokens the provider says are dead are deleted.
// Env — Android: FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY (from the Firebase service-account JSON).
// Env — iPhone:  APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY (the .p8 file), optional APNS_BUNDLE_ID
//                (default in.ramacares.app) and APNS_ENV ("development" for Xcode test builds).
import type { PushAudience, PushMessage } from "@/lib/push-messages";
import { pushMessage } from "@/lib/push-messages";
import type { Kind } from "./notify";
import { query } from "./db";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
export type Platform = "android" | "ios";
export type PushDevice = { id: string; token: string; platform: Platform };
export type PushResult = { ok: true; id: string } | { ok: false; error: string; skipped?: boolean; deadToken?: boolean };
/** Sends one HTTP/2 request to APNs; swappable in tests. */
export type ApnsSender = (origin: string, path: string, headers: Record<string, string>, body: string) => Promise<{ status: number; body: string; apnsId?: string }>;

const fcmReady = (env: Env) => !!(env["FCM_PROJECT_ID"] && env["FCM_CLIENT_EMAIL"] && env["FCM_PRIVATE_KEY"]);
const apnsReady = (env: Env) => !!(env["APNS_KEY_ID"] && env["APNS_TEAM_ID"] && env["APNS_PRIVATE_KEY"]);
export const pushConfigured = (env: Env = process.env) => fcmReady(env) || apnsReady(env);

// ---------- JWT helpers (WebCrypto, no dependencies) ----------
const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
async function signJwt(header: object, claims: object, pem: string, alg: "RS256" | "ES256"): Promise<string> {
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToDer(pem),
    alg === "RS256" ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : { name: "ECDSA", namedCurve: "P-256" },
    false, ["sign"],
  );
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg === "RS256" ? { name: "RSASSA-PKCS1-v1_5" } : { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(input));
  return `${input}.${b64url(sig)}`;
}

// ---------- Android: Firebase Cloud Messaging HTTP v1 ----------
let fcmToken: { value: string; expires: number } | null = null;
async function fcmAccessToken(env: Env, fetchImpl: Fetch): Promise<string> {
  if (fcmToken && fcmToken.expires > Date.now() + 60_000) return fcmToken.value;
  const now = Math.floor(Date.now() / 1000);
  const assertion = await signJwt({ alg: "RS256", typ: "JWT" }, {
    iss: env["FCM_CLIENT_EMAIL"], scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }, env["FCM_PRIVATE_KEY"]!, "RS256");
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) throw new Error(`Google auth ${res.status}: ${data.error ?? "no token"}`);
  fcmToken = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return fcmToken.value;
}

export async function sendFcm(token: string, msg: PushMessage, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<PushResult> {
  if (!fcmReady(env)) return { ok: false, error: "Android push not configured", skipped: true };
  try {
    const access = await fcmAccessToken(env, fetchImpl);
    const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${env["FCM_PROJECT_ID"]}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: {
        token, notification: { title: msg.title, body: msg.body }, data: { url: msg.url },
        android: { priority: "HIGH", notification: { color: "#0e5858" } },
      } }),
    });
    const data = (await res.json().catch(() => ({}))) as { name?: string; error?: { status?: string; message?: string; details?: { errorCode?: string }[] } };
    if (res.ok && data.name) return { ok: true, id: data.name };
    const code = data.error?.details?.find((d) => d.errorCode)?.errorCode ?? data.error?.status ?? String(res.status);
    return { ok: false, error: `FCM ${code}: ${data.error?.message ?? "send failed"}`, deadToken: code === "UNREGISTERED" || res.status === 404 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

// ---------- iPhone: Apple Push Notification service ----------
let apnsJwt: { value: string; expires: number } | null = null;
async function apnsAuth(env: Env): Promise<string> {
  if (apnsJwt && apnsJwt.expires > Date.now()) return apnsJwt.value;
  const value = await signJwt({ alg: "ES256", kid: env["APNS_KEY_ID"] }, { iss: env["APNS_TEAM_ID"], iat: Math.floor(Date.now() / 1000) }, env["APNS_PRIVATE_KEY"]!, "ES256");
  apnsJwt = { value, expires: Date.now() + 50 * 60_000 }; // Apple accepts a token for up to 60 minutes
  return value;
}

/** Real HTTP/2 sender. Loaded only when used, so builds without node:http2 (Lovable preview) still work. */
const http2Sender: ApnsSender = async (origin, path, headers, body) => {
  const http2 = await import("node:http2");
  return new Promise((resolve, reject) => {
    const client = http2.connect(origin);
    client.on("error", reject);
    const req = client.request({ ":method": "POST", ":path": path, ...headers });
    let status = 0, apnsId: string | undefined, text = "";
    req.setTimeout(8000, () => { req.close(); client.close(); reject(new Error("APNs timeout")); });
    req.on("response", (h) => { status = Number(h[":status"]); apnsId = h["apns-id"] as string | undefined; });
    req.on("data", (c: Buffer) => { text += c.toString("utf8"); });
    req.on("end", () => { client.close(); resolve({ status, body: text, ...(apnsId ? { apnsId } : {}) }); });
    req.on("error", (e) => { client.close(); reject(e); });
    req.end(body);
  });
};

export async function sendApns(token: string, msg: PushMessage, env: Env = process.env, send: ApnsSender = http2Sender): Promise<PushResult> {
  if (!apnsReady(env)) return { ok: false, error: "iPhone push not configured", skipped: true };
  try {
    const origin = env["APNS_ENV"] === "development" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
    const res = await send(origin, `/3/device/${token}`, {
      authorization: `bearer ${await apnsAuth(env)}`, "apns-topic": env["APNS_BUNDLE_ID"] || "in.ramacares.app",
      "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json",
    }, JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: "default" }, url: msg.url }));
    if (res.status === 200) return { ok: true, id: res.apnsId ?? "apns" };
    const reason = (JSON.parse(res.body || "{}") as { reason?: string }).reason ?? String(res.status);
    return { ok: false, error: `APNs ${res.status}: ${reason}`, deadToken: res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

// ---------- Delivery ----------
export const sendPush = (d: PushDevice, msg: PushMessage) => (d.platform === "android" ? sendFcm(d.token, msg) : sendApns(d.token, msg));

async function deliverPush(kind: Kind, devices: PushDevice[], msg: PushMessage, patientId: string | null): Promise<PushResult[]> {
  return Promise.all(devices.map(async (d) => {
    const recipient = `${d.platform} app …${d.token.slice(-6)}`;
    const [row] = await query<{ id: string }>(
      `insert into notifications (kind, channel, recipient, subject, body, patient_id) values ($1, 'push', $2, $3, $4, $5) returning id`,
      [kind, recipient, msg.title, msg.body, patientId],
    );
    const r = await sendPush(d, msg);
    await query(
      `update notifications set status = $2, error = $3, provider_id = $4, sent_at = case when $2 = 'sent' then now() end where id = $1`,
      [row!.id, r.ok ? "sent" : r.skipped ? "skipped" : "failed", r.ok ? null : r.error, r.ok ? r.id : null],
    );
    if (!r.ok && r.deadToken) await query(`delete from push_devices where id = $1`, [d.id]);
    return r;
  }));
}

/** Push to every phone where an active staff login is signed in to the app. */
export async function pushToStaff(kind: Kind, patientId: string | null = null): Promise<void> {
  if (!pushConfigured()) return;
  const msg = pushMessage(kind, "staff");
  if (!msg) return;
  const devices = await query<PushDevice>(
    `select d.id, d.token, d.platform from push_devices d join staff_users u on u.id = d.staff_user_id where u.active`, []);
  if (devices.length) await deliverPush(kind, devices, msg, patientId);
}

/** Push to the phones of these family members (callers pass only consented, opted-in contacts). */
export async function pushToFamily(kind: Kind, phones: string[], patientId: string | null): Promise<void> {
  if (!pushConfigured() || !phones.length) return;
  const msg = pushMessage(kind, "family" satisfies PushAudience);
  if (!msg) return;
  const devices = await query<PushDevice>(`select id, token, platform from push_devices where family_phone = any($1::text[])`, [phones]);
  if (devices.length) await deliverPush(kind, devices, msg, patientId);
}

// ---------- Registration (called from the app after sign-in) ----------
export type PushOwner = { staffUserId: string } | { familyPhone: string };

export async function registerDevice(token: string, platform: Platform, owner: PushOwner): Promise<void> {
  const staffId = "staffUserId" in owner ? owner.staffUserId : null;
  const phone = "familyPhone" in owner ? owner.familyPhone : null;
  await query(
    `insert into push_devices (token, platform, staff_user_id, family_phone) values ($1, $2, $3, $4)
     on conflict (token) do update set platform = excluded.platform, staff_user_id = excluded.staff_user_id,
       family_phone = excluded.family_phone, last_seen_at = now()`,
    [token, platform, staffId, phone],
  );
}

export async function unregisterDevice(token: string): Promise<void> {
  await query(`delete from push_devices where token = $1`, [token]);
}
