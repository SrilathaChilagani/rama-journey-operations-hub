-- WhatsApp inbox: messages people send to the Rama Cares WhatsApp sender, and staff replies.
-- `phone` is always the outside party (family member / enquirer), E.164. Which patient a phone
-- belongs to is looked up from family_contacts when reading, so it stays right as contacts change.
create table whatsapp_messages (
  id          uuid primary key default gen_random_uuid(),
  direction   text not null check (direction in ('in', 'out')),
  phone       text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  body        text not null default '',
  media_count integer not null default 0 check (media_count >= 0),
  provider_id text unique,                 -- Twilio MessageSid; makes webhook retries harmless
  status      text not null default 'received' check (status in ('received', 'sent', 'failed')),
  error       text,
  sent_by     uuid references staff_users (id) on delete set null,
  handled_at  timestamptz,
  handled_by  uuid references staff_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index whatsapp_messages_phone_idx on whatsapp_messages (phone, created_at desc);
create index whatsapp_messages_open_idx on whatsapp_messages (created_at desc)
  where direction = 'in' and handled_at is null;

-- Staff alert for a new incoming WhatsApp is a notification kind too.
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('enquiry_new', 'concern_new', 'incident_family', 'daily_report', 'whatsapp_in'));
