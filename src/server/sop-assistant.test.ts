// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateSopRecommendation, SOP_DEFAULT_MODEL } from "./sop-assistant";

const request = { service: "Elderly care", needs: ["Companionship"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
const answer = { summary: "Assess companionship needs", steps: [1, 2, 3], nextAction: "assessment", rationale: "Assessment comes before assignment" };
// Structured output: Claude's answer arrives as JSON text in a text block.
const reply = (output: unknown, stop = "end_turn") => new Response(JSON.stringify({
  id: "msg_test", type: "message", role: "assistant", model: SOP_DEFAULT_MODEL, stop_reason: stop,
  content: stop === "refusal" ? [] : [{ type: "text", text: JSON.stringify(output) }],
  usage: { input_tokens: 1, output_tokens: 1 },
}), { status: 200, headers: { "content-type": "application/json" } });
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
    expect(sent.fallbacks).toBe("default");
    expect(sent.tool_choice).toBeUndefined(); // forced tool use is rejected by current models
    expect(sent.output_config.format.schema.properties.nextAction.enum).toEqual(["assessment"]);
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
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "busy" } }), { status: 429, headers: { "content-type": "application/json" } }));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("rejects a reply that is not valid JSON", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: SOP_DEFAULT_MODEL, stop_reason: "end_turn", content: [{ type: "text", text: "not json" }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } }));
    expect((await generateSopRecommendation(request)).ok).toBe(false);
  });
});
