// Wording of every notification Rama Cares sends. Families never receive staff-only notes
// (incident descriptions); they get what happened and a link to the portal.
import type { Severity } from "./care-rules";
import { waParam, type WaTemplateName } from "./wa-templates";

/** `body` is the email/log text; `wa` fills the approved WhatsApp template (wa-templates.ts). */
export type Message = { subject: string; body: string; wa?: { template: WaTemplateName; params: string[] } };

const link = (base: string, path: string, fallback: string) => (base ? `${base}${path}` : fallback);

const dateIN = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export function enquiryAlert(e: {
  name: string; age: string; serviceLine: string; condition: string; guardian: string; guardianPhone: string;
}, consoleUrl: string): Message {
  return {
    subject: `New assessment request: ${e.name} (${e.serviceLine})`,
    body: [
      "Rama Cares — new assessment request",
      `Patient: ${e.name}${e.age ? `, ${e.age}` : ""}`,
      `Service: ${e.serviceLine}`,
      e.condition ? `Care needs: ${e.condition}` : null,
      `Family: ${e.guardian}, ${e.guardianPhone}`,
      "",
      "Call back and book the nurse assessment (within 24 hours).",
      consoleUrl ? `Open: ${consoleUrl}/enquiries` : null,
    ].filter((l) => l !== null).join("\n"),
    wa: {
      template: "rama_enquiry_new",
      params: [
        waParam(`${e.name}${e.age ? `, ${e.age}` : ""}`), waParam(e.serviceLine), waParam(e.condition, "Not given"),
        waParam(`${e.guardian}, ${e.guardianPhone}`), waParam(link(consoleUrl, "/enquiries", "the staff console")),
      ],
    },
  };
}

export function concernAlert(c: { patientName: string; raisedBy: string; text: string }, consoleUrl: string): Message {
  return {
    subject: `Family concern: ${c.patientName}`,
    body: [
      "Rama Cares — a family has raised a concern",
      `Patient: ${c.patientName}`,
      `From: ${c.raisedBy}`,
      `"${c.text}"`,
      "",
      "SOP: acknowledge within 2 hours, resolve or share a plan within 48 hours.",
      consoleUrl && `Open: ${consoleUrl}/incidents`,
    ].filter(Boolean).join("\n"),
    wa: {
      template: "rama_concern_new",
      params: [waParam(c.patientName), waParam(c.raisedBy), waParam(c.text), waParam(link(consoleUrl, "/incidents", "the staff console"))],
    },
  };
}

export function incidentFamilyMessage(i: { patientName: string; severity: Severity; kind: string }, portalUrl: string): Message {
  const next =
    i.severity === "Red"
      ? "Our Care Manager is handling it now and will call you."
      : "A nurse is advising and our Care Manager will keep you updated.";
  const lead = `We've logged ${i.severity === "Red" ? "an urgent incident" : "an incident"} for ${i.patientName}: ${i.kind}. ${next}`;
  return {
    subject: `Update about ${i.patientName}`,
    body: ["Rama Cares", lead, portalUrl && `Details and updates: ${portalUrl}/family`].filter(Boolean).join("\n\n"),
    wa: {
      template: "rama_incident_update",
      params: [waParam(i.patientName), waParam(i.severity === "Red" ? `${i.kind} (urgent)` : i.kind), next, waParam(link(portalUrl, "/family", "the family portal"))],
    },
  };
}

export function dailyReportMessage(l: {
  patientName: string; date: string; bp: string; spo2: string; meals: string; meds: string; mood: string; notes: string;
}, portalUrl: string): Message {
  const vitals = [l.bp && `BP ${l.bp}`, l.spo2 && `Oxygen ${l.spo2}%`].filter(Boolean).join(", ");
  return {
    subject: `Daily report — ${l.patientName}, ${dateIN(l.date)}`,
    body: [
      `Rama Cares daily report — ${l.patientName}, ${dateIN(l.date)}`,
      vitals,
      l.meals && `Meals & fluids: ${l.meals}`,
      l.meds && `Medicines: ${l.meds}`,
      l.mood && `Mood: ${l.mood}`,
      l.notes,
      portalUrl && `\nAll reports: ${portalUrl}/family`,
    ].filter(Boolean).join("\n"),
    wa: {
      template: "rama_daily_report",
      params: [
        waParam(l.patientName), dateIN(l.date), waParam(vitals, "Not recorded"), waParam(l.meals, "Not recorded"),
        waParam(l.meds, "Not recorded"), waParam(l.mood, "Not recorded"), waParam(l.notes, "None"), waParam(link(portalUrl, "/family", "the family portal")),
      ],
    },
  };
}
