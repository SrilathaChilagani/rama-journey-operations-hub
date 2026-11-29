import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { AssessmentBooking } from "./AssessmentBooking";

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock("@/lib/api/enquiries", () => ({ submitEnquiry: submit }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));

beforeEach(() => {
  cleanup();
  submit.mockReset();
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

function fillCare() {
  fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Test Patient" } });
  fireEvent.click(screen.getByRole("radio", { name: "Elderly care" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}
function fillContact(phone = "+91 9000000000") {
  fireEvent.change(screen.getByPlaceholderText("Full name"), { target: { value: "Test Guardian" } });
  fireEvent.change(screen.getByPlaceholderText("Include country code if outside India"), { target: { value: phone } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("assessment booking flow", () => {
  it("submits the collected data only after the review step", async () => {
    submit.mockResolvedValue({ ok: true });
    render(<AssessmentBooking />);
    fillCare();
    fillContact();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Request assessment" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({ data: { name: "Test Patient", age: "", condition: "", guardian: "Test Guardian", guardianPhone: "+91 9000000000", serviceLine: "Elderly care", website: "" } });
    await waitFor(() => expect(screen.getByRole("status")).toBeDefined());
  });

  it("retains the patient and service when going back, and blocks invalid contact data", () => {
    render(<AssessmentBooking />);
    fillCare();
    fillContact("invalid");
    expect(screen.getByPlaceholderText("Include country code if outside India").getAttribute("aria-invalid")).toBe("true");
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByPlaceholderText("Full name") as HTMLInputElement).value).toBe("Test Patient");
    expect((screen.getByRole("radio", { name: "Elderly care" }) as HTMLInputElement).checked).toBe(true);
  });

  it("keeps data available for retry after a submission failure", async () => {
    submit.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true });
    render(<AssessmentBooking />);
    fillCare();
    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Request assessment" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Request assessment" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeDefined());
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1]?.[0]).toEqual(submit.mock.calls[0]?.[0]);
  });
});