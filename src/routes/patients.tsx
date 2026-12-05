import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls, useSignedInStaff } from "@/components/rc/AppShell";
import { JOURNEY, REASSIGN_REASONS, TIERS, advanceBlockReason, availableCaregivers, canAssignCaregiver, careClosed, needsCaregiver, type ReassignReason, type Tier } from "@/lib/care-rules";
import { addFamilyContact, addPatient, savePatientIntake, advancePatient, assignCaregiver, logNurseVisit, removeFamilyContact, setPatientTier, updatePatient } from "@/lib/api/console";
import { SERVICE_LINES } from "@/lib/enquiry";
import { acceptCarePlan, declineCarePlan, reviseCarePlan, saveCarePlan, sendCarePlan, settleCarePlan, voidCarePlanSettlement } from "@/lib/api/care-plans";
import { addPayment, reversePaymentEntry } from "@/lib/api/payments";
import { cancelInvoiceFn, issueInvoice } from "@/lib/api/invoices";
import { holdReminders, pauseNotice, remindNow } from "@/lib/api/reminders";
import { INVOICE_DUE_DAYS, REMINDER_LABEL, STAGE_LABEL, addDays, billingHoldActive, invoiceStatus, invoiceTotals, lateInLastSixMonths, type Invoice, type InvoiceStage } from "@/lib/invoices";
import { PAYMENT_METHODS, isReversed, ledgerTotals, settlementStatus, type PaymentMethod } from "@/lib/payments";
import { todayIST } from "@/lib/leads";
import { getPriceList } from "@/lib/api/price-list";
import { ACCEPT_METHODS, GST_RATES, LINE_PRESETS, PACKAGES, PLAN_SERVICES, SHIFT_PATTERNS, PACKAGE_DAYS, EARLY_END_NOTICE_DAYS, daysUsed, earlyEndSettlement, standardDailyPaise, planMissing, priceChanges, quoteTotals, rupees, serviceLabel, toPaise, type AcceptMethod, type CarePlan, type LineItem, type PackageKey, type PlanFields, type PriceItem } from "@/lib/care-plan";
import { blankIntake, familyAccessBlockReason, intakeMissing, type Intake } from "@/lib/intake";
import { type Patient, fmt, run, useStore } from "@/lib/store";

export const Route = createFileRoute("/patients")({
  head: head("Patients", "Patients moving through the Rama Cares 8-step client journey."),
  component: () => (
    <AppShell title="Patients" subtitle="A nurse sets the tier at assessment — never the sales conversation. No caregiver can be assigned until step 2 is complete.">
      <Patients />
    </AppShell>
  ),
});

const blank = { name: "", age: "", condition: "", guardian: "", guardianPhone: "", serviceLine: "Post-hospitalisation" as Patient["serviceLine"] };

function Patients() {
  const s = useStore()!;
  const [f, setF] = useState(blank);
  const add = async () => {
    if (!f.name.trim()) return;
    if (await run(() => addPatient({ data: f }))) setF({ ...blank, serviceLine: f.serviceLine });
  };
  return (
    <>
      <Card>
        <h2 className="font-display text-xl">New enquiry</h2>
        <p className="mt-1 text-xs text-muted-foreground">Website enquiries can be turned into patients from the Enquiries page.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <input className={inputCls} placeholder="Patient name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className={inputCls} placeholder="Age" inputMode="numeric" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} />
          <input className={inputCls} placeholder="Condition / hospital" value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value })} />
          <input className={inputCls} placeholder="Guardian (decision-maker)" value={f.guardian} onChange={(e) => setF({ ...f, guardian: e.target.value })} />
          <input className={inputCls} placeholder="Guardian phone / WhatsApp" value={f.guardianPhone} onChange={(e) => setF({ ...f, guardianPhone: e.target.value })} />
          <select aria-label="Service" className={inputCls} value={f.serviceLine} onChange={(e) => setF({ ...f, serviceLine: e.target.value as Patient["serviceLine"] })}>
            {SERVICE_LINES.map((l) => <option key={l}>{l}</option>)}
          </select>
        </div>
        <button className={`${btnCls} mt-4`} disabled={!f.name.trim()} onClick={add}>Record enquiry</button>
      </Card>
      {s.patients.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No patients yet.</p>}
      <div className="mt-6 space-y-4">
        {s.patients.map((p) => <PatientCard key={p.id} p={p} />)}
      </div>
    </>
  );
}

function PatientCard({ p }: { p: Patient }) {
  const blocked = advanceBlockReason(p);
  const assignable = canAssignCaregiver(p);
  const closed = careClosed(p.journeyStep);
  const [editing, setEditing] = useState(false);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl">{p.name}{p.age ? `, ${p.age}` : ""}</h3>
          <p className="text-sm text-muted-foreground">{[p.condition, p.serviceLine, p.guardian && `Guardian: ${p.guardian} ${p.guardianPhone}`].filter(Boolean).join(" · ")}</p>
          <div className="mt-1 flex flex-wrap gap-3 text-xs">
            {!editing && <button className="text-primary underline" onClick={() => setEditing(true)}>Edit details</button>}
            <Link to="/notes" search={{ patient: p.id }} className="text-primary underline">Handovers, notes & tasks</Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {needsCaregiver(p) && <Badge tone="red">Needs a caregiver</Badge>}
          {p.tier ? <Badge tone="primary">{p.tier} {TIERS[p.tier].name}</Badge> : <Badge>No tier yet</Badge>}
          <Badge>Step {p.journeyStep}: {JOURNEY[p.journeyStep - 1]?.name}</Badge>
        </div>
      </div>
      {editing && <EditDetails p={p} onDone={() => setEditing(false)} />}
      <div className="mt-4 flex gap-1">
        {JOURNEY.map((j) => <div key={j.step} title={j.name} className={`h-1.5 flex-1 rounded-full ${j.step <= p.journeyStep ? "bg-primary" : "bg-muted"}`} />)}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,220px)_1fr_auto]">
        <label className="text-xs text-muted-foreground">Tier (set by nurse)
          <select disabled={p.journeyStep < 2 || closed} className={inputCls} value={p.tier ?? ""}
            onChange={(e) => run(() => setPatientTier({ data: { id: p.id, tier: (e.target.value || null) as Tier | null } }))}>
            <option value="">—</option>
            {(Object.keys(TIERS) as Tier[]).map((t) => <option key={t} value={t}>{t} {TIERS[t].name}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2 md:col-start-3">
          <button className={btnCls} disabled={!!blocked} title={blocked ?? undefined} onClick={() => run(() => advancePatient({ data: { id: p.id } }))}>
            Advance
          </button>
          {p.careStart && !closed && <button className="rounded-md border border-input px-3 py-2 text-sm" onClick={() => run(() => logNurseVisit({ data: { id: p.id } }))}>Log nurse visit</button>}
        </div>
      </div>
      {p.journeyStep < 2 && <p className="mt-3 text-xs text-muted-foreground">Advance to the home assessment (step 2) to set a tier.</p>}
      {p.journeyStep >= 2 && !assignable && !closed && <p className="mt-3 text-xs text-muted-foreground">Complete the home assessment and set a tier to unlock caregiver assignment.</p>}
      {blocked && !closed && assignable && <p className="mt-3 text-xs text-muted-foreground">{blocked}</p>}
      {closed && <p className="mt-3 text-xs text-muted-foreground">Care has closed. The care team was released and family WhatsApp updates have stopped; history is kept below.</p>}
      {p.tier && <p className="mt-2 text-xs text-muted-foreground">Supervision: {TIERS[p.tier].supervision}. Staff grade: {TIERS[p.tier].staff}.{p.careStart && ` Care started ${fmt(p.careStart)}.`}{p.lastNurseVisit && ` Last nurse visit ${fmt(p.lastNurseVisit)}.`}</p>}
      <CarePlanSection p={p} />
      <InvoicesSection p={p} />
      <PaymentsSection p={p} />
      <CareTeam p={p} />
      <IntakeSection p={p} />
      <FamilyAccess p={p} />
    </Card>
  );
}

const SERVICE_CHOICES = SERVICE_LINES;

function EditDetails({ p, onDone }: { p: Patient; onDone: () => void }) {
  const [f, setF] = useState({ name: p.name, age: p.age ? String(p.age) : "", condition: p.condition, guardian: p.guardian, guardianPhone: p.guardianPhone, serviceLine: p.serviceLine });
  const save = async () => { if (await run(() => updatePatient({ data: { id: p.id, ...f } }))) onDone(); };
  return (
    <div className="mt-4 grid gap-3 rounded-md border border-border p-3 md:grid-cols-3">
      <label className="text-xs text-muted-foreground">Patient name<input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Age<input className={inputCls} inputMode="numeric" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Service
        <select className={inputCls} value={f.serviceLine} onChange={(e) => setF({ ...f, serviceLine: e.target.value as Patient["serviceLine"] })}>{SERVICE_CHOICES.map((l) => <option key={l}>{l}</option>)}</select>
      </label>
      <label className="text-xs text-muted-foreground md:col-span-3">Condition / hospital<input className={inputCls} value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Guardian (decision-maker)<input className={inputCls} value={f.guardian} onChange={(e) => setF({ ...f, guardian: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Guardian phone / WhatsApp<input className={inputCls} inputMode="tel" value={f.guardianPhone} onChange={(e) => setF({ ...f, guardianPhone: e.target.value })} /></label>
      <div className="flex items-end gap-2">
        <button className={btnCls} disabled={!f.name.trim()} onClick={save}>Save details</button>
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
      <p className="text-xs text-muted-foreground md:col-span-3">Family portal access uses the numbers under “Family portal access”, not this guardian number.</p>
    </div>
  );
}

const ROLE_LABEL = { caregiver: "Caregiver", backup: "Named backup" } as const;
const END_LABEL: Record<string, string> = { caregiver_left: "caregiver left", family_request: "family asked for a change", tier_change: "tier changed", care_closed: "care closed", reassigned: "reassigned", other: "other reason" };

// Current caregiver and backup, with Assign / Reassign / Remove, and the history of who cared for them.
function CareTeam({ p }: { p: Patient }) {
  const s = useStore()!;
  const [panel, setPanel] = useState<"caregiver" | "backup" | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const name = (id: string | null) => s.caregivers.find((c) => c.id === id)?.name;
  const history = s.assignments.filter((a) => a.patientId === p.id);
  const closed = careClosed(p.journeyStep);
  const assignable = canAssignCaregiver(p) && !closed;
  if (!assignable && history.length === 0) return null;
  return (
    <div className="mt-4 border-t border-border pt-4">
      <h4 className="text-sm font-medium">Care team</h4>
      {assignable && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(["caregiver", "backup"] as const).map((role) => {
            const current = role === "caregiver" ? p.caregiverId : p.backupId;
            return (
              <div key={role} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
                <span className="text-sm"><span className="text-xs text-muted-foreground">{ROLE_LABEL[role]}: </span>{current ? name(current) : <span className="text-muted-foreground">none</span>}</span>
                <button className="rounded-md border border-input px-3 py-1.5 text-xs font-medium hover:bg-muted" onClick={() => setPanel(panel === role ? null : role)}>
                  {current ? "Reassign" : "Assign"}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {panel && <ReassignPanel p={p} role={panel} onDone={() => setPanel(null)} />}
      {history.length > 0 && (
        <div className="mt-2">
          <button className="text-xs text-muted-foreground underline" onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}>
            {showHistory ? "Hide" : "Show"} caregiver history ({history.length})
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {history.map((a) => (
                <li key={a.id}>
                  <span className="text-foreground">{a.caregiverName}</span> · {ROLE_LABEL[a.role].toLowerCase()} · {fmt(a.startedAt)} – {a.endedAt ? `${fmt(a.endedAt)} (${END_LABEL[a.endReason ?? ""] ?? "ended"})` : "now"}{a.note && ` · “${a.note}”`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ReassignPanel({ p, role, onDone }: { p: Patient; role: "caregiver" | "backup"; onDone: () => void }) {
  const s = useStore()!;
  const current = role === "caregiver" ? p.caregiverId : p.backupId;
  const options = availableCaregivers(s.caregivers, s.patients, p, role);
  const [pick, setPick] = useState<string>("");
  const [reason, setReason] = useState<ReassignReason | "">("");
  const [note, setNote] = useState("");
  const replacing = !!current;
  const save = async (caregiverId: string | null) => {
    const ok = await run(() => assignCaregiver({ data: { id: p.id, caregiverId, role, ...(replacing ? { reason: reason as ReassignReason, note } : {}) } }));
    if (ok) onDone();
  };
  return (
    <div className="mt-3 rounded-md border border-primary/40 bg-secondary/40 p-3">
      <p className="text-sm font-medium">{replacing ? `Reassign ${ROLE_LABEL[role].toLowerCase()}` : `Assign ${ROLE_LABEL[role].toLowerCase()}`} for {p.name}</p>
      <p className="mt-1 text-xs text-muted-foreground">Showing caregivers qualified for {p.tier} who haven't left, least busy first.</p>
      {options.length === 0 ? (
        <p className="mt-3 text-sm text-destructive">No one available is qualified for {p.tier}. Add or train a caregiver on the Caregivers page.</p>
      ) : (
        <fieldset className="mt-3 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Choose a caregiver</legend>
          {options.map((c) => (
            <label key={c.id} className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${pick === c.id ? "border-primary bg-background" : "border-border bg-background/60"}`}>
              <input type="radio" name={`pick-${p.id}-${role}`} className="mt-1 accent-primary" checked={pick === c.id} onChange={() => setPick(c.id)} />
              <span className="min-w-0">
                <span className="block font-medium">{c.name}</span>
                <span className="block text-xs text-muted-foreground">{c.cadre} · {c.status}{c.languages && ` · ${c.languages}`} · {c.load === 0 ? "free now" : `covers ${c.load} other patient${c.load > 1 ? "s" : ""}`}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {replacing && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">Why the change? *
            <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value as ReassignReason)}>
              <option value="">Choose…</option>
              {(Object.keys(REASSIGN_REASONS) as ReassignReason[]).map((r) => <option key={r} value={r}>{REASSIGN_REASONS[r]}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Note (optional)
            <input className={inputCls} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. family prefers a Telugu speaker" />
          </label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={btnCls} disabled={!pick || (replacing && !reason)} onClick={() => save(pick)}>{replacing ? "Reassign" : "Assign"}</button>
        {replacing && role === "backup" && <button className="rounded-md border border-input px-3 py-2 text-sm" disabled={!reason} onClick={() => save(null)}>Remove backup</button>}
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

// Who can sign in to the family portal (/family) for this patient, by mobile number + SMS code.
function FamilyAccess({ p }: { p: Patient }) {
  const s = useStore()!;
  const contacts = s.familyContacts.filter((f) => f.patientId === p.id);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: p.guardian, relationship: "", phone: p.guardianPhone });
  const blocked = familyAccessBlockReason(p.intake);
  const add = async () => {
    if (await run(() => addFamilyContact({ data: { patientId: p.id, ...f } }))) {
      setF({ name: "", relationship: "", phone: "" });
      setOpen(false);
    }
  };
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Family portal access</h4>
        {!open && !blocked && <button className="text-xs text-primary underline" onClick={() => setOpen(true)}>Add family member</button>}
      </div>
      {blocked && <p className="mt-1 text-xs text-muted-foreground">{blocked}</p>}
      {contacts.length === 0 && !open && !blocked && <p className="mt-1 text-xs text-muted-foreground">No one can see this patient in the family portal yet.</p>}
      <ul className="mt-2 space-y-1">
        {contacts.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{c.name}{c.relationship && ` (${c.relationship})`} · {c.phone} · <span className="text-xs text-muted-foreground">{c.consentAt ? `signed in, consented ${fmt(c.consentAt)}` : "not signed in yet"}</span></span>
            <button className="text-xs text-muted-foreground underline" onClick={() => run(() => removeFamilyContact({ data: { id: c.id } }))}>Remove access</button>
          </li>
        ))}
      </ul>
      {open && (
        <div className="mt-3 grid gap-2 md:grid-cols-4">
          <input className={inputCls} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className={inputCls} placeholder="Relationship (e.g. Son)" value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} />
          <input className={inputCls} placeholder="Mobile, e.g. +1 408 555 0142" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <div className="flex gap-2">
            <button className={btnCls} disabled={!f.name.trim() || !f.phone.trim()} onClick={add}>Give access</button>
            <button className="text-xs text-muted-foreground underline" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <p className="text-xs text-muted-foreground md:col-span-4">They sign in at /family with this number and an SMS code. They see this patient's care team, daily reports, nurse visits and incident status, and can raise a concern.</p>
        </div>
      )}
    </div>
  );
}

const GENDERS: Intake["gender"][] = ["", "Female", "Male", "Other"];
const MOBILITY: Intake["mobility"][] = ["", "Walks independently", "Walks with support", "Wheelchair", "Bedbound"];

// Patient intake: recorded before any family member gets portal access.
function IntakeSection({ p }: { p: Patient }) {
  const missing = intakeMissing(p.intake);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Intake>({ ...blankIntake, ...p.intake });
  const set = <K extends keyof Intake>(k: K, v: Intake[K]) => setF({ ...f, [k]: v });
  const field = (k: keyof Intake, label: string, props: Record<string, string> = {}) => (
    <label className="text-xs text-muted-foreground">{label}
      <input className={inputCls} value={f[k]} onChange={(e) => set(k, e.target.value as never)} {...props} />
    </label>
  );
  const area = (k: keyof Intake, label: string) => (
    <label className="text-xs text-muted-foreground md:col-span-2">{label}
      <textarea rows={2} className={inputCls} value={f[k]} onChange={(e) => set(k, e.target.value as never)} />
    </label>
  );
  const save = async () => { if (await run(() => savePatientIntake({ data: { id: p.id, intake: f } }))) setOpen(false); };
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Patient intake {missing.length === 0 ? <Badge tone="primary">Complete</Badge> : <Badge>{p.intake ? "Incomplete" : "Not started"}</Badge>}</h4>
        {!open && <button className="text-xs text-primary underline" onClick={() => { setF({ ...blankIntake, ...p.intake }); setOpen(true); }}>{p.intake ? "Edit intake" : "Start intake"}</button>}
      </div>
      {!open && missing.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Still needed: {missing.join(", ")}.</p>}
      {open && (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {field("dateOfBirth", "Date of birth", { type: "date" })}
          <label className="text-xs text-muted-foreground">Gender
            <select className={inputCls} value={f.gender} onChange={(e) => set("gender", e.target.value as Intake["gender"])}>{GENDERS.map((g) => <option key={g} value={g}>{g || "—"}</option>)}</select>
          </label>
          {field("language", "Preferred language")}
          {area("address", "Home address *")}
          {field("pinCode", "PIN code *", { inputMode: "numeric", maxLength: "6" })}
          {area("conditions", "Medical conditions / diagnosis *")}
          {field("allergies", "Allergies * (or \"None\")")}
          {area("medications", "Current medicines")}
          <label className="text-xs text-muted-foreground">Mobility *
            <select className={inputCls} value={f.mobility} onChange={(e) => set("mobility", e.target.value as Intake["mobility"])}>{MOBILITY.map((m) => <option key={m} value={m}>{m || "—"}</option>)}</select>
          </label>
          {field("doctor", "Treating doctor / hospital")}
          {field("emergencyName", "Emergency contact name *")}
          {field("emergencyPhone", "Emergency contact phone *", { inputMode: "tel" })}
          <div className="flex items-end gap-2">
            <button className={btnCls} onClick={save}>Save intake</button>
            <button className="text-xs text-muted-foreground underline" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <p className="text-xs text-muted-foreground md:col-span-3">* Required before a family member can be given portal access. You can save a partial intake and finish it later.</p>
        </div>
      )}
    </div>
  );
}

const PLAN_TONE = { draft: "muted", sent: "amber", accepted: "green", declined: "red", superseded: "muted" } as const;
const PLAN_STATUS = { draft: "Draft", sent: "With the family", accepted: "Accepted", declined: "Declined", superseded: "Superseded" } as const;
const BLANK_PLAN: PlanFields = { goals: "", routine: "", shiftPattern: "", services: ["nurse_visits", "daily_report"], redFlags: "", startOn: null, package: "monthly", lineItems: [], discountPaise: 0, gstPercent: 0, validUntil: null, notes: "", priceNote: "" };

// Journey step 3: the written care plan and quote the family accepts before matching starts.
function CarePlanSection({ p }: { p: Patient }) {
  const s = useStore()!;
  const plans = s.carePlans.filter((c) => c.patientId === p.id);
  const current = plans.find((c) => c.status === "draft" || c.status === "sent") ?? plans[0] ?? null;
  const [editing, setEditing] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const closed = careClosed(p.journeyStep);
  if (p.journeyStep < 2 && plans.length === 0) return null;
  const open = current && (current.status === "draft" || current.status === "sent");
  const missing = current ? planMissing(current) : [];
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Care plan & quote {current && <><Badge tone={PLAN_TONE[current.status]}>{PLAN_STATUS[current.status]}</Badge> <span className="text-xs font-normal text-muted-foreground">v{current.version} · {rupees(current.totalPaise)}</span></>}</h4>
        {!closed && !editing && (
          <div className="flex flex-wrap gap-3 text-xs">
            {!current && p.journeyStep >= 2 && <button className="text-primary underline" onClick={() => setEditing(true)}>Create care plan & quote</button>}
            {open && <button className="text-primary underline" onClick={() => setEditing(true)}>Edit</button>}
            {current && <a className="text-primary underline" href={`/plan/${current.id}`} target="_blank" rel="noopener">Print / PDF</a>}
            {current && !open && <button className="text-primary underline" onClick={() => run(() => reviseCarePlan({ data: { patientId: p.id } }))}>Revise (new version)</button>}
          </div>
        )}
      </div>
      {!current && p.journeyStep === 3 && <p className="mt-1 text-xs text-muted-foreground">Needed before matching: write the plan and quote, then record the family's acceptance.</p>}
      {current && !editing && (
        <div className="mt-2 text-sm">
          {current.goals && <p><span className="text-xs text-muted-foreground">Goals: </span>{current.goals}</p>}
          <p className="text-xs text-muted-foreground">{[current.shiftPattern, PACKAGES[current.package], current.startOn && `starts ${fmt(current.startOn)}`, current.services.length > 0 && current.services.map(serviceLabel).join(", ")].filter(Boolean).join(" · ")}</p>
          {(() => { const pc = priceChanges(current.lineItems, current.discountPaise); return pc.negotiated ? <p className="mt-1 text-xs">Price: list {rupees(pc.listTotal)} → agreed {rupees(pc.agreedTotal)}{pc.saving > 0 && ` (saving ${rupees(pc.saving)})`}{current.priceNote && <span className="text-muted-foreground"> · why: {current.priceNote}</span>}</p> : null; })()}
          {current.status === "accepted" && <p className="mt-1 text-xs">Accepted by {current.acceptedBy} {current.acceptedMethod && `(${ACCEPT_METHODS[current.acceptedMethod].toLowerCase()})`} on {fmt(current.acceptedAt!)}</p>}
          {current.status === "declined" && <p className="mt-1 text-xs">Declined{current.declinedReason && `: ${current.declinedReason}`}</p>}
          {current.status === "accepted" && PACKAGE_DAYS[current.package] && <EarlyEnd plan={current} />}
          {open && missing.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Still needed before sending: {missing.join(", ")}.</p>}
          {open && !closed && (
            <div className="mt-3 flex flex-wrap gap-2">
              {current.status === "draft" && <button className={btnCls} disabled={missing.length > 0} onClick={() => run(() => sendCarePlan({ data: { id: current.id } }))}>Send to family</button>}
              <button className="rounded-md border border-input px-3 py-2 text-sm" disabled={missing.length > 0} onClick={() => setAccepting(true)}>Record acceptance</button>
              <button className="rounded-md border border-input px-3 py-2 text-sm text-muted-foreground" onClick={() => setDeclining(true)}>Declined</button>
            </div>
          )}
          {current.status === "sent" && <p className="mt-2 text-xs text-muted-foreground">The family can read and accept it in the family portal, or you can record their acceptance here. Share the printable version on WhatsApp or email if they prefer.</p>}
          {accepting && <AcceptForm plan={current} guardian={p.guardian} onDone={() => setAccepting(false)} />}
          {declining && <DeclineForm plan={current} onDone={() => setDeclining(false)} />}
        </div>
      )}
      {editing && <PlanEditor p={p} plan={open ? current : null} onDone={() => setEditing(false)} />}
      {plans.length > 1 && (
        <div className="mt-2">
          <button className="text-xs text-muted-foreground underline" onClick={() => setShowOld(!showOld)} aria-expanded={showOld}>{showOld ? "Hide" : "Show"} all versions ({plans.length})</button>
          {showOld && <ul className="mt-1 space-y-1 text-xs text-muted-foreground">{plans.map((c) => <li key={c.id}>v{c.version} · {PLAN_STATUS[c.status]} · {rupees(c.totalPaise)} · {fmt(c.updatedAt)} · <a className="underline" href={`/plan/${c.id}`} target="_blank" rel="noopener">view</a></li>)}</ul>}
        </div>
      )}
    </div>
  );
}

function AcceptForm({ plan, guardian, onDone }: { plan: CarePlan; guardian: string; onDone: () => void }) {
  const [by, setBy] = useState(guardian);
  const [method, setMethod] = useState<AcceptMethod>("phone");
  const save = async () => { if (await run(() => acceptCarePlan({ data: { id: plan.id, acceptedBy: by, method: method as Exclude<AcceptMethod, "family_portal"> } }))) onDone(); };
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
      <label className="text-xs text-muted-foreground">Accepted by *<input className={inputCls} value={by} onChange={(e) => setBy(e.target.value)} /></label>
      <label className="text-xs text-muted-foreground">How
        <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as AcceptMethod)}>
          {(Object.keys(ACCEPT_METHODS) as AcceptMethod[]).filter((m) => m !== "family_portal").map((m) => <option key={m} value={m}>{ACCEPT_METHODS[m]}</option>)}
        </select>
      </label>
      <button className={btnCls} disabled={!by.trim()} onClick={save}>Record acceptance</button>
      <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      <p className="w-full text-xs text-muted-foreground">Accepting v{plan.version} ({rupees(plan.totalPaise)}) unlocks matching (step 4). Any earlier accepted version is kept as superseded.</p>
    </div>
  );
}

function DeclineForm({ plan, onDone }: { plan: CarePlan; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const save = async () => { if (await run(() => declineCarePlan({ data: { id: plan.id, reason } }))) onDone(); };
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
      <label className="min-w-0 flex-1 text-xs text-muted-foreground">Why? (optional)<input className={inputCls} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. price; wants fewer hours" /></label>
      <button className={btnCls} onClick={save}>Mark declined</button>
      <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      <p className="w-full text-xs text-muted-foreground">You can revise and send a new version afterwards.</p>
    </div>
  );
}

type LineDraft = { label: string; qty: string; unit: string; price: string; priceItemId: string | null; listPricePaise: number | null };
const toDraft = (l: LineItem): LineDraft => ({ label: l.label, qty: String(l.qty), unit: l.unit, price: l.unitPricePaise ? String(l.unitPricePaise / 100) : "", priceItemId: l.priceItemId, listPricePaise: l.listPricePaise });
const BLANK_LINE: LineDraft = { label: "", qty: "1", unit: "", price: "", priceItemId: null, listPricePaise: null };

function PlanEditor({ p, plan, onDone }: { p: Patient; plan: CarePlan | null; onDone: () => void }) {
  const base: PlanFields = plan ?? { ...BLANK_PLAN, goals: p.intake?.conditions ? `Support recovery and daily living with: ${p.intake.conditions}` : "" };
  const [f, setF] = useState<PlanFields>(base);
  const [lines, setLines] = useState<LineDraft[]>(base.lineItems.length ? base.lineItems.map(toDraft) : [BLANK_LINE]);
  const [prices, setPrices] = useState<PriceItem[]>([]);
  useEffect(() => { getPriceList().then((all) => setPrices(all.filter((x) => x.active)), () => setPrices([])); }, []);
  const ordered = [...prices].sort((a, b) => Number(b.serviceLine === p.serviceLine) - Number(a.serviceLine === p.serviceLine) || a.sort - b.sort);
  const addFromList = (itemId: string) => {
    const it = prices.find((x) => x.id === itemId);
    if (!it) return;
    const line: LineDraft = { label: it.name, qty: "1", unit: it.unit, price: String(it.pricePaise / 100), priceItemId: it.id, listPricePaise: it.pricePaise };
    setLines([...lines.filter((l) => l.label.trim() || l.price), line]);
  };
  const [discount, setDiscount] = useState(base.discountPaise ? String(base.discountPaise / 100) : "");
  const set = <K extends keyof PlanFields>(k: K, v: PlanFields[K]) => setF({ ...f, [k]: v });
  const parsed = lines.filter((l) => l.label.trim() || l.price).map((l) => ({ label: l.label.trim(), qty: Math.max(1, parseInt(l.qty, 10) || 1), unit: l.unit.trim(), unitPricePaise: toPaise(l.price), priceItemId: l.priceItemId, listPricePaise: l.listPricePaise }));
  const badPrice = parsed.some((l) => l.unitPricePaise === null || !l.label) || toPaise(discount) === null;
  const items = parsed.filter((l): l is LineItem => l.unitPricePaise !== null);
  const totals = quoteTotals(items, toPaise(discount) ?? 0, f.gstPercent);
  const pc = priceChanges(items, toPaise(discount) ?? 0);
  const setLine = (i: number, patch: Partial<LineDraft>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const save = async () => {
    const ok = await run(() => saveCarePlan({ data: { patientId: p.id, plan: { ...f, lineItems: items, discountPaise: toPaise(discount) ?? 0 } } }));
    if (ok) onDone();
  };
  const area = (k: "goals" | "routine" | "redFlags" | "notes", label: string, placeholder: string) => (
    <label className="text-xs text-muted-foreground md:col-span-2">{label}<textarea rows={2} className={`${inputCls} resize-y`} value={f[k]} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} /></label>
  );
  return (
    <div className="mt-3 space-y-4 rounded-md border border-primary/40 p-3">
      <div className="grid gap-3 md:grid-cols-2">
        {area("goals", "Care goals *", "e.g. Safe recovery after hip replacement; walking with a frame in 4 weeks")}
        {area("routine", "Daily routine", "e.g. 7 am vitals and medicines, 9 am bath, 11 am walk, 2 pm physio…")}
        <label className="text-xs text-muted-foreground">Shift pattern *
          <select className={inputCls} value={f.shiftPattern} onChange={(e) => set("shiftPattern", e.target.value as PlanFields["shiftPattern"])}>
            <option value="">Choose…</option>{SHIFT_PATTERNS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Proposed start date *<input type="date" className={inputCls} value={f.startOn ?? ""} onChange={(e) => set("startOn", e.target.value || null)} /></label>
        {area("redFlags", "Red flags — when to call the nurse / 108", "e.g. Oxygen below 92%, chest pain, fall, high fever")}
      </div>
      <fieldset>
        <legend className="text-xs font-medium">What's included *</legend>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {PLAN_SERVICES.map((sv) => (
            <label key={sv.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
              <input type="checkbox" className="accent-primary" checked={f.services.includes(sv.id)} onChange={() => set("services", f.services.includes(sv.id) ? f.services.filter((x) => x !== sv.id) : [...f.services, sv.id])} />{sv.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <div className="flex flex-wrap items-end gap-3">
          <p className="text-xs font-medium">Quote *</p>
          <label className="text-xs text-muted-foreground">Package
            <select className={inputCls} value={f.package} onChange={(e) => set("package", e.target.value as PackageKey)}>{(Object.keys(PACKAGES) as PackageKey[]).map((k) => <option key={k} value={k}>{PACKAGES[k]}</option>)}</select>
          </label>
        </div>
        <datalist id={`presets-${p.id}`}>{LINE_PRESETS.map((x) => <option key={x} value={x} />)}</datalist>
        <div className="mt-2 space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_64px_90px_110px_auto] items-end gap-2">
              <label className="text-xs text-muted-foreground">Item<input list={`presets-${p.id}`} className={inputCls} value={l.label} placeholder="Pick or type" onChange={(e) => setLine(i, { label: e.target.value })} /></label>
              <label className="text-xs text-muted-foreground">Qty<input inputMode="numeric" className={inputCls} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, "") })} /></label>
              <label className="text-xs text-muted-foreground">Unit<input className={inputCls} value={l.unit} placeholder="shifts" onChange={(e) => setLine(i, { unit: e.target.value })} /></label>
              <label className="text-xs text-muted-foreground">Price each (₹)<input inputMode="decimal" className={inputCls} value={l.price} placeholder="0" onChange={(e) => setLine(i, { price: e.target.value })} /></label>
              <button className="pb-2 text-xs text-muted-foreground underline" aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>
              {l.listPricePaise !== null && (() => { const agreed = toPaise(l.price); const diff = agreed !== null && agreed !== l.listPricePaise; return <p className={`col-span-5 -mt-1 text-[11px] ${diff ? "text-amber-700" : "text-muted-foreground"}`}>Price list: {rupees(l.listPricePaise)}{diff && agreed !== null && ` → agreed ${rupees(agreed)} (${agreed < l.listPricePaise ? "−" : "+"}${rupees(Math.abs(agreed - l.listPricePaise))} each)`}</p>; })()}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {ordered.length > 0 && (
              <select aria-label="Add from price list" className={`${inputCls} max-w-xs`} value="" onChange={(e) => addFromList(e.target.value)}>
                <option value="">+ Add from price list…</option>
                {ordered.map((x) => <option key={x.id} value={x.id}>{x.name} — {rupees(x.pricePaise)}{x.unit && ` / ${x.unit}`}{x.serviceLine && x.serviceLine !== p.serviceLine ? ` (${x.serviceLine})` : ""}</option>)}
              </select>
            )}
            <button className="text-xs text-primary underline" onClick={() => setLines([...lines, BLANK_LINE])}>+ Add custom line</button>
            {ordered.length === 0 && <span className="text-xs text-muted-foreground">No price list yet — an admin can add standard prices on the Price list page.</span>}
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground">Discount (₹)<input inputMode="decimal" className={inputCls} value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">GST
            <select className={inputCls} value={f.gstPercent} onChange={(e) => set("gstPercent", Number(e.target.value) as PlanFields["gstPercent"])}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
          </label>
          <label className="text-xs text-muted-foreground">Quote valid until<input type="date" className={inputCls} value={f.validUntil ?? ""} onChange={(e) => set("validUntil", e.target.value || null)} /></label>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Which GST rate applies is for your CA to confirm. Prices aren't built in — type each amount.</p>
        <dl className="mt-3 grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{rupees(totals.subtotal)}</dd>
          {totals.discount > 0 && <><dt className="text-muted-foreground">Discount</dt><dd className="text-right">− {rupees(totals.discount)}</dd></>}
          {f.gstPercent > 0 && <><dt className="text-muted-foreground">GST {f.gstPercent}%</dt><dd className="text-right">{rupees(totals.gst)}</dd></>}
          <dt className="font-medium">Total</dt><dd className="text-right font-medium">{rupees(totals.total)}</dd>
        </dl>
        {pc.negotiated && (
          <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/30">
            <p className="text-xs font-medium">Negotiated price: list {rupees(pc.listTotal)} → agreed {rupees(pc.agreedTotal)}{pc.saving > 0 ? ` · saving ${rupees(pc.saving)} (${Math.round((pc.saving / Math.max(1, pc.listTotal)) * 100)}%)` : pc.saving < 0 ? ` · ${rupees(-pc.saving)} above list` : ""}</p>
            <label className="mt-2 block text-xs text-muted-foreground">Why the price differs — who agreed and what was discussed * (internal, not shown to the family)
              <textarea rows={2} maxLength={1000} className={`${inputCls} resize-y`} value={f.priceNote} onChange={(e) => set("priceNote", e.target.value)} placeholder="e.g. Agreed with the son (Kiran) on the call 3 Dec: 10% off for a 3-month commitment, approved by Pavan" />
            </label>
          </div>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2">{area("notes", "Notes for the family", "e.g. Price is for 30 days; extra days charged per shift. Equipment delivered the day before.")}</div>
      {badPrice && <p className="text-xs text-destructive">Check the quote: every line needs a description and a valid price (numbers only, e.g. 1500 or 1500.50).</p>}
      <div className="flex gap-2">
        <button className={btnCls} disabled={badPrice} onClick={save}>Save draft</button>
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
      {plan?.status === "sent" && <p className="text-xs text-muted-foreground">Saving changes takes it back to draft — send it to the family again afterwards.</p>}
    </div>
  );
}

// A 7/15/30-day package ended early (policy B4): days used at the standard daily rate, 2 days' notice
// (waivable only with a written reason), care charge capped at what was paid; dues/damage deducted.
function EarlyEnd({ plan }: { plan: CarePlan }) {
  const s = useStore()!;
  const staff = useSignedInStaff();
  const all = s.settlements.filter((x) => x.carePlanId === plan.id);
  const settled = all.find((x) => !x.voidedAt);
  const voided = all.filter((x) => x.voidedAt);
  const [open, setOpen] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const doVoid = async () => { if (settled && await run(() => voidCarePlanSettlement({ data: { id: settled.id, reason } }))) { setVoiding(false); setReason(""); } };
  const history = voided.length > 0 && (
    <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">{voided.map((v) => <li key={v.id}>Voided settlement of {fmt(v.createdAt)} ({v.voidReason}{v.voidedBy && ` — ${v.voidedBy}`}) · <a className="underline" href={`/settlement/${v.id}`} target="_blank" rel="noopener">view</a></li>)}</ul>
  );
  if (settled) {
    return (
      <div className="mt-2 rounded-md border border-border bg-muted/40 p-2 text-xs">
        <p><span className="font-medium">Package ended early</span> on {fmt(settled.endedOn)} after {settled.daysUsed} of {settled.packageDays} days · care charge {rupees(settled.careChargePaise)}{settled.otherDeductionsPaise > 0 && ` · deductions ${rupees(settled.otherDeductionsPaise)}`} · {settled.balanceDuePaise > 0 ? <strong>family owes {rupees(settled.balanceDuePaise)}</strong> : <strong>refund {rupees(settled.refundPaise)}</strong>}</p>
        <div className="mt-1 flex flex-wrap gap-3">
          <a className="text-primary underline" href={`/settlement/${settled.id}`} target="_blank" rel="noopener">Print statement</a>
          {staff?.role === "admin" && !voiding && <button className="text-muted-foreground underline" onClick={() => setVoiding(true)}>Void to correct…</button>}
        </div>
        <RefundNotices settlementId={settled.id} />
        {voiding && (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-muted-foreground">Why is it wrong? *<input className={inputCls} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Days used should be 8 — 2 hospital days missed" /></label>
            <button className="rounded-md bg-destructive px-3 py-2 text-xs font-medium text-destructive-foreground" disabled={!reason.trim()} onClick={doVoid}>Void settlement</button>
            <button className="underline" onClick={() => setVoiding(false)}>Cancel</button>
            <p className="w-full text-muted-foreground">The voided statement stays on record. Then record the corrected settlement; refunds already paid are counted against it.</p>
          </div>
        )}
        {history}
      </div>
    );
  }
  return (
    <div className="mt-2">
      {open ? <EarlyEndForm plan={plan} onDone={() => setOpen(false)} /> : <button className="text-xs text-primary underline" onClick={() => setOpen(true)}>{voided.length ? "Record the corrected settlement…" : "End package early…"}</button>}
      {history}
    </div>
  );
}

function EarlyEndForm({ plan, onDone }: { plan: CarePlan; onDone: () => void }) {
  const packageDays = PACKAGE_DAYS[plan.package]!;
  const today = todayIST();
  const [endedOn, setEndedOn] = useState(today);
  const maxDays = plan.startOn ? Math.min(packageDays, daysUsed(plan.startOn, endedOn)) : packageDays;
  const [used, setUsed] = useState(String(maxDays));
  const st = useStore()!;
  const received = ledgerTotals(st.payments.filter((x) => x.carePlanId === plan.id)).received;
  const [paid, setPaid] = useState(String((received > 0 ? received : plan.totalPaise) / 100));
  const [daily, setDaily] = useState(String(standardDailyPaise(plan.lineItems, packageDays) / 100));
  const [waive, setWaive] = useState(false);
  const [waiverNote, setWaiverNote] = useState("");
  const [other, setOther] = useState("");
  const [otherNote, setOtherNote] = useState("");
  const nums = { used: parseInt(used, 10), paid: toPaise(paid), daily: toPaise(daily), other: toPaise(other) };
  const bad = !Number.isFinite(nums.used) || nums.used < 0 || nums.used > maxDays || nums.paid === null || nums.daily === null || nums.other === null;
  const r = bad ? null : earlyEndSettlement({ packageDays, daysUsed: nums.used, paidPaise: nums.paid!, standardDailyPaise: nums.daily!, noticeWaived: waive, otherDeductionsPaise: nums.other! });
  const missing = (waive && !waiverNote.trim()) || ((nums.other ?? 0) > 0 && !otherNote.trim());
  const save = async () => {
    if (!r) return;
    const ok = await run(() => settleCarePlan({ data: { carePlanId: plan.id, endedOn, daysUsed: nums.used, paidPaise: nums.paid!, standardDailyPaise: nums.daily!, noticeWaived: waive, waiverNote, otherDeductionsPaise: nums.other!, deductionNote: otherNote } }));
    if (ok) onDone();
  };
  return (
    <div className="mt-3 space-y-3 rounded-md border border-amber-300 p-3">
      <p className="text-sm font-medium">End the {packageDays}-day package early</p>
      <p className="text-xs text-muted-foreground">Policy B4: the package discount is lost — days used are charged at the standard daily rate, plus {EARLY_END_NOTICE_DAYS} days' notice. The care charge never exceeds what was paid.</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-xs text-muted-foreground">Last day of care<input type="date" min={plan.startOn ?? undefined} max={today} className={inputCls} value={endedOn} onChange={(e) => { setEndedOn(e.target.value); if (plan.startOn && e.target.value) setUsed(String(Math.min(packageDays, daysUsed(plan.startOn, e.target.value)))); }} /></label>
        <label className="text-xs text-muted-foreground">Days used (of {packageDays}){plan.startOn && <span className="block">from {fmt(plan.startOn)}; less any paused days</span>}<input inputMode="numeric" className={inputCls} value={used} onChange={(e) => setUsed(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="text-xs text-muted-foreground">Amount paid (₹){received > 0 ? <span className="block">received per the ledger</span> : <span className="block">no payments recorded — quote total</span>}<input inputMode="decimal" className={inputCls} value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
        <label className="text-xs text-muted-foreground">Standard daily rate (₹)<input inputMode="decimal" className={inputCls} value={daily} onChange={(e) => setDaily(e.target.value)} /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={waive} onChange={(e) => setWaive(e.target.checked)} />Waive the notice charge</label>
          {waive && <input className={`${inputCls} mt-1`} maxLength={500} value={waiverNote} onChange={(e) => setWaiverNote(e.target.value)} placeholder="Reason and who approved (required, logged)" />}
        </div>
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <label className="text-xs text-muted-foreground">Other deductions (₹)<input inputMode="decimal" className={inputCls} value={other} placeholder="0" onChange={(e) => setOther(e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">For what{(nums.other ?? 0) > 0 && " *"}<input className={inputCls} maxLength={500} value={otherNote} onChange={(e) => setOtherNote(e.target.value)} placeholder="Unpaid dues, equipment damage…" /></label>
        </div>
      </div>
      {bad && <p className="text-xs text-destructive">Check the numbers: days used must be 0–{maxDays}, amounts must be numbers.</p>}
      {r && (
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Care used: {r.daysUsed} days × {rupees(nums.daily!)}</dt><dd className="text-right">{rupees(r.usedCharge)}</dd>
          <dt className="text-muted-foreground">Notice: {r.noticeDays} days{waive && " (waived)"}</dt><dd className="text-right">{rupees(r.noticeCharge)}</dd>
          <dt className="text-muted-foreground">Care charge{r.capped && " (capped at amount paid)"}</dt><dd className="text-right">{rupees(r.careCharge)}</dd>
          {r.otherDeductions > 0 && <><dt className="text-muted-foreground">Other deductions</dt><dd className="text-right">{rupees(r.otherDeductions)}</dd></>}
          <dt className="font-medium">{r.balanceDue > 0 ? "Family owes" : "Refund to family"}</dt><dd className="text-right font-medium">{rupees(r.balanceDue > 0 ? r.balanceDue : r.refund)}</dd>
          {r.discountLost > 0 && <p className="col-span-2 text-xs text-muted-foreground">Includes {rupees(r.discountLost)} of package discount lost by ending early.</p>}
        </dl>
      )}
      <div className="flex gap-2">
        <button className={btnCls} disabled={!r || missing} onClick={save}>Record settlement</button>
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
      <p className="text-xs text-muted-foreground">Once recorded, it can't be changed. Refund within 7 working days to the payer's original payment method (B6). Then advance the patient to Closure when care has ended.</p>
    </div>
  );
}

const KIND_LABEL = { received: "Received", refund: "Refund", reversal: "Reversal" } as const;

// Money in and out for this patient (append-only ledger) and where any settlement stands against it.
function PaymentsSection({ p }: { p: Patient }) {
  const s = useStore()!;
  const staff = useSignedInStaff();
  const admin = staff?.role === "admin";
  const entries = s.payments.filter((x) => x.patientId === p.id);
  const plans = s.carePlans.filter((c) => c.patientId === p.id && (c.status === "accepted" || c.status === "superseded"));
  const [form, setForm] = useState<"received" | "refund" | null>(null);
  const [reversing, setReversing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  if (plans.length === 0 && entries.length === 0) return null;
  const t = ledgerTotals(entries);
  const today = todayIST();
  const statuses = s.settlements.filter((x) => x.patientId === p.id && !x.voidedAt).map((x) => ({ x, st: settlementStatus(x, entries.filter((e) => e.carePlanId === x.carePlanId), today) }));
  const reverse = async (id: string) => { if (await run(() => reversePaymentEntry({ data: { id, reason } }))) { setReversing(null); setReason(""); } };
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Payments <span className="text-xs font-normal text-muted-foreground">received {rupees(t.received)} · refunded {rupees(t.refunded)} · net {rupees(t.net)}</span></h4>
        {!form && (
          <div className="flex flex-wrap gap-3 text-xs">
            <button className="text-primary underline" onClick={() => setForm("received")}>Record payment received</button>
            {admin && <button className="text-primary underline" onClick={() => setForm("refund")}>Record refund</button>}
          </div>
        )}
      </div>
      {statuses.map(({ x, st }) => (
        <p key={x.id} className="mt-1 text-xs">
          {st.refundOwed > 0 && <><Badge tone={st.refundOverdue ? "red" : "amber"}>{st.refundOverdue ? "Refund overdue" : "Refund due"}</Badge> {rupees(st.refundOwed)} by {fmt(st.refundDueBy)} (settlement of {fmt(x.createdAt)}).</>}
          {st.refundOwed === 0 && x.refundPaise > 0 && <><Badge tone="green">Refund paid</Badge> {rupees(st.refunded)}.</>}
          {st.overRefunded > 0 && <><Badge tone="red">Over-refunded</Badge> {rupees(st.overRefunded)} more than the settlement — recover it or reverse the entry.</>}
          {st.familyOwes > 0 && <><Badge tone="amber">Family owes</Badge> {rupees(st.familyOwes)}.</>}
        </p>
      ))}
      {form && <PaymentForm p={p} kind={form} plans={plans} onDone={() => setForm(null)} />}
      {entries.length > 0 && (
        <ul className="mt-2 divide-y divide-border text-xs">
          {entries.map((e) => {
            const reversed = isReversed(e, entries);
            return (
              <li key={e.id} className={`flex flex-wrap items-center justify-between gap-2 py-1.5 ${reversed ? "text-muted-foreground line-through" : ""}`}>
                <span>{fmt(e.paidOn)} · <strong className="font-medium">{KIND_LABEL[e.kind]}</strong> {e.kind === "refund" ? "−" : e.kind === "reversal" ? "↺" : "+"}{rupees(e.amountPaise)} · {PAYMENT_METHODS[e.method]} · ref {e.reference}{e.invoiceRef && ` · invoice ${e.invoiceRef}`}{e.note && ` · ${e.note}`}{e.recordedBy && ` · ${e.recordedBy}`}</span>
                <span className="flex gap-3 no-underline">
                  {e.kind === "received" && !reversed && <a className="text-primary underline" href={`/receipt/${e.id}`} target="_blank" rel="noopener">Receipt</a>}
                  {admin && e.kind !== "reversal" && !reversed && reversing !== e.id && <button className="text-muted-foreground underline" onClick={() => setReversing(e.id)}>Reverse…</button>}
                </span>
                {reversing === e.id && (
                  <span className="flex w-full flex-wrap items-end gap-2 no-underline">
                    <input className={`${inputCls} max-w-sm`} maxLength={500} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="Why? e.g. Entered twice / wrong amount" aria-label="Reason for reversal" />
                    <button className="rounded-md bg-destructive px-3 py-2 text-xs font-medium text-destructive-foreground" disabled={!reason.trim()} onClick={() => reverse(e.id)}>Reverse entry</button>
                    <button className="underline" onClick={() => setReversing(null)}>Cancel</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">Entries can't be edited or deleted — an admin reverses a wrong entry with a reason. GST invoices are made in the accounting software; type the invoice number here.</p>
    </div>
  );
}

function PaymentForm({ p, kind, plans, onDone }: { p: Patient; kind: "received" | "refund"; plans: CarePlan[]; onDone: () => void }) {
  const st = useStore()!;
  const today = todayIST();
  const open = st.invoices.filter((i) => i.patientId === p.id && i.status === "issued").map((i) => ({ i, s: invoiceStatus(i, st.payments, today) })).filter((x) => x.s.balance > 0).sort((a, b) => a.i.dueOn.localeCompare(b.i.dueOn));
  const [invoiceId, setInvoiceId] = useState(kind === "received" ? open[0]?.i.id ?? "" : "");
  const [f, setF] = useState({ amount: "", method: "upi" as PaymentMethod, reference: "", paidOn: todayIST(), payer: kind === "received" ? p.guardian : "", invoiceRef: "", note: "", planId: plans.find((c) => c.status === "accepted")?.id ?? "" });
  const amount = toPaise(f.amount);
  const save = async () => {
    if (!amount) return;
    const ok = await run(() => addPayment({ data: { patientId: p.id, carePlanId: f.planId || null, kind, amountPaise: amount, method: f.method, reference: f.reference, paidOn: f.paidOn, payer: f.payer, invoiceRef: f.invoiceRef, note: f.note, invoiceId: invoiceId || null } }));
    if (ok) onDone();
  };
  return (
    <div className="mt-2 grid gap-2 rounded-md border border-border p-3 sm:grid-cols-4">
      <p className="text-sm font-medium sm:col-span-4">{kind === "received" ? "Payment received from the family" : "Refund paid to the family"}</p>
      <label className="text-xs text-muted-foreground">Amount (₹) *<input inputMode="decimal" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Date *<input type="date" max={todayIST()} className={inputCls} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Method
        <select className={inputCls} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as PaymentMethod })}>{(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_METHODS[m]}</option>)}</select>
      </label>
      <label className="text-xs text-muted-foreground">UTR / transaction ref *<input className={inputCls} maxLength={100} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">{kind === "received" ? "Paid by" : "Paid to"}<input className={inputCls} maxLength={100} value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">For care plan
        <select className={inputCls} value={f.planId} onChange={(e) => setF({ ...f, planId: e.target.value })}><option value="">Not linked</option>{plans.map((c) => <option key={c.id} value={c.id}>v{c.version} · {rupees(c.totalPaise)}{c.status === "superseded" ? " (old)" : ""}</option>)}</select>
      </label>
      {kind === "received" && open.length > 0 && (
        <label className="text-xs text-muted-foreground">Apply to invoice
          <select className={inputCls} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}><option value="">Not against an invoice</option>{open.map(({ i, s }) => <option key={i.id} value={i.id}>{i.number} · balance {rupees(s.balance)}</option>)}</select>
        </label>
      )}
      <label className="text-xs text-muted-foreground">GST invoice no. (accounts)<input className={inputCls} maxLength={60} value={f.invoiceRef} onChange={(e) => setF({ ...f, invoiceRef: e.target.value })} /></label>
      <label className="text-xs text-muted-foreground">Note<input className={inputCls} maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      {amount === null && <p className="text-xs text-destructive sm:col-span-4">Enter the amount as a number.</p>}
      <div className="flex gap-2 sm:col-span-4">
        <button className={btnCls} disabled={!amount || f.reference.trim().length < 3} onClick={save}>{kind === "received" ? "Record payment" : "Record refund"}</button>
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

const STAGE_TONE: Record<InvoiceStage, "muted" | "green" | "primary" | "amber" | "red"> = { cancelled: "muted", paid: "green", due: "primary", reminder: "amber", call: "red", pause_notice: "red" };

// Invoices with due dates (B1/B2): what's billed, paid and overdue, and the next follow-up step.
function InvoicesSection({ p }: { p: Patient }) {
  const s = useStore()!;
  const staff = useSignedInStaff();
  const plan = s.carePlans.find((c) => c.patientId === p.id && c.status === "accepted");
  const invoices = s.invoices.filter((i) => i.patientId === p.id);
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  if (!plan && invoices.length === 0) return null;
  const today = todayIST();
  const late = lateInLastSixMonths(invoices.filter((i) => i.status === "issued"), s.payments, today);
  const cancel = async (id: string) => { if (await run(() => cancelInvoiceFn({ data: { id, reason } }))) { setCancelling(null); setReason(""); } };
  const outstanding = invoices.filter((i) => i.status === "issued").reduce((sum, i) => sum + invoiceStatus(i, s.payments, today).balance, 0);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Invoices {invoices.length > 0 && <span className="text-xs font-normal text-muted-foreground">outstanding {rupees(outstanding)}</span>}</h4>
        {plan && !creating && <button className="text-xs text-primary underline" onClick={() => setCreating(true)}>Create invoice</button>}
      </div>
      {late >= 2 && <p className="mt-1 text-xs"><Badge tone="red">{late} late payments in 6 months</Badge> Move this family to paying 14 days in advance (policy B2).</p>}
      {invoices.length > 0 && <ReminderHold p={p} />}
      {creating && plan && <InvoiceForm p={p} plan={plan} existing={invoices} onDone={() => setCreating(false)} />}
      {invoices.length > 0 && (
        <ul className="mt-2 divide-y divide-border text-xs">
          {invoices.map((i) => {
            const st = invoiceStatus(i, s.payments, today);
            return (
              <li key={i.id} className={`flex flex-wrap items-center justify-between gap-2 py-1.5 ${i.status === "cancelled" ? "text-muted-foreground" : ""}`}>
                <span><strong className="font-medium">{i.number}</strong> · {fmt(i.periodStart)} – {fmt(i.periodEnd)}{i.extra && " (extra)"} · {rupees(i.totalPaise)} · paid {rupees(st.paid)}{st.balance > 0 && i.status === "issued" && ` · balance ${rupees(st.balance)} due ${fmt(i.dueOn)}`}{i.status === "cancelled" && ` · cancelled: ${i.cancelReason}`}</span>
                <span className="flex items-center gap-3">
                  <Badge tone={STAGE_TONE[st.stage]}>{STAGE_LABEL[st.stage]}</Badge>
                  <a className="text-primary underline" href={`/invoice/${i.id}`} target="_blank" rel="noopener">Print</a>
                  {staff?.role === "admin" && i.status === "issued" && cancelling !== i.id && <button className="text-muted-foreground underline" onClick={() => setCancelling(i.id)}>Cancel…</button>}
                </span>
                {i.status === "issued" && st.balance > 0 && <InvoiceReminders invoiceId={i.id} daysOverdue={st.daysOverdue} />}
                {cancelling === i.id && (
                  <span className="flex w-full flex-wrap items-end gap-2">
                    <input className={`${inputCls} max-w-sm`} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? e.g. Wrong number of days — re-issued" aria-label="Reason for cancelling" />
                    <button className="rounded-md bg-destructive px-3 py-2 text-xs font-medium text-destructive-foreground" disabled={!reason.trim()} onClick={() => cancel(i.id)}>Cancel invoice</button>
                    <button className="underline" onClick={() => setCancelling(null)}>Keep it</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">Due {INVOICE_DUE_DAYS} days after the invoice date. Automatic WhatsApp reminders (09:30 daily, to family members who agreed to WhatsApp): on the due date, day 1 and day 3 overdue; staff are emailed to call on day 3 and to decide on the 48 h pause notice from day 7 (B2). Issued invoices can't be edited — an admin cancels with a reason and you issue a new one.</p>
    </div>
  );
}

type InvLine = { label: string; qty: string; unit: string; price: string };

function defaultPeriod(p: Patient, plan: CarePlan, existing: Invoice[], today: string) {
  const billed = existing.filter((i) => i.status === "issued" && !i.extra).map((i) => i.periodEnd).sort().at(-1);
  const start = billed ? addDays(billed, 1) : plan.startOn ?? today;
  const days = PACKAGE_DAYS[plan.package];
  if (days) return { start, end: addDays(start, days - 1) };
  if (plan.package === "per_shift") return { start, end: today < start ? start : today };
  if (plan.package === "one_time") return { start, end: start };
  const y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start, end: `${start.slice(0, 8)}${String(last).padStart(2, "0")}` }; // to the end of that month
}

function InvoiceForm({ p, plan, existing, onDone }: { p: Patient; plan: CarePlan; existing: Invoice[]; onDone: () => void }) {
  const s = useStore()!;
  const today = todayIST();
  const d = defaultPeriod(p, plan, existing, today);
  const [period, setPeriod] = useState(d);
  const shiftsIn = (a: string, b: string) => s.shifts.filter((x) => x.patientId === p.id && x.date.slice(0, 10) >= a && x.date.slice(0, 10) <= b).length;
  const initialLines = (): InvLine[] => plan.lineItems.map((l) => ({ label: l.label, qty: String(plan.package === "per_shift" ? Math.max(1, shiftsIn(d.start, d.end)) : l.qty), unit: l.unit, price: String(l.unitPricePaise / 100) }));
  const [lines, setLines] = useState<InvLine[]>(initialLines);
  const [issuedOn, setIssuedOn] = useState(today);
  const [dueOn, setDueOn] = useState(addDays(today, INVOICE_DUE_DAYS));
  const [billTo, setBillTo] = useState(p.guardian || p.name);
  const [discount, setDiscount] = useState(plan.discountPaise ? String(plan.discountPaise / 100) : "");
  const [gst, setGst] = useState<0 | 5 | 12 | 18>(plan.gstPercent);
  const [notes, setNotes] = useState("");
  const [extra, setExtra] = useState(false);
  const [notifyFamily, setNotifyFamily] = useState(true);
  const parsed = lines.filter((l) => l.label.trim() || l.price).map((l) => ({ label: l.label.trim(), qty: Math.max(1, parseInt(l.qty, 10) || 1), unit: l.unit.trim(), unitPricePaise: toPaise(l.price), priceItemId: null as string | null, listPricePaise: null as number | null }));
  const bad = parsed.length === 0 || parsed.some((l) => l.unitPricePaise === null || !l.label) || toPaise(discount) === null;
  const items = parsed.filter((l): l is LineItem => l.unitPricePaise !== null);
  const t = invoiceTotals(items, toPaise(discount) ?? 0, gst);
  const setLine = (i: number, patch: Partial<InvLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const save = async () => {
    const ok = await run(() => issueInvoice({ data: { patientId: p.id, carePlanId: plan.id, issuedOn, periodStart: period.start, periodEnd: period.end, dueOn, billTo, lineItems: items, discountPaise: toPaise(discount) ?? 0, gstPercent: gst, notes, extra, notifyFamily } }));
    if (ok) onDone();
  };
  return (
    <div className="mt-2 space-y-3 rounded-md border border-primary/40 p-3">
      <p className="text-sm font-medium">New invoice <span className="text-xs font-normal text-muted-foreground">from care plan v{plan.version} ({PACKAGES[plan.package]}) — check quantities for paused days or extras</span></p>
      <div className="grid gap-3 sm:grid-cols-5">
        <label className="text-xs text-muted-foreground">Period from<input type="date" className={inputCls} value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">to<input type="date" className={inputCls} value={period.end} onChange={(e) => setPeriod({ ...period, end: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Invoice date<input type="date" max={today} className={inputCls} value={issuedOn} onChange={(e) => { setIssuedOn(e.target.value); setDueOn(addDays(e.target.value, INVOICE_DUE_DAYS)); }} /></label>
        <label className="text-xs text-muted-foreground">Due on<input type="date" min={issuedOn} className={inputCls} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
        <label className="text-xs text-muted-foreground">Bill to<input className={inputCls} maxLength={200} value={billTo} onChange={(e) => setBillTo(e.target.value)} /></label>
      </div>
      {plan.package === "per_shift" && <p className="text-xs text-muted-foreground">{shiftsIn(period.start, period.end)} shifts logged in this period (daily care log).</p>}
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_64px_90px_110px_auto] items-end gap-2">
            <label className="text-xs text-muted-foreground">Item<input className={inputCls} value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} /></label>
            <label className="text-xs text-muted-foreground">Qty<input inputMode="numeric" className={inputCls} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="text-xs text-muted-foreground">Unit<input className={inputCls} value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} /></label>
            <label className="text-xs text-muted-foreground">Price each (₹)<input inputMode="decimal" className={inputCls} value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} /></label>
            <button className="pb-2 text-xs text-muted-foreground underline" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button className="text-xs text-primary underline" onClick={() => setLines([...lines, { label: "", qty: "1", unit: "", price: "" }])}>+ Add line (extra hours, equipment, consumables…)</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-xs text-muted-foreground">Discount (₹)<input inputMode="decimal" className={inputCls} value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value)} /></label>
        <label className="text-xs text-muted-foreground">GST
          <select className={inputCls} value={gst} onChange={(e) => setGst(Number(e.target.value) as 0 | 5 | 12 | 18)}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
        </label>
        <label className="text-xs text-muted-foreground sm:col-span-2">Note on the invoice<input className={inputCls} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Includes 2 paused hospital days at no charge" /></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={extra} onChange={(e) => setExtra(e.target.checked)} />Extra invoice — may overlap a period already billed (extra hours, equipment)</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={notifyFamily} onChange={(e) => setNotifyFamily(e.target.checked)} />Send to the family on WhatsApp now (family members who agreed to WhatsApp)</label>
      <dl className="grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{rupees(t.subtotal)}</dd>
        {t.discount > 0 && <><dt className="text-muted-foreground">Discount</dt><dd className="text-right">− {rupees(t.discount)}</dd></>}
        {gst > 0 && <><dt className="text-muted-foreground">GST {gst}%</dt><dd className="text-right">{rupees(t.gst)}</dd></>}
        <dt className="font-medium">Total</dt><dd className="text-right font-medium">{rupees(t.total)}</dd>
      </dl>
      {bad && <p className="text-xs text-destructive">Every line needs a description and a valid price.</p>}
      <div className="flex gap-2">
        <button className={btnCls} disabled={bad || t.total <= 0 || !billTo.trim()} onClick={save}>Issue invoice</button>
        <button className="text-xs text-muted-foreground underline" onClick={onDone}>Cancel</button>
      </div>
      <p className="text-xs text-muted-foreground">Once issued it gets the next invoice number and can't be edited.</p>
    </div>
  );
}

// Reminders sent for one unpaid invoice, plus "send now" and the human-sent 48 h pause notice.
function InvoiceReminders({ invoiceId, daysOverdue }: { invoiceId: string; daysOverdue: number }) {
  const s = useStore()!;
  const sent = s.reminders.filter((r) => r.invoiceId === invoiceId);
  const noticeSent = sent.some((r) => r.kind === "pause_notice");
  const [confirmPause, setConfirmPause] = useState(false);
  return (
    <span className="block w-full pl-2 text-[11px] text-muted-foreground">
      {sent.length > 0 && <span className="block">{sent.map((r) => `${REMINDER_LABEL[r.kind]} ${fmt(r.sentAt)}${r.sentBy ? ` by ${r.sentBy}` : ""}${r.kind !== "pause_staff_alert" ? ` (${r.recipients} sent)` : ""}`).join(" · ")}</span>}
      <span className="mt-0.5 flex flex-wrap gap-3">
        <button className="text-primary underline" onClick={() => run(() => remindNow({ data: { invoiceId } }))}>Send reminder now</button>
        {daysOverdue >= 7 && !noticeSent && !confirmPause && <button className="font-medium text-destructive underline" onClick={() => setConfirmPause(true)}>Send 48 h pause notice…</button>}
        {noticeSent && <span className="font-medium text-destructive">Pause notice sent — arrange a safe handover if unpaid by the date given.</span>}
      </span>
      {confirmPause && (
        <span className="mt-1 block rounded-md border border-destructive/40 bg-destructive/5 p-2 text-foreground">
          This WhatsApp tells the family that care will pause in 48 hours unless the balance is paid. Send it only after the day-3 call, and if there's no agreed extension or hospital stay (otherwise use Hold reminders).
          <span className="mt-1 flex gap-3">
            <button className="rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground" onClick={async () => { if (await run(() => pauseNotice({ data: { invoiceId } }))) setConfirmPause(false); }}>Send pause notice</button>
            <button className="underline" onClick={() => setConfirmPause(false)}>Cancel</button>
          </span>
        </span>
      )}
    </span>
  );
}

// Hold automatic reminders for this family until a date (hospital stay, agreed extension), with a reason.
function ReminderHold({ p }: { p: Patient }) {
  const today = todayIST();
  const active = billingHoldActive(p, today);
  const [open, setOpen] = useState(false);
  const [until, setUntil] = useState(addDays(today, 7));
  const [reason, setReason] = useState("");
  if (active) {
    return (
      <p className="mt-1 text-xs"><Badge tone="amber">Reminders on hold</Badge> until {fmt(p.billingHoldUntil!)} — {p.billingHoldReason} <button className="ml-2 text-primary underline" onClick={() => run(() => holdReminders({ data: { patientId: p.id, until: null, reason: "" } }))}>Resume reminders</button></p>
    );
  }
  return open ? (
    <div className="mt-1 flex flex-wrap items-end gap-2 text-xs">
      <label className="text-muted-foreground">Hold until<input type="date" min={today} className={inputCls} value={until} onChange={(e) => setUntil(e.target.value)} /></label>
      <label className="min-w-0 flex-1 text-muted-foreground">Why *<input className={inputCls} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Patient in hospital; family asked to pay on the 10th (agreed by Pavan)" /></label>
      <button className={btnCls} disabled={!reason.trim() || !until} onClick={async () => { if (await run(() => holdReminders({ data: { patientId: p.id, until, reason } }))) { setOpen(false); setReason(""); } }}>Hold reminders</button>
      <button className="underline" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  ) : <button className="mt-1 text-xs text-muted-foreground underline" onClick={() => setOpen(true)}>Hold automatic reminders…</button>;
}

const REFUND_NOTICE_LABEL = { scheduled: "Family told the refund is approved", paid: "Family told the refund is paid", staff_soon: "Staff reminded (due soon)", staff_due: "Staff reminded (due today)", staff_overdue: "Staff reminded (overdue)" } as const;

function RefundNotices({ settlementId }: { settlementId: string }) {
  const s = useStore()!;
  const notices = s.refundNotices.filter((n) => n.settlementId === settlementId);
  if (!notices.length) return null;
  const overdue = notices.filter((n) => n.kind === "staff_overdue").length;
  const shown = notices.filter((n) => n.kind !== "staff_overdue");
  return (
    <p className="mt-1 text-[11px] text-muted-foreground">
      {shown.map((n) => `${REFUND_NOTICE_LABEL[n.kind]} ${fmt(n.sentAt)}${n.kind === "scheduled" || n.kind === "paid" ? ` (${n.recipients} sent)` : ""}`).join(" · ")}
      {overdue > 0 && `${shown.length ? " · " : ""}Staff reminded ${overdue} time${overdue === 1 ? "" : "s"} while overdue`}
    </p>
  );
}
