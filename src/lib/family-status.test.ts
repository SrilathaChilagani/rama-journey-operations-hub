import { describe, expect, it } from "vitest";
import { familyRequestStatus } from "./care-rules";

describe("family request status", () => {
  it("marks earlier steps done, the current one current, later ones upcoming", () => {
    const s = familyRequestStatus(3);
    expect(s.steps.map((x) => x.state)).toEqual(["done", "done", "current", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming"]);
  });
  it("never promises a caregiver before the nurse assessment", () => {
    const text = familyRequestStatus(1).next.concat(familyRequestStatus(2).next).map((a) => a.text).join(" ");
    expect(text).not.toMatch(/caregiver/i);
  });
  it("clamps out-of-range steps", () => {
    expect(familyRequestStatus(0).current).toBe(1);
    expect(familyRequestStatus(12).current).toBe(8);
  });
});
