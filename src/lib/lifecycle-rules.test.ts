import { describe, expect, it } from "vitest";
import { assignmentBlockReason, availableCaregivers, needsCaregiver, rosterStatus, type Cadre, type CaregiverStatus } from "./care-rules";
import { followUpDue, leadStatusBlockReason, todayIST } from "./leads";
import { taskOverdue } from "./care-notes";

const cg = (id: string, cadre: Cadre, status: CaregiverStatus = "Bench") => ({ id, name: id, cadre, status });

describe("reassignment rules", () => {
  const patient = { id: "p1", journeyStep: 5, tier: "T3" as const, caregiverId: "asha", backupId: "ravi" };
  const others = [{ id: "p2", journeyStep: 5, caregiverId: "meena", backupId: null }, { id: "p3", journeyStep: 8, caregiverId: "sita", backupId: null }];
  const roster = [cg("asha", "Senior Caregiver", "Deployed"), cg("ravi", "Senior Caregiver"), cg("meena", "Registered Nurse", "Deployed"),
    cg("sita", "Senior Caregiver"), cg("lata", "Certified Caregiver"), cg("gone", "Registered Nurse", "Left")];
  it("offers only qualified caregivers who haven't left, excluding the patient's current team, least busy first", () => {
    const options = availableCaregivers(roster, [patient, ...others], patient, "caregiver");
    expect(options.map((c) => [c.id, c.load])).toEqual([["sita", 0], ["meena", 1]]); // closed patient p3 doesn't count as load
  });
  it("refuses to assign someone who has left, or after care has closed", () => {
    expect(assignmentBlockReason(patient, { id: "gone", cadre: "Registered Nurse", status: "Left" }, "caregiver")).toMatch(/left/);
    expect(assignmentBlockReason({ ...patient, journeyStep: 8 }, { id: "sita", cadre: "Senior Caregiver" }, "caregiver")).toMatch(/closed/);
  });
  it("roster status follows placements but keeps Training and Left", () => {
    expect(rosterStatus("Bench", 1)).toBe("Deployed");
    expect(rosterStatus("Deployed", 0)).toBe("Bench");
    expect(rosterStatus("Training", 0)).toBe("Training");
    expect(rosterStatus("Left", 2)).toBe("Left");
  });
  it("flags patients in active care without a main caregiver", () => {
    expect(needsCaregiver({ journeyStep: 5, caregiverId: null })).toBe(true);
    expect(needsCaregiver({ journeyStep: 3, caregiverId: null })).toBe(false);
    expect(needsCaregiver({ journeyStep: 8, caregiverId: null })).toBe(false);
  });
});

describe("lead rules", () => {
  it("needs a reason to mark lost and a date to follow up; converting is done by creating the patient", () => {
    expect(leadStatusBlockReason("lost", "", null)).toMatch(/why/);
    expect(leadStatusBlockReason("lost", "Price too high", null)).toBeNull();
    expect(leadStatusBlockReason("follow_up", "", null)).toMatch(/date/);
    expect(leadStatusBlockReason("converted", "", null)).toMatch(/Create patient record/);
  });
  it("follow-up is due on or after its date, only while the lead is open; dates are India time", () => {
    expect(followUpDue({ status: "follow_up", follow_up_on: "2026-12-03" }, "2026-12-03")).toBe(true);
    expect(followUpDue({ status: "follow_up", follow_up_on: "2026-12-04" }, "2026-12-03")).toBe(false);
    expect(followUpDue({ status: "lost", follow_up_on: "2026-12-01" }, "2026-12-03")).toBe(false);
    expect(todayIST(new Date("2026-12-03T19:00:00Z"))).toBe("2026-12-04"); // 00:30 next day in India
  });
  it("tasks are overdue only while open", () => {
    expect(taskOverdue({ kind: "task", doneAt: null, dueOn: "2026-12-02" }, "2026-12-03")).toBe(true);
    expect(taskOverdue({ kind: "task", doneAt: "2026-12-02T10:00:00Z", dueOn: "2026-12-02" }, "2026-12-03")).toBe(false);
    expect(taskOverdue({ kind: "note", doneAt: null, dueOn: null }, "2026-12-03")).toBe(false);
  });
});
