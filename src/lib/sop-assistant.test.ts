import { describe, expect, it } from "vitest";
import { finalizeRecommendation, nextActionFor, sopReference, sopRequestSchema, type SopRequest } from "./sop-assistant";

const request: SopRequest = { service: "Elderly care", needs: ["Companionship"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
describe("non-identifying SOP requests", () => {
  it.each(["name", "phone", "address", "patientId", "notes", "email"])("rejects identifying field %s rather than forwarding it", (key) => {
    expect(sopRequestSchema.safeParse({ ...request, [key]: "test value" }).success).toBe(false);
  });
  it("does not accept arbitrary text in care needs", () => {
    expect(sopRequestSchema.safeParse({ ...request, needs: ["Jane Smith needs help"] }).success).toBe(false);
  });
  it("requires a non-identifying confirmation", () => {
    expect(sopRequestSchema.safeParse({ ...request, nonIdentifying: false }).success).toBe(false);
  });
  it("requires at least one service need", () => {
    expect(sopRequestSchema.safeParse({ ...request, needs: [] }).success).toBe(false);
  });
  it("rejects a tier before assessment is complete", () => {
    expect(sopRequestSchema.safeParse({ ...request, journeyStep: 2, tier: "T2" }).success).toBe(false);
  });
});
describe("SOP recommendation safeguards", () => {
  it("requires assessment before matching when there is no nurse-set tier", () => {
    expect(nextActionFor({ ...request, journeyStep: 4 })).toBe("assessment");
  });
  it("allows a qualified matching review after assessment and a nurse-set tier", () => {
    expect(nextActionFor({ ...request, journeyStep: 4, tier: "T2" })).toBe("match");
  });
  it("rejects an AI attempt to bypass the assessment gate", () => {
    expect(() => finalizeRecommendation(request, { summary: "Review", steps: [4], nextAction: "match", rationale: "Review" })).toThrow();
  });
  it("keeps Red escalation ahead of routine care", () => {
    expect(nextActionFor({ ...request, concern: "Red incident" })).toBe("Red");
  });
  it("keeps the existing 2-hour / 48-hour complaint deadlines", () => {
    expect(sopReference().complaint).toEqual({ acknowledgeHours: 2, resolveOrPlanHours: 48 });
  });
  it("keeps the first nurse visit within 48 hours", () => {
    expect(sopReference().firstNurseVisitHours).toBe(48);
  });
  it("does not reopen a closed journey", () => {
    expect(nextActionFor({ ...request, journeyStep: 8, tier: "T2" })).toBe("closure");
  });
  it("includes assessment in relevant steps when the gate is unmet", () => {
    const result = finalizeRecommendation(request, { summary: "Review", steps: [1], nextAction: "assessment", rationale: "Review" });
    expect(result.steps).toEqual([1, 2]);
    expect(result.nextAction).toBe("assessment");
  });
});