import { z } from "zod";

export const AUDIT_ACTIONS = [
  "staff.sign_in", "staff.sign_in_failed", "staff.sign_out", "staff.created", "staff.updated", "staff.password_reset",
  "caregiver.created", "caregiver.status_changed", "patient.created", "patient.intake_saved", "patient.tier_changed", "patient.assignment_changed",
  "patient.journey_advanced", "patient.nurse_visit", "shift.created", "incident.created", "incident.status_changed",
  "complaint.created", "complaint.status_changed", "family.access_granted", "family.access_removed", "enquiry.status_changed",
  "whatsapp.reply_sent", "whatsapp.handled",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const ACTION_LABELS: Record<AuditAction, string> = {
  "staff.sign_in": "Staff signed in", "staff.sign_in_failed": "Sign-in failed", "staff.sign_out": "Staff signed out",
  "staff.created": "Staff login created", "staff.updated": "Staff login changed", "staff.password_reset": "Password reset",
  "caregiver.created": "Caregiver added", "caregiver.status_changed": "Caregiver status changed", "patient.created": "Patient added", "patient.intake_saved": "Patient intake saved",
  "patient.tier_changed": "Care tier changed", "patient.assignment_changed": "Caregiver assignment changed",
  "patient.journey_advanced": "Patient journey advanced", "patient.nurse_visit": "Nurse visit recorded", "shift.created": "Daily care log added",
  "incident.created": "Incident reported", "incident.status_changed": "Incident status changed", "complaint.created": "Complaint logged",
  "complaint.status_changed": "Complaint status changed", "family.access_granted": "Family access granted or updated",
  "family.access_removed": "Family access removed", "enquiry.status_changed": "Enquiry status changed",
  "whatsapp.reply_sent": "WhatsApp reply sent", "whatsapp.handled": "WhatsApp conversation marked handled",
};
export const AUDIT_CATEGORIES = ["sign-in", "staff", "care"] as const;
export function auditCategory(action: AuditAction): (typeof AUDIT_CATEGORIES)[number] {
  if (["staff.sign_in", "staff.sign_in_failed", "staff.sign_out"].includes(action)) return "sign-in";
  return action.startsWith("staff.") ? "staff" : "care";
}

// Only field names and fixed reason codes: never passwords, SMS codes, tokens, patient notes or contact values.
export const auditDetailsSchema = z.object({
  fields: z.array(z.enum(["name", "role", "phone", "active", "cadre", "languages", "status", "tier", "caregiver", "backup", "journey_step", "last_nurse_visit", "acknowledged", "resolved", "relationship", "intake"])).max(16).optional(),
  reason: z.enum(["invalid_credentials", "locked", "wrong_code", "expired_code", "sms_unavailable"]).optional(),
  method: z.enum(["password", "trusted_device", "sms"]).optional(),
}).strict();
export type AuditDetails = z.infer<typeof auditDetailsSchema>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const parsed = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === s;
}, "Enter a valid date");
export const auditFilterSchema = z.object({
  actorId: z.string().uuid().optional(), category: z.enum(AUDIT_CATEGORIES).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(), outcome: z.enum(["success", "failure"]).optional(),
  from: date.optional(), to: date.optional(),
  cursor: z.object({ at: z.string().datetime({ offset: true }), id: z.string().uuid() }).optional(),
}).refine((d) => !d.from || !d.to || d.from <= d.to, "Start date must be before end date");
export type AuditFilters = z.infer<typeof auditFilterSchema>;
export type AuditRow = {
  id: string; at: string; actorId: string | null; actorName: string | null; actorEmail: string | null;
  action: AuditAction; category: string; outcome: "success" | "failure"; targetType: string;
  targetId: string | null; details: AuditDetails; loginKey: string | null;
};
export type AuditPage = { enabled: boolean; rows: AuditRow[]; next: AuditFilters["cursor"]; actors: { id: string; name: string }[] };