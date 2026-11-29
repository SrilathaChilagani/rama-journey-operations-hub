import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const mocks = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/lib/api/sop-assistant", () => ({ recommendSop: mocks.call }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/rc/AppShell", () => ({
  AppShell: () => null,
  Badge: () => null,
  head: () => () => ({}),
  inputCls: "",
}));
import { SopAssistant } from "./sop-assistant";
import { finalizeRecommendation } from "@/lib/sop-assistant";
const request = { service: "After hospital stay", needs: ["Mobility support"] as const, journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true };
beforeEach(() => { cleanup(); mocks.call.mockReset(); });
function fill() {
  fireEvent.click(screen.getByLabelText("Mobility support"));
  fireEvent.click(screen.getByLabelText("I confirm this request contains only non-identifying care needs."));
}
describe("SOP request workflow", () => {
  it("does not call inference before privacy confirmation", () => {
    render(<SopAssistant />);
    fireEvent.click(screen.getByLabelText("Mobility support"));
    fireEvent.click(screen.getByRole("button", { name: "Recommend SOP steps" }));
    expect(mocks.call).not.toHaveBeenCalled();
  });
  it("submits only permitted selections", async () => {
    mocks.call.mockResolvedValue({ ok: true, recommendation: finalizeRecommendation({ service: "After hospital stay", needs: ["Mobility support"], journeyStep: 1, tier: null, concern: "Routine request", nonIdentifying: true }, { summary: "Review mobility needs", steps: [1, 2, 3], nextAction: "assessment", rationale: "A nurse needs to assess needs first" }) });
    render(<SopAssistant />); fill();
    fireEvent.click(screen.getByRole("button", { name: "Recommend SOP steps" }));
    await waitFor(() => expect(mocks.call).toHaveBeenCalledWith({ data: request }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Recommend SOP steps" })).not.toBeDisabled());
    expect(mocks.call).toHaveBeenCalledTimes(1);
  });
  it("preserves entered selections after failure, allowing a deliberate new request", async () => {
    mocks.call.mockResolvedValue({ ok: false, error: "Test unavailable" });
    render(<SopAssistant />); fill();
    fireEvent.click(screen.getByRole("button", { name: "Recommend SOP steps" }));
    await screen.findByRole("alert");
    expect(screen.getByLabelText("Mobility support")).toBeChecked();
    expect(mocks.call).toHaveBeenCalledTimes(1);
  });
  it("clears the nurse-set tier when returning to an unassessed step", () => {
    render(<SopAssistant />);
    fireEvent.change(screen.getByLabelText("Current SOP step"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Nurse-set tier"), { target: { value: "T2" } });
    fireEvent.change(screen.getByLabelText("Current SOP step"), { target: { value: "1" } });
    expect(screen.getByLabelText("Nurse-set tier")).toHaveValue("");
    expect(screen.getByLabelText("Nurse-set tier")).toBeDisabled();
  });
});