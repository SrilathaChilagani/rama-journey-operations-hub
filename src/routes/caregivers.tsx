import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls } from "@/components/rc/AppShell";
import { CADRE_TIERS, careClosed, type Cadre, type CaregiverStatus } from "@/lib/care-rules";
import { addCaregiver, setCaregiverStatus } from "@/lib/api/console";
import { type Caregiver, fmt, run, useStore } from "@/lib/store";

export const Route = createFileRoute("/caregivers")({
  head: head("Caregivers", "Rama Cares caregiver roster by cadre, tier qualification and status."),
  component: () => (
    <AppShell title="Caregivers" subtitle="Employed, trained and assessed before the first shift. Aim for one backup on the bench for every 8–10 deployed. Status updates itself when you assign or release someone.">
      <Caregivers />
    </AppShell>
  ),
});

const TONE: Record<CaregiverStatus, "green" | "primary" | "amber" | "muted"> = { Deployed: "green", Bench: "primary", Training: "amber", Left: "muted" };

function Caregivers() {
  const s = useStore()!;
  const [f, setF] = useState({ name: "", cadre: "Certified Caregiver" as Cadre, languages: "" });
  const current = s.caregivers.filter((c) => c.status !== "Left");
  const former = s.caregivers.filter((c) => c.status === "Left");
  const count = (st: CaregiverStatus) => current.filter((c) => c.status === st).length;
  const add = async () => {
    if (!f.name.trim()) return;
    if (await run(() => addCaregiver({ data: f }))) setF({ ...f, name: "", languages: "" });
  };
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">{count("Deployed")} deployed · {count("Bench")} on bench · {count("Training")} in training{former.length > 0 && ` · ${former.length} left`}</p>
      <Card>
        <div className="grid gap-3 md:grid-cols-4">
          <input className={inputCls} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <select className={inputCls} aria-label="Cadre" value={f.cadre} onChange={(e) => setF({ ...f, cadre: e.target.value as Cadre })}>
            {(Object.keys(CADRE_TIERS) as Cadre[]).map((c) => <option key={c}>{c}</option>)}
          </select>
          <input className={inputCls} placeholder="Languages" value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} />
          <button className={btnCls} disabled={!f.name.trim()} onClick={add}>Add caregiver</button>
        </div>
      </Card>
      {s.caregivers.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No caregivers yet. New caregivers start in Training.</p>}
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {current.map((c) => <CaregiverCard key={c.id} c={c} />)}
      </div>
      {former.length > 0 && (
        <>
          <h2 className="mt-10 text-sm font-medium text-muted-foreground">Former caregivers</h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {former.map((c) => <CaregiverCard key={c.id} c={c} />)}
          </div>
        </>
      )}
    </>
  );
}

function CaregiverCard({ c }: { c: Caregiver }) {
  const s = useStore()!;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const patients = s.patients.filter((p) => !careClosed(p.journeyStep) && (p.caregiverId === c.id || p.backupId === c.id));
  const change = (status: CaregiverStatus) => {
    if (status === "Left") return setConfirmLeave(true);
    void run(() => setCaregiverStatus({ data: { id: c.id, status } }));
  };
  const leave = async () => { if (await run(() => setCaregiverStatus({ data: { id: c.id, status: "Left" } }))) setConfirmLeave(false); };
  return (
    <Card className={c.status === "Left" ? "opacity-75" : ""}>
      <h3 className="font-display text-lg">{c.name}</h3>
      <p className="text-sm text-muted-foreground">{c.cadre}{c.languages && ` · ${c.languages}`}</p>
      <p className="mt-2 text-xs text-muted-foreground">Qualified for {CADRE_TIERS[c.cadre].join(", ")}</p>
      {patients.length > 0 && (
        <p className="mt-2 text-xs">Caring for: {patients.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link to="/patients" className="underline">{p.name}</Link>{p.backupId === c.id && " (backup)"}</span>)}</p>
      )}
      {c.status === "Left" && c.leftAt && <p className="mt-2 text-xs text-muted-foreground">Left on {fmt(c.leftAt)}</p>}
      <div className="mt-3 flex items-center justify-between">
        <Badge tone={TONE[c.status]}>{c.status}</Badge>
        <select aria-label={`Status for ${c.name}`} className="rounded-md border border-input bg-background px-2 py-1 text-xs" value={c.status}
          onChange={(e) => change(e.target.value as CaregiverStatus)}>
          <option>Training</option><option>Bench</option><option>Deployed</option><option value="Left">Left Rama Cares</option>
        </select>
      </div>
      {confirmLeave && (
        <div role="alertdialog" aria-label={`Confirm ${c.name} has left`} className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="font-medium">Mark {c.name} as left?</p>
          {patients.length > 0
            ? <p className="mt-1 text-xs">They'll be taken off {patients.map((p) => `${p.name}${p.backupId === c.id ? " (backup)" : ""}`).join(", ")}. Those patients will show <strong>Needs a caregiver</strong> — use <strong>Reassign</strong> on the Patients page.</p>
            : <p className="mt-1 text-xs">They aren't caring for anyone right now. Their history stays on record.</p>}
          <div className="mt-2 flex gap-2">
            <button className="rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground" onClick={leave}>Yes, mark as left</button>
            <button className="text-xs underline" onClick={() => setConfirmLeave(false)}>Cancel</button>
          </div>
        </div>
      )}
    </Card>
  );
}
