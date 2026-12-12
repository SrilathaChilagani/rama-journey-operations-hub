-- Store-app push notifications (ADR-031). One row per installed Rama Cares app on a phone, linked to
-- whoever last signed in on it: a staff login, or a family member's phone number. Push messages carry
-- no patient details (they only point to the app), and are recorded in `notifications` as channel 'push'.
create table push_devices (
  id            uuid primary key default gen_random_uuid(),
  token         text not null unique,
  platform      text not null check (platform in ('android', 'ios')),
  staff_user_id uuid references staff_users (id) on delete cascade,
  family_phone  text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  constraint push_devices_one_owner check ((staff_user_id is not null) <> (family_phone is not null))
);
create index push_devices_staff_idx on push_devices (staff_user_id);
create index push_devices_family_idx on push_devices (family_phone);

alter table notifications drop constraint if exists notifications_channel_check;
alter table notifications add constraint notifications_channel_check check (channel in ('whatsapp', 'email', 'push'));
