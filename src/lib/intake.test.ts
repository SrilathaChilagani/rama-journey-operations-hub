import { describe, expect, it } from "vitest";
import { blankIntake, familyAccessBlockReason, intakeMissing, intakeSchema } from "./intake";

const complete = { ...blankIntake, address: "12 Road, Banjara Hills", pinCode: "500034", conditions: "Diabetes", allergies: "None", mobility: "Wheelchair" as const, emergencyName: "Ravi", emergencyPhone: "+91 98765 43210" };

describe("patient intake", () => {
  it("blocks family access until intake exists", () => {
    expect(familyAccessBlockReason(null)).toMatch(/Complete the patient intake/);
  });
  it("lists every missing required field", () => {
    expect(intakeMissing({ ...complete, allergies: " ", emergencyPhone: "" })).toEqual(["Allergies (write \"None\" if none)", "Emergency contact phone"]);
  });
  it("allows family access once required fields are filled", () => {
    expect(familyAccessBlockReason(complete)).toBeNull();
  });
  it("rejects a bad PIN code and unknown fields", () => {
    expect(intakeSchema.safeParse({ ...complete, pinCode: "5000" }).success).toBe(false);
    expect(intakeSchema.strict().safeParse({ ...complete, aadhaar: "x" }).success).toBe(false);
  });
});
