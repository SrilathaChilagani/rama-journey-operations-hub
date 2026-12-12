import { z } from "zod";

export const AUDIT_ACTIONS = [
  "staff.sign_in", "staff.sign_in_failed", "staff.sign_out", "staff.created", "staff.updated", "staff.password_reset",
  "staff.password_reset_requested", "staff.password_reset_self",
  "caregiver.created", "caregiver.status_changed", "patient.created", "patient.intake_saved", "patient.tier_changed", "patient.assignment_changed",
  "patient.journey_advanced", "patient.nurse_visit", "shift.created", "incident.created", "incident.status_changed",
  "complaint.created", "complaint.status_changed", "family.access_granted", "family.access_removed", "enquiry.status_changed",
  "whatsapp.reply_sent", "whatsapp.handled",
  "patient.details_updated", "enquiry.note_added", "enquiry.follow_up_set", "care_note.created", "care_note.task_done",
  "care_plan.saved", "care_plan.sent", "care_plan.accepted", "care_plan.declined", "care_plan.revised",
  "price_list.saved", "care_plan.settled", "care_plan.settlement_voided", "payment.received", "payment.refund", "payment.reversed", "invoice.issued", "invoice.cancelled", "invoice.reminder_sent", "invoice.pause_notice_sent", "patient.billing_hold",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const ACTION_LABELS: Record<AuditAction, string> = {
  "staff.sign_in": "Staff signed in", "staff.sign_in_failed": "Sign-in failed", "staff.sign_out": "Staff signed out",
  "staff.created": "Staff login created", "staff.updated": "Staff login changed", "staff.password_reset": "Password reset",
  "staff.password_reset_requested": "Password reset link requested", "staff.password_reset_self": "Password changed with a reset link",
  "caregiver.created": "Caregiver added", "caregiver.status_changed": "Caregiver status changed", "patient.created": "Patient added", "patient.intake_saved": "Patient intake saved",
  "patient.tier_changed": "Care tier changed", "patient.assignment_changed": "Caregiver assignment changed",
  "patient.journey_advanced": "Patient journey advanced", "patient.nurse_visit": "Nurse visit recorded", "shift.created": "Daily care log added",
  "incident.created": "Incident reported", "incident.status_changed": "Incident status changed", "complaint.created": "Complaint logged",
  "complaint.status_changed": "Complaint status changed", "family.access_granted": "Family access granted or updated",
  "family.access_removed": "Family access removed", "enquiry.status_changed": "Enquiry status changed",
  "whatsapp.reply_sent": "WhatsApp reply sent", "whatsapp.handled": "WhatsApp conversation marked handled",
  "patient.details_updated": "Patient details edited", "enquiry.note_added": "Lead note added", "enquiry.follow_up_set": "Lead follow-up date set",
  "care_note.created": "Handover / note / task added", "care_note.task_done": "Task marked done",
  "care_plan.saved": "Care plan & quote saved", "care_plan.sent": "Care plan & quote sent to family", "care_plan.accepted": "Care plan & quote accepted",
  "care_plan.declined": "Care plan & quote declined", "care_plan.revised": "Care plan revision started",
  "price_list.saved": "Price list item saved", "care_plan.settled": "Package ended early — settlement recorded",
  "care_plan.settlement_voided": "Settlement voided (to be re-issued)", "payment.received": "Payment received recorded", "payment.refund": "Refund recorded",
  "payment.reversed": "Payment entry reversed", "invoice.issued": "Invoice issued", "invoice.cancelled": "Invoice cancelled",
  "invoice.reminder_sent": "Payment reminder sent by staff", "invoice.pause_notice_sent": "48-hour pause notice sent", "patient.billing_hold": "Payment reminders held or resumed",
};
export const AUDIT_CATEGORIES = ["sign-in", "staff", "care"] as const;
export function auditCategory(action: AuditAction): (typeof AUDIT_CATEGORIES)[number] {
  if (["staff.sign_in", "staff.sign_in_failed", "staff.sign_out", "staff.password_reset_requested", "staff.password_reset_self"].includes(action)) return "sign-in";
  return action.startsWith("staff.") ? "staff" : "care";
}

// Only field names and fixed reason codes: never passwords, SMS codes, tokens, patient notes or contact values.
export const auditDetailsSchema = z.object({
  fields: z.array(z.enum(["name", "role", "phone", "active", "cadre", "languages", "status", "tier", "caregiver", "backup", "journey_step", "last_nurse_visit", "acknowledged", "resolved", "relationship", "intake", "age", "condition", "guardian", "guardian_phone", "service_line", "follow_up", "lost_reason", "handover", "note", "task", "care_plan", "price"])).max(16).optional(),
  reason: z.enum(["invalid_credentials", "locked", "wrong_code", "expired_code", "sms_unavailable", "unknown_email", "rate_limited", "email_unavailable", "caregiver_left", "family_request", "tier_change", "care_closed", "reassigned", "other"]).optional(),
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