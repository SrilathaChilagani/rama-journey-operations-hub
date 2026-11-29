import { beforeEach, describe, expect, it, vi } from "vitest";
import { RateLimitError } from "@lovable.dev/ai-gateway";
const mocks = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@lovable.dev/ai-gateway")>();
  return { ...actual, generateResponse: mocks.generate };
});
import { generateSopRecommendation } from "./sop-assistant";

const request = { service: "Elderly care", needs: ["Companionship"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
const answer = { summary: "Assess companionship needs", steps: [1, 2, 3], nextAction: "assessment", rationale: "Assessment comes before assignment" };
const completed = (body: unknown) => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(body) }] }] });
beforeEach(() => { mocks.generate.mockReset(); });
describe("AI Gateway SOP inference", () => {
  it("calls the default Responses model with non-identifying fields and validates its answer", async () => {
    mocks.generate.mockResolvedValue(completed(answer));
    const result = await generateSopRecommendation(request);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.recommendation.nextAction).toBe("assessment");
    expect(result.recommendation.steps).toEqual([1, 2, 3]);
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({ model: "openai/gpt-6-astra", input: [{ role: "user", content: `Non-identifying service request: ${JSON.stringify(request)}` }] }));
  });
  it("does not send extra patient data to the model", async () => {
    await expect(generateSopRecommendation({ ...request, name: "Test Patient" })).rejects.toThrow();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("rejects a conflicting next action without another inference call", async () => {
    mocks.generate.mockResolvedValue(completed({ ...answer, nextAction: "match" }));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
  it("does not display incomplete output", async () => {
    mocks.generate.mockResolvedValue({ status: "incomplete", output: [] });
    expect((await generateSopRecommendation(request)).ok).toBe(false);
  });
  it("ends provider refusals without trying another model", async () => {
    mocks.generate.mockResolvedValue({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "No" }] }] });
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
  it("handles rate limits without an application replay loop", async () => {
    mocks.generate.mockRejectedValue(new RateLimitError("test limit", { httpStatus: 429 }));
    const result = await generateSopRecommendation(request);
    expect(result.ok).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
});