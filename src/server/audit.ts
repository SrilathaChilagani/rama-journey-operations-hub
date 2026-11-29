import { createHash } from "node:crypto";
import { auditCategory, auditDetailsSchema, auditFilterSchema, type AuditAction, type AuditDetails, type AuditFilters, type AuditPage, type AuditRow } from "@/lib/audit";
import { Refusal } from "@/lib/errors";
import { requireStaff, type Staff } from "./auth";
import { query } from "./db";

type Event = { actor: Staff | null; action: AuditAction; targetType: string; targetId?: string; outcome?: "success" | "failure"; details?: AuditDetails; loginKey?: string };
export const loginFingerprint = (email: string) => createHash("sha256").update(`rama-audit:${email.trim().toLowerCase()}`).digest("hex");
// Explicit rollout switch avoids breaking existing Vercel sign-ins before migration 007 is applied.
// Once enabled, audit failures never silently fall back to unaudited writes.
function auditEnabled() { return process.env["STAFF_AUDIT_ENABLED"] === "true"; }

function eventParams(event: Event) {
  return [event.actor?.id ?? null, event.action, auditCategory(event.action), event.outcome ?? "success", event.targetType,
    event.targetId ?? null, JSON.stringify(auditDetailsSchema.parse(event.details ?? {})), event.loginKey ?? null];
}

export async function recordAudit(event: Event): Promise<void> {
  if (!auditEnabled()) return;
  await query(`insert into public.audit_events (actor_id, action, category, outcome, target_type, target_id, details, login_key)
    values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`, eventParams(event));
}

// One statement/transaction: if recording fails, the change rolls back; no event for a missing target.
// Callers supply fixed SQL ending in RETURNING id (or user_id AS id for session changes).
export async function auditedQuery<T = { id: string }>(statement: string, params: unknown[], event: Event): Promise<T[]> {
  if (!auditEnabled()) return query<T>(statement, params);
  const p = (n: number) => `$${params.length + n}`;
  return query<T>(`with changed as (${statement}), recorded as (
    insert into public.audit_events (actor_id, action, category, outcome, target_type, target_id, details, login_key)
    select ${p(1)}::uuid, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, coalesce(${p(6)}::uuid, changed.id), ${p(7)}::jsonb, ${p(8)}
    from changed returning id
  ) select changed.* from changed`, [...params, ...eventParams(event)]);
}

export async function requireAuditAdmin(): Promise<Staff> {
  const actor = await requireStaff();
  if (actor.role !== "admin") throw new Refusal("Only admins can review the audit log");
  return actor;
}

export async function readAudit(raw: AuditFilters): Promise<AuditPage> {
  await requireAuditAdmin();
  const filters = auditFilterSchema.parse(raw);
  if (!auditEnabled()) return { enabled: false, rows: [], next: undefined, actors: [] };
  const conditions: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => { params.push(value); conditions.push(sql.replace("?", `$${params.length}`)); };
  if (filters.actorId) add("a.actor_id = ?::uuid", filters.actorId);
  if (filters.category) add("a.category = ?", filters.category);
  if (filters.action) add("a.action = ?", filters.action);
  if (filters.outcome) add("a.outcome = ?", filters.outcome);
  // Both calendar boundaries are India time, end date inclusive.
  if (filters.from) add("a.occurred_at >= (?::date::timestamp at time zone 'Asia/Kolkata')", filters.from);
  if (filters.to) add("a.occurred_at < ((?::date + 1)::timestamp at time zone 'Asia/Kolkata')", filters.to);
  if (filters.cursor) {
    params.push(filters.cursor.at, filters.cursor.id);
    conditions.push(`(a.occurred_at, a.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
  }
  const rows = await query<AuditRow>(`select a.id, to_char(a.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
    a.actor_id as "actorId", u.name as "actorName", u.email as "actorEmail", a.action, a.category, a.outcome,
    a.target_type as "targetType", a.target_id as "targetId", a.details, a.login_key as "loginKey"
    from public.audit_events a left join staff_users u on u.id = a.actor_id
    ${conditions.length ? `where ${conditions.join(" and ")}` : ""}
    order by a.occurred_at desc, a.id desc limit 51`, params);
  const actors = await query<{ id: string; name: string }>(`select id, name from staff_users order by name limit 1000`);
  const page = rows.slice(0, 50);
  const last = page.at(-1);
  return { enabled: true, rows: page, next: rows.length > 50 && last ? { at: last.at, id: last.id } : undefined, actors };
}