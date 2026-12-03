// Business rules taken from the Rama Cares SOP.
export type Tier = "T1" | "T2" | "T3" | "T4";
export type Cadre = "Care Companion" | "Certified Caregiver" | "Senior Caregiver" | "Registered Nurse";
export type Severity = "Red" | "Amber" | "Green";
export type CaregiverStatus = "Training" | "Bench" | "Deployed" | "Left";

export const TIERS: Record<Tier, { name: string; staff: string; supervision: string; cycleDays: number }> = {
  T1: { name: "Companion", staff: "Care Companion", supervision: "Nurse visit monthly", cycleDays: 30 },
  T2: { name: "Personal care", staff: "Certified Caregiver", supervision: "Nurse visit fortnightly", cycleDays: 14 },
  T3: { name: "Skilled support", staff: "Senior Caregiver or nurse", supervision: "Nurse visit weekly", cycleDays: 7 },
  T4: { name: "Nursing", staff: "Registered Nurse", supervision: "Nurse lead + doctor on call", cycleDays: 7 },
};

export const CADRE_TIERS: Record<Cadre, Tier[]> = {
  "Care Companion": ["T1"],
  "Certified Caregiver": ["T1", "T2"],
  "Senior Caregiver": ["T1", "T2", "T3"],
  "Registered Nurse": ["T1", "T2", "T3", "T4"],
};

export const JOURNEY = [
  { step: 1, name: "Enquiry", owner: "Client Advisor" },
  { step: 2, name: "Home assessment", owner: "Care Manager" },
  { step: 3, name: "Care plan & quote", owner: "Care Manager, Advisor" },
  { step: 4, name: "Match & introduce", owner: "Rostering desk" },
  { step: 5, name: "Care starts", owner: "Caregiver / nurse" },
  { step: 6, name: "48-hour review", owner: "Care Manager" },
  { step: 7, name: "Ongoing care", owner: "Care Manager" },
  { step: 8, name: "Closure", owner: "Care Manager" },
] as const;

export const SEVERITY: Record<Severity, { action: string; response: string }> = {
  Red: { action: "Call 108, then family, then Care Manager. Stay with patient.", response: "Care Manager on phone at once; Clinical Head informed; guardian updated every 30 min." },
  Amber: { action: "Call Care Manager within 15 minutes. Do not act beyond instructions.", response: "Nurse advises by phone or visits within hours; family and doctor informed." },
  Green: { action: "Note in the log and mention in the daily report.", response: "Care Manager reviews at next routine contact." },
};

/** Step 8 "Closure": care has ended. No daily logs or nurse visits, no family WhatsApp updates, and the
 *  caregiver + backup are released so they show as available. History (logs, incidents) is kept. */
export const CLOSURE_STEP = 8;
export const careClosed = (journeyStep: number) => journeyStep >= CLOSURE_STEP;

/** Step 2 is the control point: no assignment without a completed assessment and a set tier. */
export function canAssignCaregiver(p: { journeyStep: number; tier: Tier | null }): boolean {
  return p.journeyStep >= 3 && p.tier !== null;
}

/** Why a caregiver is being replaced — recorded on the assignment history. */
export const REASSIGN_REASONS = {
  caregiver_left: "Caregiver has left",
  family_request: "Family asked for a change",
  other: "Other reason",
} as const;
export type ReassignReason = keyof typeof REASSIGN_REASONS;

type RosterCaregiver = { id: string; name: string; cadre: Cadre; status: CaregiverStatus };
type RosterPatient = { id: string; journeyStep: number; caregiverId: string | null; backupId: string | null };

/** Caregivers who can take this role for this patient: qualified for the tier, not left, not the
 *  patient's other assignee. `load` = active patients they already cover; least busy first. */
export function availableCaregivers<C extends RosterCaregiver>(
  caregivers: C[], patients: RosterPatient[], p: RosterPatient & { tier: Tier | null }, role: "caregiver" | "backup",
): (C & { load: number })[] {
  if (!p.tier) return [];
  const other = role === "caregiver" ? p.backupId : p.caregiverId;
  const current = role === "caregiver" ? p.caregiverId : p.backupId;
  const load = (id: string) => patients.filter((x) => x.id !== p.id && !careClosed(x.journeyStep) && (x.caregiverId === id || x.backupId === id)).length;
  return caregivers
    .filter((c) => c.status !== "Left" && c.id !== other && c.id !== current && cadreQualifies(c.cadre, p.tier!))
    .map((c) => ({ ...c, load: load(c.id) }))
    .sort((a, b) => a.load - b.load || a.name.localeCompare(b.name));
}

/** Status a caregiver should have after assignments change: on a live placement → Deployed;
 *  no placements left → back to Bench (Training and Left are kept as they are). */
export function rosterStatus(current: CaregiverStatus, activePlacements: number): CaregiverStatus {
  if (current === "Left") return "Left";
  if (activePlacements > 0) return "Deployed";
  return current === "Deployed" ? "Bench" : current;
}

/** Patients in active care (care started, not closed) with no main caregiver need reassigning now. */
export const needsCaregiver = (p: { journeyStep: number; caregiverId: string | null }) =>
  p.journeyStep >= 5 && !careClosed(p.journeyStep) && !p.caregiverId;

/** A caregiver may only work tiers their cadre is qualified for. */
export function cadreQualifies(cadre: Cadre, tier: Tier): boolean {
  return CADRE_TIERS[cadre].includes(tier);
}

const DAY = 86_400_000;
/** First nurse visit within 48h of start, then on the tier cycle. */
export function nextNurseVisitDue(tier: Tier, careStart: string, lastVisit: string | null): Date {
  if (!lastVisit) return new Date(new Date(careStart).getTime() + 2 * DAY);
  return new Date(new Date(lastVisit).getTime() + TIERS[tier].cycleDays * DAY);
}

/** Complaints: acknowledge within 2 hours, resolve or plan within 48 hours. */
export function complaintDeadlines(received: string) {
  const t = new Date(received).getTime();
  return { acknowledgeBy: new Date(t + 2 * 3_600_000), resolveBy: new Date(t + 48 * 3_600_000) };
}

/** Why a patient can't move to the next journey step, or null if they can. Same rule in UI and server. */
export function advanceBlockReason(p: { journeyStep: number; tier: Tier | null; caregiverId: string | null; carePlanAccepted: boolean }): string | null {
  if (p.journeyStep >= 8) return "The care journey is already closed.";
  if (p.journeyStep === 2 && !p.tier) return "A nurse must set the tier at the home assessment first.";
  if (p.journeyStep === 3 && !p.carePlanAccepted) return "Record the family's acceptance of the care plan and quote first.";
  if (p.journeyStep === 4 && !p.caregiverId) return "Assign a caregiver before care starts.";
  return null;
}

/** Why this caregiver can't be placed with this patient, or null if they can. */
export function assignmentBlockReason(
  p: { journeyStep: number; tier: Tier | null; caregiverId: string | null },
  c: { id: string; cadre: Cadre; status?: CaregiverStatus },
  role: "caregiver" | "backup",
): string | null {
  if (careClosed(p.journeyStep)) return "Care has closed for this patient.";
  if (!canAssignCaregiver(p)) return "Complete the home assessment and set a tier before assigning anyone.";
  if (c.status === "Left") return "That caregiver has left Rama Cares and can't be assigned.";
  if (!cadreQualifies(c.cadre, p.tier!)) return `A ${c.cadre} is not qualified for ${p.tier}.`;
  if (role === "backup" && c.id === p.caregiverId) return "The backup must be a different person from the main caregiver.";
  return null;
}

// ---------- Family-facing request status ----------
export type FamilyStepState = "done" | "current" | "upcoming";
export type FamilyNextAction = { who: "Rama Cares" | "You"; text: string };

const FAMILY_NEXT: Record<number, FamilyNextAction[]> = {
  1: [{ who: "Rama Cares", text: "A care advisor calls you to understand your needs." },
      { who: "You", text: "Keep your phone handy and share a good time for a home assessment." }],
  2: [{ who: "Rama Cares", text: "A registered nurse visits the home to assess care needs." },
      { who: "You", text: "Have recent prescriptions and doctor's notes ready for the nurse." }],
  3: [{ who: "Rama Cares", text: "We prepare the written care plan and quote." },
      { who: "You", text: "Review the plan and quote, and tell us if anything should change." }],
  4: [{ who: "Rama Cares", text: "We match a caregiver qualified for the assessed care level and introduce them." },
      { who: "You", text: "Meet the caregiver and confirm the start date." }],
  5: [{ who: "Rama Cares", text: "The nurse makes the first supervision visit within 48 hours of care starting." },
      { who: "You", text: "Read the daily care reports and tell us if anything worries you." }],
  6: [{ who: "Rama Cares", text: "The care manager reviews the first 48 hours with you." },
      { who: "You", text: "Share honest feedback so the care plan can be adjusted." }],
  7: [{ who: "Rama Cares", text: "Daily reports continue and the nurse visits on the agreed schedule." },
      { who: "You", text: "Raise any concern from this page — we acknowledge it within 24 hours." }],
  8: [{ who: "Rama Cares", text: "Care has been closed. We're here if you need us again." }],
};

/** Every journey step with done/current/upcoming state, plus who does what next. */
export function familyRequestStatus(journeyStep: number) {
  const current = Math.min(Math.max(Math.round(journeyStep), 1), JOURNEY.length);
  const steps = JOURNEY.map((j) => ({
    step: j.step,
    name: j.name,
    state: (j.step < current ? "done" : j.step === current ? "current" : "upcoming") as FamilyStepState,
  }));
  return { current, steps, next: FAMILY_NEXT[current] ?? [] };
}
