// @vitest-environment node
// Store-app push (ADR-031) on real PostgreSQL (in-memory) with every migration applied. Google and Apple
// are faked: requests are captured and checked, nothing leaves the machine.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));

import { pushMessage } from "@/lib/push-messages";
import { pushToFamily, pushToStaff, registerDevice, sendApns, sendFcm, unregisterDevice, type ApnsSender } from "./push";
import { notifyStaff } from "./notify";

const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const STAFF = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const b64 = (buf: ArrayBuffer) => Buffer.from(buf).toString("base64");
const pem = (der: ArrayBuffer) => `-----BEGIN PRIVATE KEY-----\n${b64(der).match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----`;
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

let rsa: CryptoKeyPair, ec: CryptoKeyPair, FCM: Record<string, string>, APNS: Record<string, string>;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit): Promise<Response> => {
  if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 });
  return new Response(JSON.stringify({ name: "projects/rc/messages/1" }), { status: 200 });
});

beforeAll(async () => {
  rsa = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  ec = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  // Private keys as they'd sit in Vercel: one line with literal \n.
  FCM = { FCM_PROJECT_ID: "rc", FCM_CLIENT_EMAIL: "push@rc.iam.gserviceaccount.com", FCM_PRIVATE_KEY: pem(await crypto.subtle.exportKey("pkcs8", rsa.privateKey)).replace(/\n/g, "\\n") };
  APNS = { APNS_KEY_ID: "KEY123", APNS_TEAM_ID: "TEAM456", APNS_PRIVATE_KEY: pem(await crypto.subtle.exportKey("pkcs8", ec.privateKey)) };
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash) values ($1, 'Test Nurse', 'n@example.test', 'staff', 'x')`, [STAFF]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(() => { fetchMock.mockClear(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("push wording", () => {
  it("never carries patient details and opens the right page", () => {
    const family = pushMessage("daily_report", "family")!;
    expect(family.url).toBe("/family");
    expect(pushMessage("concern_new", "staff")!.url).toBe("/incidents");
    expect(pushMessage("daily_report", "staff")).toBeNull(); // staff don't get family reports
    for (const m of [family, pushMessage("refund", "family")!, pushMessage("enquiry_new", "staff")!]) {
      expect(`${m.title} ${m.body}`).not.toMatch(/₹|\d|\{|\}/); // no amounts, numbers or placeholders
    }
  });
});

describe("Android (FCM HTTP v1)", () => {
  it("signs a service-account JWT, then sends a generic notification to the token", async () => {
    const r = await sendFcm("android-token-abcdefghijklmnopqrstuvwxyz", pushMessage("daily_report", "family")!, FCM, fetchMock as never);
    expect(r).toEqual({ ok: true, id: "projects/rc/messages/1" });
    const [authUrl, authInit] = fetchMock.mock.calls[0]!;
    expect(authUrl).toBe("https://oauth2.googleapis.com/token");
    const jwt = new URLSearchParams(String(authInit!.body)).get("assertion")!;
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(fromB64url(c!).toString())).toMatchObject({ iss: FCM["FCM_CLIENT_EMAIL"], scope: "https://www.googleapis.com/auth/firebase.messaging" });
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", rsa.publicKey, fromB64url(s!), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    const [sendUrl, sendInit] = fetchMock.mock.calls.at(-1)!;
    expect(sendUrl).toBe("https://fcm.googleapis.com/v1/projects/rc/messages:send");
    expect(JSON.parse(String(sendInit!.body)).message).toMatchObject({ token: "android-token-abcdefghijklmnopqrstuvwxyz", data: { url: "/family" } });
  });
  it("reports an uninstalled app's token as dead", async () => {
    const gone = vi.fn(async (url: string) => String(url).includes("oauth2")
      ? new Response(JSON.stringify({ access_token: "ya29.test" }), { status: 200 })
      : new Response(JSON.stringify({ error: { status: "NOT_FOUND", message: "Requested entity was not found.", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 }));
    expect(await sendFcm("t".repeat(30), pushMessage("refund", "family")!, FCM, gone as never)).toMatchObject({ ok: false, deadToken: true });
  });
  it("is skipped when Firebase isn't configured", async () => {
    expect(await sendFcm("t".repeat(30), pushMessage("refund", "family")!, {}, fetchMock as never)).toMatchObject({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("iPhone (APNs)", () => {
  it("signs an ES256 token and posts an alert to the device", async () => {
    let seen: { origin: string; path: string; headers: Record<string, string>; body: string } | null = null;
    const send: ApnsSender = async (origin, path, headers, body) => { seen = { origin, path, headers, body }; return { status: 200, body: "", apnsId: "A1" }; };
    expect(await sendApns("ab12cd34", pushMessage("concern_new", "staff")!, { ...APNS, APNS_ENV: "development" }, send)).toEqual({ ok: true, id: "A1" });
    expect(seen!.origin).toBe("https://api.sandbox.push.apple.com");
    expect(seen!.path).toBe("/3/device/ab12cd34");
    expect(seen!.headers["apns-topic"]).toBe("in.ramacares.app");
    const [h, c, s] = seen!.headers["authorization"]!.replace("bearer ", "").split(".");
    expect(JSON.parse(fromB64url(h!).toString())).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, ec.publicKey, fromB64url(s!), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    expect(JSON.parse(seen!.body)).toMatchObject({ aps: { alert: { title: "New concern raised" } }, url: "/incidents" });
  });
  it("treats 410 Unregistered as a dead token", async () => {
    const send: ApnsSender = async () => ({ status: 410, body: JSON.stringify({ reason: "Unregistered" }) });
    expect(await sendApns("ab12cd34", pushMessage("refund", "family")!, APNS, send)).toMatchObject({ ok: false, deadToken: true });
  });
});

describe("devices and delivery", () => {
  it("links a phone to whoever signed in last, and forgets it on sign-out", async () => {
    await registerDevice("shared-phone-token-0000000000", "android", { familyPhone: "+919000000020" });
    await registerDevice("shared-phone-token-0000000000", "android", { staffUserId: STAFF });
    expect(await sql(`select staff_user_id, family_phone from push_devices where token = 'shared-phone-token-0000000000'`)).toEqual([{ staff_user_id: STAFF, family_phone: null }]);
    await unregisterDevice("shared-phone-token-0000000000");
    expect(await sql(`select 1 from push_devices`)).toHaveLength(0);
  });
  it("pushes staff alerts to staff phones, logs them, and removes dead tokens", async () => {
    for (const [k, v] of Object.entries(FCM)) vi.stubEnv(k, v);
    await registerDevice("staff-phone-live-000000000000", "android", { staffUserId: STAFF });
    await registerDevice("staff-phone-dead-000000000000", "android", { staffUserId: STAFF });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "ya29.test" }), { status: 200 });
      const dead = String(init!.body).includes("dead");
      return dead
        ? new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 })
        : new Response(JSON.stringify({ name: "projects/rc/messages/2" }), { status: 200 });
    }));
    await pushToStaff("enquiry_new");
    const logged = await sql(`select status, subject from notifications where channel = 'push' order by status`);
    expect(logged).toEqual([{ status: "failed", subject: "New enquiry" }, { status: "sent", subject: "New enquiry" }]);
    expect((await sql(`select token from push_devices`)).map((r) => r["token"])).toEqual(["staff-phone-live-000000000000"]);
  });
  it("family pushes go only to the phones passed in", async () => {
    for (const [k, v] of Object.entries(FCM)) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", fetchMock);
    await registerDevice("family-phone-a-00000000000000", "android", { familyPhone: "+919000000031" });
    await registerDevice("family-phone-b-00000000000000", "android", { familyPhone: "+919000000032" });
    await pushToFamily("daily_report", ["+919000000031"], null);
    const sends = fetchMock.mock.calls.filter(([u]) => String(u).includes("fcm.googleapis"));
    expect(sends.map(([, i]) => JSON.parse(String(i!.body)).message.token)).toEqual(["family-phone-a-00000000000000"]);
  });
  it("without push keys, staff alerts send no pushes and touch no devices", async () => {
    vi.stubGlobal("fetch", fetchMock);
    const before = (await sql(`select count(*)::int n from notifications where channel = 'push'`))[0]!["n"];
    await notifyStaff("enquiry_new", { subject: "New enquiry", body: "x" });
    expect((await sql(`select count(*)::int n from notifications where channel = 'push'`))[0]!["n"]).toBe(before);
  });
});
