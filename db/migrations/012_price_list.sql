-- Price list (standard prices) and negotiated prices on quotes.
-- Quote lines (care_plans.line_items) remember the list price they started from; when the agreed
-- price differs, care_plans.price_note records why (internal — not shown to the family).
create table price_list (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(name) between 1 and 120),
  unit            text not null default '' check (length(unit) <= 30),
  price_paise     bigint not null check (price_paise between 0 and 100000000),
  service_line    text check (service_line is null or service_line in ('Post-hospitalisation', 'Elderly care', 'Rehabilitation', 'Equipment & supplies')),
  show_on_website boolean not null default false,
  active          boolean not null default true,
  sort            integer not null default 0,
  note            text not null default '' check (length(note) <= 300),
  created_by      uuid references staff_users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index price_list_active_idx on price_list (active, sort, name);

-- Every change to a standard price, kept for good.
create table price_list_history (
  id          uuid primary key default gen_random_uuid(),
  price_id    uuid not null references price_list (id) on delete cascade,
  old_paise   bigint,
  new_paise   bigint not null,
  changed_by  uuid references staff_users (id) on delete set null,
  changed_at  timestamptz not null default now()
);
create index price_list_history_idx on price_list_history (price_id, changed_at desc);

alter table care_plans add column price_note text not null default '' check (length(price_note) <= 1000);
