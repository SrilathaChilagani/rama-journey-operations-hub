import { z } from "zod";

const t = (max: number) => z.string().trim().max(max);

/** Patient intake recorded by staff. Required fields must be filled before family portal access. */
export const intakeSchema = z.object({
  dateOfBirth: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use the date picker").default(""),
  gender: z.enum(["", "Female", "Male", "Other"]).default(""),
  address: t(300).default(""),
  pinCode: z.string().trim().regex(/^(\d{6})?$/, "PIN code is 6 digits").default(""),
  language: t(60).default(""),
  conditions: t(1000).default(""),
  allergies: t(500).default(""),
  medications: t(1000).default(""),
  mobility: z.enum(["", "Walks independently", "Walks with support", "Wheelchair", "Bedbound"]).default(""),
  doctor: t(150).default(""),
  emergencyName: t(100).default(""),
  emergencyPhone: t(30).default(""),
});
export type Intake = z.infer<typeof intakeSchema>;
export const blankIntake: Intake = intakeSchema.parse({});

export const INTAKE_REQUIRED: { key: keyof Intake; label: string }[] = [
  { key: "address", label: "Home address" },
  { key: "pinCode", label: "PIN code" },
  { key: "conditions", label: "Medical conditions" },
  { key: "allergies", label: "Allergies (write \"None\" if none)" },
  { key: "mobility", label: "Mobility" },
  { key: "emergencyName", label: "Emergency contact name" },
  { key: "emergencyPhone", label: "Emergency contact phone" },
];

/** Labels of required intake fields still empty. */
export function intakeMissing(intake: Partial<Intake> | null | undefined): string[] {
  return INTAKE_REQUIRED.filter(({ key }) => !String(intake?.[key] ?? "").trim()).map((f) => f.label);
}

/** Why a family member can't be added yet, or null when intake is complete. */
export function familyAccessBlockReason(intake: Partial<Intake> | null | undefined): string | null {
  const missing = intakeMissing(intake);
  return missing.length ? `Complete the patient intake first (missing: ${missing.join(", ")}).` : null;
}
