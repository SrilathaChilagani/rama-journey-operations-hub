import { z } from "zod";
import { CADRE_TIERS, canAssignCaregiver, complaintDeadlines, JOURNEY, nextNurseVisitDue, SEVERITY, TIERS } from "./care-rules";

export const REQUEST_SERVICES = ["After hospital stay", "Elderly care", "Rehabilitation", "Equipment & supplies"] as const;
export const SUPPORT_NEEDS = ["Companionship", "Personal hygiene", "Meals & daily routine", "Mobility support", "Medication reminders", "Skilled nursing", "Equipment support"] as const;
export const CONCERNS = ["Routine request", "Complaint", "Green incident", "Amber incident", "Red incident"] as const;

// Closed selections deliberately exclude free text, dates, identifiers and patient lookups.
export const sopRequestSchema = z.object({
  service: z.enum(REQUEST_SERVICES),
  needs: z.array(z.enum(SUPPORT_NEEDS)).min(1, "Select at least one care need.").max(SUPPORT_NEEDS.length),
  journeyStep: z.number().int().min(1).max(8),
  tier: z.enum(["T1", "T2", "T3", "T4"]).nullable(),
  concern: z.enum(CONCERNS),
  nonIdentifying: z.literal(true),
}).strict().superRefine((value, ctx) => {
  if (value.journeyStep < 3 && value.tier !== null) ctx.addIssue({ code: "custom", path: ["tier"], message: "A nurse-set tier is available only after assessment." });
});
export type SopRequest = z.infer<typeof sopRequestSchema>;
export const NEXT_ACTIONS = ["assessment", "care-plan", "match", "start", "review", "ongoing", "closure", "complaint", "Red", "Amber", "Green"] as const;
export type NextAction = (typeof NEXT_ACTIONS)[number];

export function nextActionFor(request: SopRequest): NextAction {
  if (request.concern === "Red incident") return "Red";
  if (request.concern === "Amber incident") return "Amber";
  if (request.concern === "Green incident") return "Green";
  if (request.concern === "Complaint") return "complaint";
  if (request.journeyStep === 8) return "closure";
  if (!canAssignCaregiver(request)) return "assessment";
  if (request.journeyStep === 3) return "care-plan";
  if (request.journeyStep === 4) return "match";
  if (request.journeyStep === 5) return "review";
  return "ongoing";
}

export function sopReference() {
  const epoch = "2000-01-01T00:00:00.000Z";
  const complaint = complaintDeadlines(epoch);
  const hours = (date: Date) => (date.getTime() - new Date(epoch).getTime()) / 3_600_000;
  return {
    journey: JOURNEY,
    tiers: TIERS,
    cadreQualifications: CADRE_TIERS,
    assignmentGate: "Complete home assessment and have a nurse-set tier before any caregiver assignment. Only qualified cadres may provide that tier of care.",
    firstNurseVisitHours: hours(nextNurseVisitDue("T1", epoch, null)),
    complaint: { acknowledgeHours: hours(complaint.acknowledgeBy), resolveOrPlanHours: hours(complaint.resolveBy) },
    escalation: SEVERITY,
    clinicalBoundary: "A nurse decides tiers and care plans. Do not diagnose, prescribe, provide treatment instructions, promise appointments or invent prices, salaries or headcounts.",
  };
}

export function actionDetails(action: NextAction): { title: string; owner: string; detail: string } {
  if (action === "Red" || action === "Amber" || action === "Green") return { title: `${action} escalation`, owner: "Care Manager", detail: `${SEVERITY[action].action} ${SEVERITY[action].response}` };
  if (action === "complaint") {
    const rule = sopReference().complaint;
    return { title: "Acknowledge and investigate the complaint", owner: "Care Manager", detail: `Acknowledge within ${rule.acknowledgeHours} hours of receipt; resolve or provide a plan within ${rule.resolveOrPlanHours} hours.` };
  }
  const actions = {
    assessment: { title: "Arrange the nurse-led home assessment", owner: JOURNEY[1].owner, detail: "Complete assessment and obtain the nurse-set tier before assigning a caregiver. Discuss the request with the Care Manager." },
    "care-plan": { title: "Review the care plan and written quote", owner: JOURNEY[2].owner, detail: "Confirm the nurse's care plan and written quote with the family before matching a qualified caregiver. Do not invent a price." },
    match: { title: "Confirm the qualified match and introduction", owner: JOURNEY[3].owner, detail: "Verify the nurse-set tier, cadre qualification and caregiver introduction before care starts. The assistant cannot confirm an assignment." },
    start: { title: "Confirm readiness for care to start", owner: JOURNEY[4].owner, detail: "Verify the agreed care plan and qualified caregiver assignment before starting care." },
    review: { title: "Arrange the first nurse review", owner: JOURNEY[5].owner, detail: `First nurse visit within ${sopReference().firstNurseVisitHours} hours of care start, then the assessed tier's supervision cycle.` },
    ongoing: { title: "Review ongoing care with the Care Manager", owner: JOURNEY[6].owner, detail: "Review daily reports and arrange nurse supervision on the assessed tier's cycle. Changes in clinical needs require nurse review." },
    closure: { title: "Review closure with the Care Manager", owner: JOURNEY[7].owner, detail: "The journey is closed. Ask the Care Manager to review any new service request; do not silently reopen or assign care." },
  };
  return actions[action];
}

export const modelRecommendationSchema = z.object({
  summary: z.string().min(1).max(700),
  steps: z.array(z.number().int().min(1).max(8)).min(1).max(8),
  nextAction: z.enum(NEXT_ACTIONS),
  rationale: z.string().min(1).max(900),
}).strict();
export type SopRecommendation = z.infer<typeof modelRecommendationSchema> & { action: ReturnType<typeof actionDetails>; guardrails: string[]; model: string };

export function finalizeRecommendation(request: SopRequest, raw: unknown): SopRecommendation {
  const parsed = modelRecommendationSchema.parse(raw);
  const nextAction = nextActionFor(request);
  // Reject rather than display AI text that contradicts the server-enforced next action.
  if (parsed.nextAction !== nextAction) throw new Error("Recommendation conflicts with the SOP next action");
  const steps = [...new Set([...parsed.steps, ...(nextAction === "assessment" ? [2] : [])])].sort((a, b) => a - b);
  return {
    ...parsed, steps, action: actionDetails(nextAction), model: "openai/gpt-6-astra",
    guardrails: [sopReference().assignmentGate, sopReference().clinicalBoundary],
  };
}