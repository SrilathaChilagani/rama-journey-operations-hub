import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateSopRecommendation, SOP_DEFAULT_MODEL } from "./sop-assistant";

const request = { service: "Elderly care", needs: ["Companionship"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
const answer = { summary: "Assess companionship needs", steps: [1, 2, 3], nextAction: "assessment", rationale: "Assessment comes before assignment" };
const reply = (input: unknown, stop = "tool_use") => new Response(JSON.stringify({ stop_reason: stop, content: [{ type: "tool_use", name: "sop_recommendation", input }] }), { status: 200 });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); process.env["ANTHROPIC_API_KEY"] = "test-key"; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env["ANTHROPIC_API_KEY"]; });

describe("Claude SOP inference", () => {
  it("calls Claude with only non-identifying fields and validates its answer", async () => {
    fetchMock.mockResolvedValue(reply(answer));
    const result = await generateSopRecommendation(request);
    if (!result.ok) throw new Error(result.error);
    expect(result.recommendation.nextAction).toBe("assessment");
    expect(result.recommendation.steps).toEqual([1, 2, 3]);
    const sent = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body);
    expect(sent.model).toBe(SOP_DEFAULT_MODEL);
    expect(sent.messages).toEqual([{ role: "user", content: `Non-identifying service request: ${JSON.stringify(request)}` }]);
  });
  it("does not send extra patient data to the model", async () => {
    await expect(generateSopRecommendation({ ...request, name: "Test Patient" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed without a key", async () => {
    delete process.env["ANTHROPIC_API_KEY"];
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects a conflicting next action without another call", async () => {
    fetchMock.mockResolvedValue(reply({ ...answer, nextAction: "match" }));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("ends refusals without retrying", async () => {
    fetchMock.mockResolvedValue(reply({}, "refusal"));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("handles rate limits without a replay loop", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 429 }));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
