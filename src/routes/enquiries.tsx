import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell, Badge, Card, btnCls, head, inputCls } from "@/components/rc/AppShell";
import { addEnquiryNote, listEnquiries, setEnquiryFollowUp, setEnquiryStatus, type EnquiryRow } from "@/lib/api/enquiries";
import { addPatient } from "@/lib/api/console";
import { SERVICE_LINES } from "@/lib/enquiry";
import { followUpDue, LEAD_LABELS, LOST_REASONS, OPEN_LEAD_STATUSES, todayIST, type LeadStatus } from "@/lib/leads";
import { fmt, run } from "@/lib/store";

export const Route = createFileRoute("/enquiries")({
  head: head("Enquiries", "Leads from the Rama Cares website: follow-ups, notes and outcomes."),
  component: () => (
    <AppShell title="Enquiries & leads" subtitle="Call the family back, keep notes of every conversation, set a follow-up date, then create the patient record (converted) or record why the lead was lost." loadConsoleData={false}>
      <Leads />
    </AppShell>
  ),
});

const TONE: Record<LeadStatus, "red" | "amber" | "primary" | "green" | "muted"> = { new: "red", contacted: "amber", follow_up: "primary", converted: "green", lost: "muted" };
type Tab = "open" | "converted" | "lost";

function Leads() {
  const [rows, setRows] = useState<EnquiryRow[] | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("open");
  const load = useCallback(() => listEnquiries().then((r) => { setRows(r); setError(false); }, () => setError(true)), []);
  useEffect(() => { void load(); }, [load]);
  const today = todayIST();
  const inTab = (r: EnquiryRow) => (tab === "open" ? OPEN_LEAD_STATUSES.includes(r.status) : r.status === tab);
  const list = (rows ?? []).filter(inTab).sort((a, b) =>
    Number(followUpDue(b, today)) - Number(followUpDue(a, today)) || (a.follow_up_on ?? "9999").localeCompare(b.follow_up_on ?? "9999") || b.created_at.localeCompare(a.created_at));
  const counts = { open: 0, converted: 0, lost: 0, due: 0 };
  for (const r of rows ?? []) {
    if (OPEN_LEAD_STATUSES.includes(r.status)) counts.open++; else if (r.status === "converted") counts.converted++; else counts.lost++;
    if (followUpDue(r, today)) counts.due++;
  }
  return (
    <>
      {error && <Card><p className="text-sm text-destructive">Couldn't load enquiries. Refresh the page or sign in again.</p></Card>}
      {rows === null && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {rows && (
        <div role="tablist" aria-label="Leads" className="mb-4 flex flex-wrap gap-2">
          {(["open", "converted", "lost"] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-full border px-4 py-2 text-sm ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>
              {t === "open" ? "Open" : t === "converted" ? "Converted" : "Lost"} ({counts[t]}){t === "open" && counts.due > 0 && ` · ${counts.due} follow-up due`}
            </button>
          ))}
        </div>
      )}
      {rows && list.length === 0 && <Card><p className="text-sm text-muted-foreground">{tab === "open" ? "No open leads." : `No ${tab} leads.`}</p></Card>}
      <div className="space-y-4">{list.map((e) => <LeadCard key={e.id} e={e} today={today} reload={load} />)}</div>
    </>
  );
}

function LeadCard({ e, today, reload }: { e: EnquiryRow; today: string; reload: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const [lost, setLost] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [lostOther, setLostOther] = useState("");
  const [followUp, setFollowUp] = useState(e.follow_up_on ?? "");
  const open = OPEN_LEAD_STATUSES.includes(e.status);
  const due = followUpDue(e, today);
  const act = async (fn: () => Promise<unknown>) => { if (await run(fn)) await reload(); };
  const toPatient = () => {
    const serviceLine = (SERVICE_LINES as readonly string[]).includes(e.service_line) ? (e.service_line as (typeof SERVICE_LINES)[number]) : "Elderly care";
    return act(() => addPatient({ data: { name: e.patient_name, age: e.patient_age, condition: e.condition, guardian: e.guardian_name, guardianPhone: e.guardian_phone, serviceLine, enquiryId: e.id } }));
  };
  const saveNote = async () => { if (!note.trim()) return; await act(() => addEnquiryNote({ data: { id: e.id, body: note } })); setNote(""); };
  const markLost = () => act(() => setEnquiryStatus({ data: { id: e.id, status: "lost", lostReason: lostReason === "Other" ? `Other: ${lostOther}`.trim() : lostReason, followUpOn: null } }));
  return (
    <Card className={due ? "border-primary" : ""}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl">{e.patient_name}{e.patient_age ? `, ${e.patient_age}` : ""}</h3>
          <p className="text-sm text-muted-foreground">{e.service_line} · received {fmt(e.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {due && <Badge tone="amber">Follow-up due</Badge>}
          <Badge tone={TONE[e.status]}>{LEAD_LABELS[e.status]}</Badge>
        </div>
      </div>
      {e.condition && <p className="mt-3 text-sm">{e.condition}</p>}
      <p className="mt-3 text-sm">Family contact: {e.guardian_name} · <a className="text-primary underline" href={`tel:${e.guardian_phone.replace(/[^\d+]/g, "")}`}>{e.guardian_phone}</a></p>
      {e.status === "lost" && e.lost_reason && <p className="mt-2 text-sm text-muted-foreground">Lost: {e.lost_reason}</p>}

      <div className="mt-4 border-t border-border pt-3">
        <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</h4>
        {e.notes.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No notes yet.</p>}
        <ol className="mt-2 space-y-2">
          {e.notes.map((n) => (
            <li key={n.id} className="text-sm"><p className="whitespace-pre-wrap">{n.body}</p><p className="text-[11px] text-muted-foreground">{n.by ?? "Staff"} · {new Date(n.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</p></li>
          ))}
        </ol>
        {open && (
          <div className="mt-2 flex gap-2">
            <input className={inputCls} aria-label="Add a note" placeholder="Call notes, what the family said, next step…" maxLength={2000} value={note} onChange={(ev) => setNote(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") void saveNote(); }} />
            <button className="rounded-md border border-input px-3 py-2 text-sm" disabled={!note.trim()} onClick={saveNote}>Add note</button>
          </div>
        )}
      </div>

      {open && (
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <button onClick={toPatient} className={btnCls}>Create patient record</button>
          {e.status === "new" && <button onClick={() => act(() => setEnquiryStatus({ data: { id: e.id, status: "contacted", lostReason: "", followUpOn: null } }))} className="rounded-md border border-input px-3 py-2 text-sm">Mark contacted</button>}
          <label className="text-xs text-muted-foreground">Follow up on
            <span className="mt-1 flex gap-2">
              <input type="date" min={today} className={inputCls} value={followUp} onChange={(ev) => setFollowUp(ev.target.value)} />
              <button className="rounded-md border border-input px-3 py-2 text-sm text-foreground" disabled={!followUp || followUp === e.follow_up_on} onClick={() => act(() => setEnquiryFollowUp({ data: { id: e.id, followUpOn: followUp } }))}>Set</button>
            </span>
          </label>
          {!lost && <button onClick={() => setLost(true)} className="rounded-md border border-input px-3 py-2 text-sm text-muted-foreground">Mark lost…</button>}
        </div>
      )}
      {open && lost && (
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
          <label className="text-xs text-muted-foreground">Why was it lost? *
            <select className={inputCls} value={lostReason} onChange={(ev) => setLostReason(ev.target.value)}>
              <option value="">Choose…</option>{LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          {lostReason === "Other" && <input className={`${inputCls} max-w-xs`} aria-label="Other reason" placeholder="Reason" maxLength={180} value={lostOther} onChange={(ev) => setLostOther(ev.target.value)} />}
          <button className={btnCls} disabled={!lostReason || (lostReason === "Other" && !lostOther.trim())} onClick={markLost}>Mark lost</button>
          <button className="text-xs text-muted-foreground underline" onClick={() => setLost(false)}>Cancel</button>
        </div>
      )}
      {e.status === "lost" && (
        <button onClick={() => act(() => setEnquiryStatus({ data: { id: e.id, status: "contacted", lostReason: "", followUpOn: null } }))} className="mt-3 text-xs text-primary underline">Reopen lead</button>
      )}
    </Card>
  );
}
