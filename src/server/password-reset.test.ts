// @vitest-environment node
// Staff "Forgot password?" (ADR-032) on real PostgreSQL (in-memory) with every migration applied.
// Email (Resend) is faked: the reset link is read from the captured request.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const state = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("./db", () => ({ query: async (sql: string, params: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(sql, params)).rows }));

import { checkResetLink, completePasswordReset, requestPasswordReset } from "./password-reset";
import { hashPassword, verifyPassword } from "./password";

const sql = async (t: string, p: unknown[] = []) => (await state.db!.query<Record<string, unknown>>(t, p)).rows;
const USER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ id: "email-1" }), { status: 200 }));
const lastLink = () => {
  const body = JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body)) as { to: string[]; text: string; subject: string };
  return { ...body, token: /token=([A-Za-z0-9_-]+)/.exec(body.text)![1]! };
};
const audit = async () => (await sql(`select action, outcome, details from audit_events order by occurred_at, id`)).map((r) => [r["action"], r["outcome"], (r["details"] as { reason?: string }).reason ?? null]);

beforeAll(async () => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("APP_BASE_URL", "https://ramacares.in");
  vi.stubEnv("STAFF_AUDIT_ENABLED", "true");
  vi.stubGlobal("fetch", fetchMock);
  state.db = new PGlite();
  for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await state.db.exec(readFileSync(`db/migrations/${f}`, "utf8").replace("create extension if not exists pgcrypto;", ""));
  }
  await sql(`insert into staff_users (id, name, email, role, password_hash, phone, failed_attempts, locked_until)
             values ($1, 'Test Nurse', 'nurse@example.test', 'staff', $2, '+919000000050', 5, now() + interval '10 minutes')`, [USER, await hashPassword("old-password-123")]);
}, 30000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(() => { fetchMock.mockClear(); });

describe("forgot password", () => {
  it("gives the same answer for an unknown email, sends nothing, and records the attempt", async () => {
    expect(await requestPasswordReset("nobody@example.test")).toEqual({ status: "sent" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await sql(`select 1 from staff_password_resets`)).toHaveLength(0);
    expect((await audit()).at(-1)).toEqual(["staff.password_reset_requested", "failure", "unknown_email"]);
  });

  it("emails a single-use link to the login's own address", async () => {
    expect(await requestPasswordReset("  Nurse@Example.test ")).toEqual({ status: "sent" });
    const mail = lastLink();
    expect(mail.to).toEqual(["nurse@example.test"]);
    expect(mail.subject).toBe("Reset your Rama Cares staff password");
    expect(mail.text).toContain("https://ramacares.in/reset-password?token=");
    // Only the hash is stored, never the token itself.
    const [row] = await sql(`select token_hash from staff_password_resets`);
    expect(row!["token_hash"]).not.toBe(mail.token);
    expect(await checkResetLink(mail.token)).toEqual({ valid: true, emailHint: "nu•••@example.test" });
  });

  it("a newer link cancels the older one; at most 3 links an hour", async () => {
    await requestPasswordReset("nurse@example.test"); // 2nd this hour (1st was the test above)
    const first = lastLink().token;
    await requestPasswordReset("nurse@example.test"); // 3rd
    const second = lastLink().token;
    expect(await checkResetLink(first)).toEqual({ valid: false });
    expect((await checkResetLink(second)).valid).toBe(true);
    fetchMock.mockClear();
    await requestPasswordReset("nurse@example.test"); // 4th → refused quietly
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await audit()).at(-1)).toEqual(["staff.password_reset_requested", "failure", "rate_limited"]);
  });

  it("refuses a short password, then changes it, unlocks the login and signs out everywhere", async () => {
    await sql(`delete from staff_password_resets`);
    await requestPasswordReset("nurse@example.test");
    const token = lastLink().token;
    await sql(`insert into staff_sessions (token_hash, user_id, expires_at) values ('s1', $1, now() + interval '1 day')`, [USER]);
    await sql(`insert into staff_trusted_devices (token_hash, user_id, expires_at) values ('d1', $1, now() + interval '1 day')`, [USER]);

    expect(await completePasswordReset(token, "short")).toMatchObject({ ok: false });
    expect(await completePasswordReset(token, "brand-new-password-9")).toEqual({ ok: true });

    const [u] = await sql(`select password_hash, failed_attempts, locked_until from staff_users where id = $1`, [USER]);
    expect(await verifyPassword("brand-new-password-9", String(u!["password_hash"]))).toBe(true);
    expect(await verifyPassword("old-password-123", String(u!["password_hash"]))).toBe(false);
    expect([u!["failed_attempts"], u!["locked_until"]]).toEqual([0, null]);
    expect(await sql(`select 1 from staff_sessions where user_id = $1`, [USER])).toHaveLength(0);
    expect(await sql(`select 1 from staff_trusted_devices where user_id = $1`, [USER])).toHaveLength(0); // SMS needed next time
    expect((await audit()).at(-1)).toEqual(["staff.password_reset_self", "success", null]);

    // The link works once.
    expect(await completePasswordReset(token, "another-password-77")).toMatchObject({ ok: false });
    expect(await checkResetLink(token)).toEqual({ valid: false });
  });

  it("an expired link doesn't work, and a turned-off login gets no link", async () => {
    await sql(`delete from staff_password_resets`);
    await requestPasswordReset("nurse@example.test");
    const token = lastLink().token;
    await sql(`update staff_password_resets set expires_at = now() - interval '1 minute'`);
    expect(await checkResetLink(token)).toEqual({ valid: false });
    expect(await completePasswordReset(token, "brand-new-password-10")).toMatchObject({ ok: false });

    await sql(`update staff_users set active = false where id = $1`, [USER]);
    fetchMock.mockClear();
    await requestPasswordReset("nurse@example.test");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
