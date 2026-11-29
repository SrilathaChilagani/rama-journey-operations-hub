import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuditFilters } from "@/lib/audit";

const mocks = vi.hoisted(() => ({ role: "admin", list: vi.fn() }));
vi.mock("@/lib/api/audit", () => ({ listAudit: mocks.list }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/rc/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
  useSignedInStaff: () => ({ id: "11111111-1111-4111-8111-111111111111", role: mocks.role }),
  Badge: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  head: () => () => ({}), inputCls: "",
}));
import { Route } from "./audit";

const actor = { id: "11111111-1111-4111-8111-111111111111", name: "Test Admin" };
const event = { id: "22222222-2222-4222-8222-222222222222", at: "2026-11-29T06:00:00Z", actorId: actor.id, actorName: actor.name, actorEmail: "admin@example.test", action: "staff.sign_in", category: "sign-in", outcome: "success", targetType: "staff", targetId: actor.id, details: { method: "password" }, loginKey: null };
function open() {
  const component = Route.options.component;
  if (!component) throw new Error("Missing audit page");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{createElement(component)}</QueryClientProvider>);
}
beforeEach(() => {
  cleanup(); mocks.role = "admin"; mocks.list.mockReset();
  mocks.list.mockResolvedValue({ rows: [event], actors: [actor], next: undefined });
});

describe("admin audit review", () => {
  it("does not request audit data for non-admin staff", () => {
    mocks.role = "staff";
    open();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeDefined();
  });
  it("applies filters to the server request and clears them", async () => {
    open();
    await screen.findByText("Test Admin", { selector: "p" });
    fireEvent.change(screen.getByLabelText("Staff / account"), { target: { value: actor.id } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "sign-in" } });
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "staff.sign_in_failed" } });
    fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "failure" } });
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-11-28" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-11-29" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith({ data: { actorId: actor.id, category: "sign-in", action: "staff.sign_in_failed", outcome: "failure", from: "2026-11-28", to: "2026-11-29" } }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("");
  });
  it("loads older events with the returned cursor", async () => {
    const next = { at: event.at, id: event.id };
    mocks.list.mockImplementation(async ({ data }: { data: AuditFilters }) => ({ rows: data.cursor ? [{ ...event, id: "33333333-3333-4333-8333-333333333333" }] : [event], actors: [actor], next: data.cursor ? undefined : next }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Load older activity" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith({ data: { cursor: next } }));
    await waitFor(() => expect(screen.getAllByText("Test Admin", { selector: "p" })).toHaveLength(2));
  });
  it("allows retrying a failed read", async () => {
    mocks.list.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ rows: [event], actors: [actor], next: undefined });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await screen.findByText("Test Admin", { selector: "p" });
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });
});