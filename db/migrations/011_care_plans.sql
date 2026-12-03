-- Care plan & written quote (journey step 3). Versioned: a revision is a new row; the previous
-- accepted plan becomes 'superseded'. Totals are recalculated by the server (src/lib/care-plan.ts).
create table care_plans (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null references patients (id) on delete cascade,
  version          integer not null check (version >= 1),
  status           text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'superseded')),
  goals            text not null default '',
  routine          text not null default '',
  shift_pattern    text not null default '',
  services         jsonb not null default '[]'::jsonb,
  red_flags        text not null default '',
  start_on         date,
  package          text not null default 'monthly' check (package in ('per_shift', '7_day', '15_day', '30_day', 'monthly', 'one_time')),
  line_items       jsonb not null default '[]'::jsonb,
  discount_paise   bigint not null default 0 check (discount_paise >= 0),
  gst_percent      integer not null default 0 check (gst_percent in (0, 5, 12, 18)),
  subtotal_paise   bigint not null default 0 check (subtotal_paise >= 0),
  total_paise      bigint not null default 0 check (total_paise >= 0),
  valid_until      date,
  notes            text not null default '',
  sent_at          timestamptz,
  accepted_at      timestamptz,
  accepted_by      text,
  accepted_method  text check (accepted_method in ('in_person', 'phone', 'whatsapp', 'email', 'family_portal')),
  declined_reason  text not null default '',
  created_by       uuid references staff_users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (patient_id, version),
  constraint care_plans_accepted_complete check (status <> 'accepted' or (accepted_at is not null and accepted_by is not null and accepted_method is not null))
);
create index care_plans_patient_idx on care_plans (patient_id, version desc);
-- At most one plan being worked on (draft or with the family) per patient.
create unique index care_plans_open_idx on care_plans (patient_id) where status in ('draft', 'sent');

-- Staff email when a family accepts a plan in the portal.
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('enquiry_new', 'concern_new', 'incident_family', 'daily_report', 'whatsapp_in', 'plan_accepted'));
