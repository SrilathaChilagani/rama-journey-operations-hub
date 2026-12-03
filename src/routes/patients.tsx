import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls } from "@/components/rc/AppShell";
import { JOURNEY, REASSIGN_REASONS, TIERS, advanceBlockReason, availableCaregivers, canAssignCaregiver, careClosed, needsCaregiver, type ReassignReason, type Tier } from "@/lib/care-rules";
import { addFamilyContact, addPatient, savePatientIntake, advancePatient, assignCaregiver, logNurseVisit, removeFamilyContact, setPatientTier, updatePatient } from "@/lib/api/console";
import { SERVICE_LINES } from "@/lib/enquiry";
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
