// Server functions for staff handovers, notes and tasks. Every entry is kept (documented) and audited.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Refusal } from "@/lib/errors";
import { STANDARD_TASK_IDS, type CareNote, type NoteKind, type StandardTaskId } from "@/lib/care-notes";
import { requireStaff } from "@/server/auth";
import { auditedQuery } from "@/server/audit";
import { query } from "@/server/db";

type Row = {
  id: string; patient_id: string; patient_name: string; kind: NoteKind; body: string; checklist: StandardTaskId[];
  due_on: string | null; done_at: string | null; done_by: string | null; created_by: string | null; created_at: string;
};
const toNote = (r: Row): CareNote => ({
  id: r.id, patientId: r.patient_id, patientName: r.patient_name, kind: r.kind, body: r.body, checklist: r.checklist ?? [],
  dueOn: r.due_on, doneAt: r.done_at ? new Date(r.done_at).toISOString() : null, doneBy: r.done_by, createdBy: r.created_by,
  createdAt: new Date(r.created_at).toISOString(),
});

/** Newest first; one patient or everyone. Open tasks are always included, however old. */
export const listCareNotes = createServerFn({ method: "POST" })
  .inputValidator(z.object({ patientId: z.string().uuid().nullable() }))
  .handler(async ({ data }) => {
    await requireStaff();
    const rows = await query<Row>(
      `select n.id, n.patient_id, p.name as patient_name, n.kind, n.body, n.checklist, n.due_on::text as due_on,
              n.done_at, d.name as done_by, c.name as created_by, n.created_at
         from care_notes n join patients p on p.id = n.patient_id
         left join staff_users c on c.id = n.created_by left join staff_users d on d.id = n.done_by
        where ($1::uuid is null or n.patient_id = $1::uuid)
          and (n.created_at > now() - interval '60 days' or (n.kind = 'task' and n.done_at is null))
        order by n.created_at desc limit 300`, [data.patientId]);
    return rows.map(toNote);
  });

export const addCareNote = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    patientId: z.string().uuid(),
    kind: z.enum(["handover", "note", "task"]),
    body: z.string().trim().max(4000),
    checklist: z.array(z.enum(STANDARD_TASK_IDS)).max(STANDARD_TASK_IDS.length).default([]),
    dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const checklist = [...new Set(data.checklist)];
    if (!data.body && checklist.length === 0) throw new Refusal("Write something or tick at least one task.");
    const [p] = await query<{ id: string }>(`select id from patients where id = $1`, [data.patientId]);
    if (!p) throw new Refusal("That patient no longer exists. Refresh the page.");
    await auditedQuery(
      `insert into care_notes (patient_id, kind, body, checklist, due_on, created_by)
       values ($1, $2, $3, $4::jsonb, $5::date, $6) returning id`,
      [data.patientId, data.kind, data.body, JSON.stringify(checklist), data.kind === "task" ? data.dueOn : null, staff.id],
      { actor: staff, action: "care_note.created", targetType: "patient", targetId: data.patientId, details: { fields: [data.kind] } });
    return { ok: true as const };
  });

export const completeTask = createServerFn({ method: "POST" })
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const staff = await requireStaff();
    const done = await auditedQuery(
      `update care_notes set done_at = now(), done_by = $2 where id = $1 and kind = 'task' and done_at is null returning id`,
      [data.id, staff.id], { actor: staff, action: "care_note.task_done", targetType: "care_note", details: { fields: ["task"] } });
    if (!done.length) throw new Refusal("That task is already done.");
    return { ok: true as const };
  });
