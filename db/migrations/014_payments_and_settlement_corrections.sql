-- Payments ledger and settlement corrections.

-- (1) Every rupee in (received) and out (refund). Append-only: a mistake is cancelled by a
-- 'reversal' row that points at the entry it cancels (each entry can be reversed once) with a reason.
create table payments (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references patients (id) on delete cascade,
  care_plan_id uuid references care_plans (id) on delete set null,
  kind         text not null check (kind in ('received', 'refund', 'reversal')),
  amount_paise bigint not null check (amount_paise > 0 and amount_paise <= 1000000000),
  method       text not null check (method in ('upi', 'bank_transfer', 'card', 'other')),
  reference    text not null check (length(reference) between 3 and 100),   -- UTR / transaction id
  paid_on      date not null,
  payer        text not null default '' check (length(payer) <= 100),
  invoice_ref  text not null default '' check (length(invoice_ref) <= 60),  -- the invoice number in the accounting software
  note         text not null default '' check (length(note) <= 500),
  reverses_id  uuid unique references payments (id),
  recorded_by  uuid references staff_users (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint payments_reversal_shape check ((kind = 'reversal') = (reverses_id is not null)),
  constraint payments_reversal_reason check (kind <> 'reversal' or note <> '')
);
create index payments_patient_idx on payments (patient_id, paid_on desc);
create index payments_plan_idx on payments (care_plan_id);

create function public.reject_payment_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'Payments are append-only: record a reversal instead';
end;
$$;
create trigger payments_append_only before update or delete or truncate on public.payments
for each statement execute function public.reject_payment_mutation();

-- (2) Settlements can be voided (admin, with a reason) and re-issued; both stay on record.
alter table plan_settlements drop constraint plan_settlements_care_plan_id_key;
alter table plan_settlements add column voided_at timestamptz;
alter table plan_settlements add column voided_by uuid references staff_users (id) on delete set null;
alter table plan_settlements add column void_reason text not null default '' check (length(void_reason) <= 500);
alter table plan_settlements add column replaces_id uuid references plan_settlements (id);
alter table plan_settlements add constraint plan_settlements_void_complete
  check ((voided_at is null) = (void_reason = ''));
create unique index plan_settlements_active_idx on plan_settlements (care_plan_id) where voided_at is null;

