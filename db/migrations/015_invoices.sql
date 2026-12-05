-- Invoices and due dates (policies B1/B2). Numbered per financial year (April–March), gapless and
-- never reused (invoice_counters). Once issued an invoice can't be changed: the only allowed update is
-- issued → cancelled (with who, when and why); deletes are refused. Payments can settle an invoice.
create table invoice_counters (
  fy      text primary key check (fy ~ '^[0-9]{2}-[0-9]{2}$'),
  last_no integer not null check (last_no >= 0)
);

create table invoices (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique,
  fy             text not null,
  seq            integer not null check (seq >= 1),
  patient_id     uuid not null references patients (id) on delete cascade,
  care_plan_id   uuid references care_plans (id) on delete set null,
  issued_on      date not null,
  period_start   date not null,
  period_end     date not null,
  due_on         date not null,
  bill_to        text not null check (length(bill_to) between 1 and 200),
  line_items     jsonb not null check (jsonb_array_length(line_items) between 1 and 30),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  gst_percent    integer not null default 0 check (gst_percent in (0, 5, 12, 18)),
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  gst_paise      bigint not null check (gst_paise >= 0),
  total_paise    bigint not null check (total_paise > 0),
  notes          text not null default '' check (length(notes) <= 1000),
  extra          boolean not null default false,   -- a supplementary invoice allowed to overlap a billed period
  status         text not null default 'issued' check (status in ('issued', 'cancelled')),
  cancelled_at   timestamptz,
  cancelled_by   uuid references staff_users (id) on delete set null,
  cancel_reason  text not null default '' check (length(cancel_reason) <= 500),
  created_by     uuid references staff_users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (fy, seq),
  constraint invoices_period check (period_end >= period_start),
  constraint invoices_due check (due_on >= issued_on),
  constraint invoices_cancel_complete check ((status = 'cancelled') = (cancelled_at is not null and cancel_reason <> ''))
);
create index invoices_patient_idx on invoices (patient_id, period_start desc);

create function public.guard_invoice_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Invoices cannot be deleted: cancel them instead';
  end if;
  if old.status = 'issued' and new.status = 'cancelled'
     and (to_jsonb(new) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason')
       = (to_jsonb(old) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason') then
    return new;
  end if;
  raise exception 'Issued invoices cannot be changed: cancel and issue a new one';
end;
$$;
create trigger invoices_guard before update or delete on public.invoices
for each row execute function public.guard_invoice_change();

-- Payments may settle a console invoice. (Adding a column is a schema change, not an edit of rows.)
alter table payments add column invoice_id uuid references invoices (id);
create index payments_invoice_idx on payments (invoice_id);
