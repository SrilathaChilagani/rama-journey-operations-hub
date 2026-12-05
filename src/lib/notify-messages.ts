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

// ---- Payment reminders (policy B2) ----
const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const dayIN = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function paymentDueMessage(i: { number: string; patientName: string; balancePaise: number; dueOn: string }): Message {
  return {
    subject: `Invoice ${i.number} due ${dayIN(i.dueOn)}`,
    body: `Hello from Rama Cares. Invoice ${i.number} for ${i.patientName}'s care, ${inr(i.balancePaise)}, is due on ${dayIN(i.dueOn)}. Payment details are on your invoice; please quote the invoice number. If you have already paid, kindly send us the transaction reference. Thank you.`,
    wa: { template: "rama_payment_due", params: [waParam(i.number), waParam(i.patientName), inr(i.balancePaise), dayIN(i.dueOn)] },
  };
}

export function paymentOverdueMessage(i: { number: string; patientName: string; balancePaise: number; dueOn: string }, phone: string): Message {
  return {
    subject: `Invoice ${i.number} overdue`,
    body: `Rama Cares payment reminder: invoice ${i.number} for ${i.patientName}'s care has a balance of ${inr(i.balancePaise)}, which was due on ${dayIN(i.dueOn)}. Please pay at your earliest convenience and send us the transaction reference. Questions? Call us on ${phone} at any time.`,
    wa: { template: "rama_payment_overdue", params: [waParam(i.number), waParam(i.patientName), inr(i.balancePaise), dayIN(i.dueOn), waParam(phone, "our office")] },
  };
}

export function pauseNoticeMessage(i: { number: string; patientName: string; balancePaise: number; daysOverdue: number; pauseOn: string }, phone: string): Message {
  return {
    subject: `Notice: care pauses ${dayIN(i.pauseOn)} unless invoice ${i.number} is paid`,
    body: `Important notice from Rama Cares: invoice ${i.number} for ${i.patientName}'s care has a balance of ${inr(i.balancePaise)}, now ${i.daysOverdue} days overdue. As per our payment policy, care will pause on ${dayIN(i.pauseOn)} unless it is paid. Our Care Manager will arrange a safe handover with you. Please call us on ${phone} today.`,
    wa: { template: "rama_pause_notice", params: [waParam(i.number), waParam(i.patientName), inr(i.balancePaise), String(i.daysOverdue), dayIN(i.pauseOn), waParam(phone, "our office")] },
  };
}

/** Staff email: invoices that need a call (day 3) or a pause decision (day 7). */
export function billingStaffAlert(items: { patientName: string; number: string; balancePaise: number; daysOverdue: number; action: "call" | "pause" }[], consoleUrl: string): Message {
  return {
    subject: `Overdue invoices: ${items.length} need action today`,
    body: [
      "Rama Cares — overdue invoices (policy B2)",
      ...items.map((x) => `• ${x.patientName} · ${x.number} · ${inr(x.balancePaise)} · ${x.daysOverdue} days overdue → ${x.action === "call" ? "call the family today" : "decide on the 48-hour pause notice (send it from the console)"}`),
      "",
      consoleUrl ? `Open: ${consoleUrl}/patients` : null,
    ].filter((l) => l !== null).join("\n"),
  };
}

export function invoiceIssuedMessage(i: { number: string; patientName: string; totalPaise: number; periodStart: string; periodEnd: string; dueOn: string }, portalUrl: string): Message {
  const period = `${dayIN(i.periodStart)} – ${dayIN(i.periodEnd)}`;
  const link = portalUrl ? `${portalUrl}/family` : "the Rama Cares family portal";
  return {
    subject: `New invoice ${i.number}`,
    body: `Hello from Rama Cares. A new invoice ${i.number} for ${i.patientName}'s care is ready: ${inr(i.totalPaise)} for ${period}, due on ${dayIN(i.dueOn)}. You can see your bills at ${link} at any time. Payment details are on the invoice; please quote the invoice number when you pay.`,
    wa: { template: "rama_invoice_new", params: [waParam(i.number), waParam(i.patientName), inr(i.totalPaise), period, dayIN(i.dueOn), waParam(link)] },
  };
}

// ---- Refunds (policy B6: within 7 working days of the settlement) ----
export function refundStaffMessage(r: { payer: string; refundPaise: number; patientName: string; dueBy: string; when: string }, consoleUrl: string): Message {
  const link = consoleUrl ? `${consoleUrl}/patients` : "the staff console";
  return {
    subject: `Refund ${r.when}: ${inr(r.refundPaise)} for ${r.patientName}`,
    body: `Rama Cares refund reminder: ${r.payer} is owed a refund of ${inr(r.refundPaise)} for ${r.patientName}'s package, due by ${dayIN(r.dueBy)} (${r.when}). Please pay it to the original payment method and record it in the console at ${link} so the family is told.`,
    wa: { template: "rama_refund_staff", params: [waParam(r.payer, "The family"), inr(r.refundPaise), waParam(r.patientName), dayIN(r.dueBy), waParam(r.when), waParam(link)] },
  };
}

export function refundScheduledMessage(r: { refundPaise: number; patientName: string; dueBy: string }, phone: string): Message {
  return {
    subject: `Refund of ${inr(r.refundPaise)} approved`,
    body: `Hello from Rama Cares. Your refund of ${inr(r.refundPaise)} for ${r.patientName}'s care has been approved and will be paid by ${dayIN(r.dueBy)} to your original payment method. We will message you when it has been sent. Questions? Call us on ${phone} at any time.`,
    wa: { template: "rama_refund_scheduled", params: [inr(r.refundPaise), waParam(r.patientName), dayIN(r.dueBy), waParam(phone, "our office")] },
  };
}

export function refundPaidMessage(r: { amountPaise: number; patientName: string; paidOn: string; reference: string }): Message {
  return {
    subject: `Refund of ${inr(r.amountPaise)} paid`,
    body: `Rama Cares: we have paid your refund of ${inr(r.amountPaise)} for ${r.patientName}'s care on ${dayIN(r.paidOn)}. Transaction reference: ${r.reference}. It may take 1 to 2 working days to show in your account. Thank you for choosing Rama Cares.`,
    wa: { template: "rama_refund_paid", params: [inr(r.amountPaise), waParam(r.patientName), dayIN(r.paidOn), waParam(r.reference)] },
  };
}
