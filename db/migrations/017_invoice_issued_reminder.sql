-- "New invoice" WhatsApp: logged as reminder kind 'issued' (once per invoice, like the other automatic kinds).
alter table invoice_reminders drop constraint invoice_reminders_kind_check;
alter table invoice_reminders add constraint invoice_reminders_kind_check
  check (kind in ('issued', 'due', 'overdue_1', 'overdue_3', 'pause_staff_alert', 'pause_notice', 'manual'));
