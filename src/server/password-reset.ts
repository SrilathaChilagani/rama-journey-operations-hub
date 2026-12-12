// Staff "Forgot password?" (server only, ADR-032). An emailed, single-use link valid for 30 minutes.
// - The answer never says whether an email has a login (no account fishing).
// - At most 3 links per login per hour; a new link cancels older unused ones.
// - Only a SHA-256 of the token is stored. Using the link signs the person out everywhere and forgets
//   trusted devices, so staff with a phone on file still need the SMS code at the next sign-in.
import { createHash, randomBytes } from "node:crypto";
import { passwordProblem } from "@/lib/staff-rules";
import type { Message } from "@/lib/notify-messages";
import type { Staff } from "./auth";
import { auditedQuery, loginFingerprint, recordAudit } from "./audit";
import { query } from "./db";
import { baseUrl, sendEmail } from "./notify";
import { hashPassword } from "./password";
import { signOutEverywhere } from "./staff-admin";

export const RESET_MINUTES = 30;
export const MAX_RESETS_PER_HOUR = 3;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function resetEmail(email: string, link: string): Message {
  return {
    subject: "Reset your Rama Cares staff password",
    body: [
      `Someone asked to reset the password for the Rama Cares staff login ${email}.`,
      "",
      `To choose a new password, open this link within ${RESET_MINUTES} minutes (it works once):`,
      link,
      "",
      "If you didn't ask for this, ignore this email — your password stays the same.",
      "",
      "Rama Cares",
    ].join("\n"),
  };
}

/** Always resolves the same way, whether or not the email has a login. */
export async function requestPasswordReset(rawEmail: string): Promise<{ status: "sent" }> {
  const email = rawEmail.trim().toLowerCase();
  const [user] = await query<Staff>(`select id, email, name, role from staff_users where email = $1 and active`, [email]);
  if (!user) {
    await recordAudit({ actor: null, action: "staff.password_reset_requested", outcome: "failure", targetType: "staff", loginKey: loginFingerprint(email), details: { reason: "unknown_email" } });
    return { status: "sent" };
  }
  const [recent] = await query<{ n: number }>(
    `select count(*)::int as n from staff_password_resets where user_id = $1 and created_at > now() - interval '1 hour'`, [user.id]);
  if ((recent?.n ?? 0) >= MAX_RESETS_PER_HOUR) {
    await recordAudit({ actor: user, action: "staff.password_reset_requested", outcome: "failure", targetType: "staff", targetId: user.id, details: { reason: "rate_limited" } });
    return { status: "sent" };
  }
  const token = randomBytes(32).toString("base64url");
  // Expire (don't delete) older links: they must still count towards the hourly limit above.
  await query(`update staff_password_resets set expires_at = now() where user_id = $1 and used_at is null and expires_at > now()`, [user.id]);
  await query(
    `insert into staff_password_resets (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(mins => $3))`,
    [sha256(token), user.id, RESET_MINUTES],
  );
  const sent = await sendEmail(user.email, resetEmail(user.email, `${baseUrl()}/reset-password?token=${token}`));
  await recordAudit({
    actor: user, action: "staff.password_reset_requested", outcome: sent.ok ? "success" : "failure", targetType: "staff", targetId: user.id,
    ...(sent.ok ? {} : { details: { reason: "email_unavailable" as const } }),
  });
  return { status: "sent" };
}

type ResetRow = { reset_id: string; id: string; email: string; name: string; role: Staff["role"] };
async function liveReset(token: string): Promise<ResetRow | null> {
  const [row] = await query<ResetRow>(
    `select r.id as reset_id, u.id, u.email, u.name, u.role
       from staff_password_resets r join staff_users u on u.id = r.user_id
      where r.token_hash = $1 and r.used_at is null and r.expires_at > now() and u.active`,
    [sha256(token)],
  );
  return row ?? null;
}

/** For the reset page: is this link still usable? Shows only a masked email. */
export async function checkResetLink(token: string): Promise<{ valid: true; emailHint: string } | { valid: false }> {
  const r = await liveReset(token);
  if (!r) return { valid: false };
  const [name = "", domain = ""] = r.email.split("@");
  return { valid: true, emailHint: `${name.slice(0, 2)}${"•".repeat(Math.max(1, name.length - 2))}@${domain}` };
}

export type ResetResult = { ok: true } | { ok: false; error: string };

export async function completePasswordReset(token: string, password: string): Promise<ResetResult> {
  const problem = passwordProblem(password);
  if (problem) return { ok: false, error: problem };
  const r = await liveReset(token);
  if (!r) return { ok: false, error: "This link has expired or was already used. Ask for a new one from the sign-in page." };
  // Claim the link first, so two tabs can't both use it.
  const claimed = await query(`update staff_password_resets set used_at = now() where id = $1 and used_at is null returning id`, [r.reset_id]);
  if (!claimed.length) return { ok: false, error: "This link was already used. Ask for a new one from the sign-in page." };
  const actor: Staff = { id: r.id, email: r.email, name: r.name, role: r.role };
  await auditedQuery(
    `update staff_users set password_hash = $2, failed_attempts = 0, locked_until = null where id = $1 returning id`,
    [r.id, await hashPassword(password)],
    { actor, action: "staff.password_reset_self", targetType: "staff" },
  );
  await query(`update staff_password_resets set expires_at = now() where user_id = $1 and used_at is null and expires_at > now()`, [r.id]);
  await signOutEverywhere(r.id);
  return { ok: true };
}
