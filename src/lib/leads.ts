// Lead (enquiry) stages and rules, shared by the Enquiries page and the server.

export const LEAD_STATUSES = ["new", "contacted", "follow_up", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_LABELS: Record<LeadStatus, string> = {
  new: "New", contacted: "Contacted", follow_up: "Follow-up", converted: "Converted", lost: "Lost",
};
/** Open leads still need work; converted and lost are outcomes. */
export const OPEN_LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "follow_up"];

export const LOST_REASONS = [
  "Price too high", "Chose another provider", "No longer needed", "Outside our service area",
  "Patient passed away", "No response after follow-ups", "Other",
] as const;
export type LostReason = (typeof LOST_REASONS)[number];

/** India date (YYYY-MM-DD) for "today", so follow-ups fall due on the right day in Hyderabad. */
export const todayIST = (now: Date = new Date()) =>
  new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** An open lead whose follow-up date is today or earlier. */
export const followUpDue = (l: { status: LeadStatus; follow_up_on: string | null }, today: string = todayIST()) =>
  OPEN_LEAD_STATUSES.includes(l.status) && !!l.follow_up_on && l.follow_up_on <= today;

/** Why a status change can't be saved, or null. Converting happens by creating the patient record. */
export function leadStatusBlockReason(next: LeadStatus, lostReason: string, followUpOn: string | null): string | null {
  if (next === "converted") return "Use “Create patient record” to convert a lead.";
  if (next === "lost" && !lostReason.trim()) return "Choose why the lead was lost.";
  if (next === "follow_up" && !followUpOn) return "Pick a follow-up date.";
  return null;
}
