import { describe, expect, it } from "vitest";
import { concernAlert, dailyReportMessage, enquiryAlert, incidentFamilyMessage } from "./notify-messages";
import { WA_TEMPLATES, waParam } from "./wa-templates";

const vars = (text: string) => new Set(text.match(/\{\{\d+\}\}/g)).size;

describe("notification wording", () => {
  it("enquiry alert carries contact details and a console link", () => {
    const m = enquiryAlert({ name: "Gopal", age: "79", serviceLine: "Rehabilitation", condition: "", guardian: "Kiran", guardianPhone: "+1 408 555 0100" }, "https://x.test");
    expect(m.subject).toBe("New assessment request: Gopal (Rehabilitation)");
    expect(m.body).toContain("Family: Kiran, +1 408 555 0100");
    expect(m.body).toContain("https://x.test/enquiries");
    expect(m.body).not.toContain("Care needs");
  });
  it("concern alert quotes the family and states the SOP deadline", () => {
    const m = concernAlert({ patientName: "Gopal", raisedBy: "Kiran", text: "Late again" }, "");
    expect(m.body).toContain('"Late again"');
    expect(m.body).toContain("within 2 hours");
    expect(m.body).not.toContain("Open:");
  });
  it("family incident message never includes staff notes, and Red promises a call", () => {
    const red = incidentFamilyMessage({ patientName: "Gopal", severity: "Red", kind: "Fall" }, "https://x.test");
    expect(red.body).toContain("urgent incident for Gopal: Fall");
    expect(red.body).toContain("will call you");
    expect(red.body).toContain("https://x.test/family");
    const amber = incidentFamilyMessage({ patientName: "Gopal", severity: "Amber", kind: "Wound" }, "");
    expect(amber.body).not.toContain("urgent");
  });
  it("daily report lists only what was recorded", () => {
    const m = dailyReportMessage({ patientName: "Gopal", date: "2026-11-27T06:00:00Z", bp: "128/82", spo2: "", meals: "3 meals", meds: "", mood: "Cheerful", notes: "" }, "");
    expect(m.body).toContain("BP 128/82");
    expect(m.body).not.toContain("Oxygen");
    expect(m.body).not.toContain("Medicines");
    expect(m.body).toContain("27 Nov");
  });
  it("every message fills its WhatsApp template with exactly the right number of safe values", () => {
    const msgs = [
      enquiryAlert({ name: "Gopal", age: "", serviceLine: "Rehabilitation", condition: "", guardian: "Kiran", guardianPhone: "+91 98" }, ""),
      concernAlert({ patientName: "Gopal", raisedBy: "Kiran", text: "Late\nagain\tand    again" }, "https://x.test"),
      incidentFamilyMessage({ patientName: "Gopal", severity: "Red", kind: "Fall" }, ""),
      dailyReportMessage({ patientName: "Gopal", date: "2026-11-27", bp: "", spo2: "", meals: "", meds: "", mood: "", notes: "Line 1\nLine 2" }, ""),
    ];
    for (const m of msgs) {
      const t = WA_TEMPLATES[m.wa!.template];
      expect(m.wa!.params).toHaveLength(vars(t.text));
      expect(t.example).toHaveLength(vars(t.text));
      for (const p of m.wa!.params) expect(p).toMatch(/^[^\n\t]+$/);
    }
    expect(msgs[1]!.wa!.params[2]).toBe("Late again and   again");
    expect(msgs[0]!.wa!.params[2]).toBe("Not given");
    expect(msgs[3]!.wa!.params[7]).toBe("the family portal");
  });
  it("templates follow Meta's rules: no variable at the start or end", () => {
    for (const t of Object.values(WA_TEMPLATES)) {
      expect(t.text).not.toMatch(/^\s*\{\{/);
      expect(t.text).not.toMatch(/\}\}\s*$/);
    }
    expect(waParam("")).toBe("-");
  });
});
