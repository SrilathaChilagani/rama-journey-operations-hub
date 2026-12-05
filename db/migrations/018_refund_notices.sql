-- Refund reminders and notices (policy B6: refunds within 7 working days of the settlement).
-- Staff reminders: 'staff_soon' and 'staff_due' once; 'staff_overdue' once per day until paid.
-- Family notices: 'scheduled' once per settlement; 'paid' once per refund payment.
create table refund_notices (
  id            uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references plan_settlements (id) on delete cascade,
  payment_id    uuid references payments (id),
  kind          text not null check (kind in ('scheduled', 'paid', 'staff_soon', 'staff_due', 'staff_overdue')),
  on_day        date not null,
  recipients    integer not null default 0 check (recipients >= 0),
  sent_at       timestamptz not null default now(),
  constraint refund_notices_paid_has_payment check ((kind = 'paid') = (payment_id is not null))
);
create unique index refund_notices_once_idx on refund_notices (settlement_id, kind) where kind in ('scheduled', 'staff_soon', 'staff_due');
create unique index refund_notices_daily_idx on refund_notices (settlement_id, kind, on_day) where kind = 'staff_overdue';
create unique index refund_notices_paid_idx on refund_notices (payment_id) where kind = 'paid';
create index refund_notices_settlement_idx on refund_notices (settlement_id, sent_at desc);

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('enquiry_new', 'concern_new', 'incident_family', 'daily_report', 'whatsapp_in', 'plan_accepted', 'payment_reminder', 'refund'));
