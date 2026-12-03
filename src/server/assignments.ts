// Keeps caregiver_assignments (who cared for whom, when, why it ended) and caregiver roster status
// in step with patients.caregiver_id / backup_id. Call after every change to those columns.
import { CLOSURE_STEP, rosterStatus, type CaregiverStatus } from "@/lib/care-rules";
import { auditedQuery } from "./audit";
import type { Staff } from "./auth";
import { query } from "./db";

export type EndReason = "caregiver_left" | "family_request" | "tier_change" | "care_closed" | "reassigned" | "other";
type Role = "caregiver" | "backup";

export async function syncAssignments(patientId: string, actor: Staff, reason: EndReason = "reassigned", note = ""): Promise<void> {
  const [p] = await query<{ caregiver_id: string | null; backup_id: string | null }>(
    `select caregiver_id, backup_id from patients where id = $1`, [patientId]);
  if (!p) return;
  const want: Record<Role, string | null> = { caregiver: p.caregiver_id, backup: p.backup_id };
  const open = await query<{ id: string; caregiver_id: string; role: Role }>(
    `select id, caregiver_id, role from caregiver_assignments where patient_id = $1 and ended_at is null`, [patientId]);
  const touched = new Set<string>();
  for (const a of open) {
    if (want[a.role] === a.caregiver_id) continue;
    await query(`update caregiver_assignments set ended_at = now(), end_reason = $2, note = $3 where id = $1`, [a.id, reason, note.slice(0, 500)]);
    touched.add(a.caregiver_id);
  }
  for (const role of ["caregiver", "backup"] as const) {
    const cid = want[role];
    if (!cid || open.some((a) => a.role === role && a.caregiver_id === cid)) continue;
    await query(`insert into caregiver_assignments (patient_id, caregiver_id, role, created_by) values ($1, $2, $3, $4)`, [patientId, cid, role, actor.id]);
    touched.add(cid);
  }
  await refreshRosterStatus([...touched], actor);
}

/** Deployed while they are the main caregiver for a patient in active care; otherwise back to Bench. */
export async function refreshRosterStatus(caregiverIds: string[], actor: Staff): Promise<void> {
  for (const id of caregiverIds) {
    const [c] = await query<{ status: CaregiverStatus; placements: number }>(
      `select c.status, (select count(*)::int from patients p where p.caregiver_id = c.id and p.journey_step < $2) as placements
         from caregivers c where c.id = $1`, [id, CLOSURE_STEP]);
    if (!c) continue;
    const next = rosterStatus(c.status, Number(c.placements));
    if (next === c.status) continue;
    await auditedQuery(`update caregivers set status = $2 where id = $1 returning id`, [id, next],
      { actor, action: "caregiver.status_changed", targetType: "caregiver", details: { fields: ["status"] } });
  }
}
