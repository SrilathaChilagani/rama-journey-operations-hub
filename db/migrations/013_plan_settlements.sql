-- A package (7/15/30-day) ended early, settled under policy B4: days used re-charged at the standard
-- daily rate, 2 days' notice (waivable only with a written reason), care charge capped at what was
-- paid; unpaid dues/damage deducted. One settlement per plan; amounts in paise, recalculated by the server.
create table plan_settlements (
  id                     uuid primary key default gen_random_uuid(),
  care_plan_id           uuid not null unique references care_plans (id) on delete cascade,
  patient_id             uuid not null references patients (id) on delete cascade,
  ended_on               date not null,
  package_days           integer not null check (package_days in (7, 15, 30)),
  days_used              integer not null check (days_used between 0 and 30),
  paid_paise             bigint not null check (paid_paise >= 0),
  standard_daily_paise   bigint not null check (standard_daily_paise >= 0),
  notice_days            integer not null check (notice_days between 0 and 2),
  used_charge_paise      bigint not null check (used_charge_paise >= 0),
  notice_charge_paise    bigint not null check (notice_charge_paise >= 0),
  care_charge_paise      bigint not null check (care_charge_paise >= 0),
  other_deductions_paise bigint not null default 0 check (other_deductions_paise >= 0),
  deduction_note         text not null default '' check (length(deduction_note) <= 500),
  refund_paise           bigint not null check (refund_paise >= 0),
  balance_due_paise      bigint not null check (balance_due_paise >= 0),
  waiver_note            text not null default '' check (length(waiver_note) <= 500),
  created_by             uuid references staff_users (id) on delete set null,
  created_at             timestamptz not null default now(),
  constraint plan_settlements_waiver_reason check (notice_days > 0 or waiver_note <> '' or days_used >= package_days),
  constraint plan_settlements_deduction_reason check (other_deductions_paise = 0 or deduction_note <> '')
);
create index plan_settlements_patient_idx on plan_settlements (patient_id);
