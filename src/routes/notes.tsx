import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { AppShell, Badge, Card, btnCls, head, inputCls } from "@/components/rc/AppShell";
import { addCareNote, completeTask, listCareNotes } from "@/lib/api/care-notes";
import { NOTE_KINDS, STANDARD_TASKS, taskLabel, taskOverdue, type CareNote, type NoteKind, type StandardTaskId } from "@/lib/care-notes";
import { careClosed } from "@/lib/care-rules";
import { todayIST } from "@/lib/leads";
import { run, useStore } from "@/lib/store";

export const Route = createFileRoute("/notes")({
  validateSearch: z.object({ patient: z.string().uuid().optional() }),
  head: head("Handovers, notes & tasks", "Shift handovers, staff notes and tasks for each Rama Cares patient."),
  component: () => (
    <AppShell title="Handovers, notes & tasks" subtitle="Document every shift handover and conversation between staff. Tick the standard tasks instead of typing; add free text for anything else.">
      <Notes />
    </AppShell>
  ),
});

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
type Filter = "all" | "open_tasks" | NoteKind;

function Notes() {
  const s = useStore()!;
  const { patient } = Route.useSearch();
  const navigate = useNavigate({ from: "/notes" });
  const [notes, setNotes] = useState<CareNote[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const patientId = patient ?? null;
  const load = useCallback(() => listCareNotes({ data: { patientId } }).then(setNotes, () => setNotes([])), [patientId]);
  useEffect(() => { setNotes(null); void load(); }, [load]);
  const active = s.patients.filter((p) => !careClosed(p.journeyStep));
  const selected = s.patients.find((p) => p.id === patientId) ?? null;
  const today = todayIST();
  const shown = (notes ?? []).filter((n) => filter === "all" || (filter === "open_tasks" ? n.kind === "task" && !n.doneAt : n.kind === filter));
  // Open tasks first (overdue at the very top), then everything newest first.
  shown.sort((a, b) => Number(b.kind === "task" && !b.doneAt) - Number(a.kind === "task" && !a.doneAt) || Number(taskOverdue(b, today)) - Number(taskOverdue(a, today)) || b.createdAt.localeCompare(a.createdAt));
  const openTasks = (notes ?? []).filter((n) => n.kind === "task" && !n.doneAt).length;

  return (
    <>
      <Card>
        <label className="text-sm font-medium" htmlFor="note-patient">Patient</label>
        <select id="note-patient" className={`${inputCls} mt-2 max-w-md`} value={patientId ?? ""}
          onChange={(e) => void navigate({ search: e.target.value ? { patient: e.target.value } : {} })}>
          <option value="">All patients</option>
          {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {selected && careClosed(selected.journeyStep) && <option value={selected.id}>{selected.name} (care closed)</option>}
        </select>
        {selected ? <NewEntry patientId={selected.id} onSaved={load} /> : <p className="mt-3 text-xs text-muted-foreground">Choose a patient to write a handover, note or task.</p>}
      </Card>

      <div role="tablist" aria-label="Filter" className="mt-6 flex flex-wrap gap-2">
        {([["all", "All"], ["open_tasks", `Open tasks (${openTasks})`], ["handover", "Handovers"], ["task", "Tasks"], ["note", "Notes"]] as [Filter, string][]).map(([f, label]) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1.5 text-xs ${filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>{label}</button>
        ))}
      </div>
      {notes === null ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? (
        <Card className="mt-4"><p className="text-sm text-muted-foreground">Nothing here yet.</p></Card>
      ) : (
        <ol className="mt-4 space-y-3">
          {shown.map((n) => <Entry key={n.id} n={n} showPatient={!patientId} overdue={taskOverdue(n, today)} onChange={load} />)}
        </ol>
      )}
    </>
  );
}

function NewEntry({ patientId, onSaved }: { patientId: string; onSaved: () => Promise<void> }) {
  const [kind, setKind] = useState<NoteKind>("handover");
  const [checked, setChecked] = useState<StandardTaskId[]>([]);
  const [body, setBody] = useState("");
  const [dueOn, setDueOn] = useState("");
  const toggle = (id: StandardTaskId) => setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const save = async () => {
    const ok = await run(() => addCareNote({ data: { patientId, kind, body, checklist: kind === "note" ? [] : checked, dueOn: kind === "task" && dueOn ? dueOn : null } }));
    if (ok) { setChecked([]); setBody(""); setDueOn(""); await onSaved(); }
  };
  const empty = !body.trim() && (kind === "note" || checked.length === 0);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-2">
        {(Object.keys(NOTE_KINDS) as NoteKind[]).map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={`rounded-md border px-3 py-2 text-sm ${kind === k ? "border-primary bg-secondary font-medium" : "border-border hover:bg-muted"}`}>{NOTE_KINDS[k].label}</button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{NOTE_KINDS[kind].hint}</p>
      {kind !== "note" && (
        <fieldset className="mt-3">
          <legend className="text-xs font-medium">{kind === "handover" ? "Done this shift — tick what applies" : "What needs doing — tick or type below"}</legend>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {STANDARD_TASKS.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
                <input type="checkbox" className="accent-primary" checked={checked.includes(t.id)} onChange={() => toggle(t.id)} />{t.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="mt-3 block text-xs font-medium">{kind === "handover" ? "Handover notes for the next shift" : kind === "task" ? "Task details (optional if ticked above)" : "Note"}
        <textarea rows={3} maxLength={4000} className={`${inputCls} mt-1 resize-y`} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={kind === "handover" ? "e.g. Slept well. Slight cough in the evening — watch tonight. Family visiting at 6 pm." : kind === "task" ? "e.g. Collect new prescription from Apollo pharmacy" : "e.g. Daughter called — prefers updates after 7 pm"} />
      </label>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {kind === "task" && (
          <label className="text-xs text-muted-foreground">Due on (optional)<input type="date" className={`${inputCls} mt-1`} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
        )}
        <button className={btnCls} disabled={empty} onClick={save}>Save {NOTE_KINDS[kind].label.toLowerCase()}</button>
      </div>
    </div>
  );
}

function Entry({ n, showPatient, overdue, onChange }: { n: CareNote; showPatient: boolean; overdue: boolean; onChange: () => Promise<void> }) {
  const done = async () => { if (await run(() => completeTask({ data: { id: n.id } }))) await onChange(); };
  return (
    <li>
      <Card className={overdue ? "border-destructive/60" : ""}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={n.kind === "handover" ? "primary" : n.kind === "task" ? (n.doneAt ? "green" : "amber") : "muted"}>{NOTE_KINDS[n.kind].label}{n.kind === "task" && (n.doneAt ? " · done" : " · open")}</Badge>
            {showPatient && <span className="text-sm font-medium">{n.patientName}</span>}
            {overdue && <Badge tone="red">Overdue</Badge>}
            {n.dueOn && !n.doneAt && <span className="text-xs text-muted-foreground">Due {new Date(`${n.dueOn}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}
          </div>
          <span className="text-xs text-muted-foreground">{n.createdBy ?? "Staff"} · {when(n.createdAt)}</span>
        </div>
        {n.checklist.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {n.checklist.map((id) => <li key={id} className="rounded-full bg-muted px-2.5 py-1 text-xs">{n.kind === "handover" ? "✓ " : ""}{taskLabel(id)}</li>)}
          </ul>
        )}
        {n.body && <p className="mt-2 whitespace-pre-wrap text-sm">{n.body}</p>}
        {n.kind === "task" && (n.doneAt
          ? <p className="mt-2 text-xs text-muted-foreground">Done by {n.doneBy ?? "staff"} · {when(n.doneAt)}</p>
          : <button className="mt-3 rounded-md border border-input px-3 py-1.5 text-xs font-medium hover:bg-muted" onClick={done}>Mark done</button>)}
      </Card>
    </li>
  );
}
