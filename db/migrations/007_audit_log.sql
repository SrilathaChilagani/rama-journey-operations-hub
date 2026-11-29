-- Native Neon database: access is through the authenticated app server, not a public Data API.
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  action text not null,
  category text not null check (category in ('sign-in', 'staff', 'care')),
  outcome text not null check (outcome in ('success', 'failure')),
  target_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  login_key text check (login_key is null or login_key ~ '^[a-f0-9]{64}$')
);
grant select, insert on public.audit_events to current_user;
alter table public.audit_events enable row level security;
create policy audit_server_read on public.audit_events for select to current_user using (true);
create policy audit_server_insert on public.audit_events for insert to current_user with check (true);
revoke all on public.audit_events from public;
create index audit_events_time_idx on public.audit_events (occurred_at desc, id desc);
create index audit_events_actor_idx on public.audit_events (actor_id, occurred_at desc, id desc);
create index audit_events_action_idx on public.audit_events (action, occurred_at desc, id desc);

-- No app UI or server function can edit history; forbid accidental SQL updates/deletes too.
create function public.reject_audit_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'Audit events are append-only';
end;
$$;
create trigger audit_append_only before update or delete or truncate on public.audit_events
for each statement execute function public.reject_audit_mutation();