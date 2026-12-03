// Staff handovers, notes and tasks: kinds and the standard tasks staff tick instead of typing.
// Ids are stored in the database — add new tasks freely, but never rename or reuse an id.

export const NOTE_KINDS = {
  handover: { label: "Shift handover", hint: "What was done this shift and what the next person needs to know." },
  task: { label: "Task", hint: "Something that still needs doing — anyone can mark it done." },
  note: { label: "Note", hint: "Anything else staff should know (calls, family requests, observations)." },
} as const;
export type NoteKind = keyof typeof NOTE_KINDS;

export const STANDARD_TASKS = [
  { id: "meds", label: "Medicines given as per chart" },
  { id: "vitals", label: "Vitals checked (BP, oxygen, temperature)" },
  { id: "meals", label: "Meals and fluids given" },
  { id: "hygiene", label: "Bathing and hygiene done" },
  { id: "toileting", label: "Toileting / diaper change done" },
  { id: "mobility", label: "Walking or exercises done" },
  { id: "repositioning", label: "Repositioned (bed sores prevention)" },
  { id: "skin", label: "Skin and pressure areas checked" },
  { id: "wound", label: "Wound dressing done" },
  { id: "equipment", label: "Equipment checked (oxygen, bed, monitor)" },
  { id: "supplies", label: "Supplies running low — reorder" },
  { id: "doctor", label: "Doctor or hospital follow-up needed" },
  { id: "family_update", label: "Family updated" },
  { id: "room", label: "Room cleaned and ventilated" },
] as const;
export type StandardTaskId = (typeof STANDARD_TASKS)[number]["id"];
export const STANDARD_TASK_IDS = STANDARD_TASKS.map((t) => t.id) as [StandardTaskId, ...StandardTaskId[]];
export const taskLabel = (id: string) => STANDARD_TASKS.find((t) => t.id === id)?.label ?? id;

export type CareNote = {
  id: string; patientId: string; patientName: string; kind: NoteKind; body: string; checklist: StandardTaskId[];
  dueOn: string | null; doneAt: string | null; doneBy: string | null; createdBy: string | null; createdAt: string;
};

/** Open task due today or earlier (India date). */
export const taskOverdue = (n: { kind: NoteKind; doneAt: string | null; dueOn: string | null }, today: string) =>
  n.kind === "task" && !n.doneAt && !!n.dueOn && n.dueOn <= today;
