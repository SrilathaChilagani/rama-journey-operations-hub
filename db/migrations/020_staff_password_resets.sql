-- Staff "Forgot password?" (ADR-032). One row per emailed reset link. Only a SHA-256 of the link's token is
-- stored; a link works once, for 30 minutes. Using it signs the person out everywhere and forgets trusted
-- devices, so the next sign-in still needs the SMS code for staff with a phone on file.
create table staff_password_resets (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null unique,
  user_id     uuid not null references staff_users (id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index staff_password_resets_user_idx on staff_password_resets (user_id, created_at desc);
