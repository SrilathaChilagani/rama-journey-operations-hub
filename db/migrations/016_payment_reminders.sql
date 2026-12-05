-- Automatic WhatsApp payment reminders (policy B2).
-- Each automatic reminder goes once per invoice (unique per kind); 'manual' reminders are staff-sent.
create table invoice_reminders (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices (id) on delete cascade,
  kind        text not null check (kind in ('due', 'overdue_1', 'overdue_3', 'pause_staff_alert', 'pause_notice', 'manual')),
  recipients  integer not null default 0 check (recipients >= 0),
  sent_by     uuid references staff_users (id) on delete set null,   -- null = the daily automatic run
  sent_at     timestamptz not null default now()
);
create unique index invoice_reminders_once_idx on invoice_reminders (invoice_id, kind) where kind <> 'manual';
create index invoice_reminders_invoice_idx on invoice_reminders (invoice_id, sent_at desc);

-- Family members can switch billing messages off (portal or STOP); on by default.
alter table family_contacts add column notify_billing boolean not null default true;

-- Staff can hold reminders for a family (hospital stay, agreed extension) until a date, with a reason.
alter table patients add column billing_hold_until date;
alter table patients add column billing_hold_reason text not null default '' check (length(billing_hold_reason) <= 300);

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('enquiry_new', 'concern_new', 'incident_family', 'daily_report', 'whatsapp_in', 'plan_accepted', 'payment_reminder'));
