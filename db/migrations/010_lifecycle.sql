-- Lifecycle gaps from the 2026-12-03 audit: caregiver leaving + reassignment history, lead
-- management, Equipment & supplies as a service, and staff handovers / notes / tasks.

-- (1) Caregivers who leave stay on record (history, logs) but can't be assigned again.
alter table caregivers drop constraint caregivers_status_check;
alter table caregivers add constraint caregivers_status_check check (status in ('Training', 'Bench', 'Deployed', 'Left'));
alter table caregivers add column left_at timestamptz;

-- Who cared for whom, when, and why it ended. patients.caregiver_id / backup_id stay the
-- "current" pointers; the server keeps this table in step with them on every change.
create table caregiver_assignments (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references patients (id) on delete cascade,
  caregiver_id uuid not null references caregivers (id) on delete cascade,
  role         text not null check (role in ('caregiver', 'backup')),
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  end_reason   text check (end_reason in ('caregiver_left', 'family_request', 'tier_change', 'care_closed', 'reassigned', 'other')),
  note         text not null default '',
  created_by   uuid references staff_users (id) on delete set null
);
create index caregiver_assignments_patient_idx on caregiver_assignments (patient_id, started_at desc);
create unique index caregiver_assignments_open_idx on caregiver_assignments (patient_id, role) where ended_at is null;

-- (2) Leads: a follow-up date, an outcome (converted / lost + reason) and a notes timeline.
alter table enquiries drop constraint enquiries_status_check;
update enquiries e set status = case when exists (select 1 from patients p where p.enquiry_id = e.id) then 'converted' else 'lost' end
 where status = 'closed';
alter table enquiries add constraint enquiries_status_check check (status in ('new', 'contacted', 'follow_up', 'converted', 'lost'));
alter table enquiries add column follow_up_on date;
alter table enquiries add column lost_reason text not null default '';

create table enquiry_notes (
  id         uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references enquiries (id) on delete cascade,
  body       text not null check (length(body) between 1 and 2000),
  created_by uuid references staff_users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index enquiry_notes_enquiry_idx on enquiry_notes (enquiry_id, created_at);

-- (6) Equipment & supplies can be booked like the other services.
alter table patients drop constraint patients_service_line_check;
alter table patients add constraint patients_service_line_check
  check (service_line in ('Post-hospitalisation', 'Elderly care', 'Rehabilitation', 'Equipment & supplies'));

-- (5) Staff handovers, notes and tasks per patient. `checklist` holds standard-task ids
-- (src/lib/care-notes.ts) ticked off, so staff don't have to type routine work.
create table care_notes (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients (id) on delete cascade,
  kind       text not null check (kind in ('handover', 'note', 'task')),
  body       text not null default '' check (length(body) <= 4000),
  checklist  jsonb not null default '[]'::jsonb,
  due_on     date,
  done_at    timestamptz,
  done_by    uuid references staff_users (id) on delete set null,
  created_by uuid references staff_users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint care_notes_has_content check (body <> '' or jsonb_array_length(checklist) > 0)
);
create index care_notes_patient_idx on care_notes (patient_id, created_at desc);
create index care_notes_open_tasks_idx on care_notes (due_on) where kind = 'task' and done_at is null;
