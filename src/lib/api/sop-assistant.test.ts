import { beforeEach, describe, expect, it, vi } from "vitest";
import { sopRequestSchema, type SopRequest } from "@/lib/sop-assistant";
const state = vi.hoisted(() => ({ signedIn: false, generate: vi.fn(), header: vi.fn() }));
vi.mock("@/server/auth", () => ({ requireStaff: async () => {
  if (!state.signedIn) throw new Error("Not signed in");
  return { role: "staff" };
} }));
vi.mock("@/server/sop-assistant", () => ({ generateSopRecommendation: state.generate }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: state.header }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = {
    inputValidator: (_validator: unknown) => builder,
    handler: (fn: (input: { data: SopRequest }) => Promise<unknown>) => async ({ data }: { data: unknown }) => fn({ data: sopRequestSchema.parse(data) }),
  };
  return builder;
} }));
import { recommendSop } from "./sop-assistant";
const request: SopRequest = { service: "Elderly care", needs: ["Companionship"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
beforeEach(() => { state.signedIn = false; state.generate.mockReset(); state.header.mockReset(); });
describe("staff-only SOP endpoint", () => {
  it("refuses signed-out calls before any model request", async () => {
    await expect(recommendSop({ data: request })).rejects.toThrow("Not signed in");
    expect(state.generate).not.toHaveBeenCalled();
  });
  it("allows signed-in staff and prevents shared caching", async () => {
    state.signedIn = true;
    state.generate.mockResolvedValue({ ok: false, error: "test failure" });
    await recommendSop({ data: request });
    expect(state.generate).toHaveBeenCalledWith(request);
    expect(state.header).toHaveBeenCalledWith("Cache-Control", "no-store");
  });
});