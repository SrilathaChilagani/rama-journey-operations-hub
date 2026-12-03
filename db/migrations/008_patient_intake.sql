-- Patient intake: details staff record before giving a family member portal access.
-- Stored as one jsonb document validated by intakeSchema (src/lib/intake.ts) in the app server.
alter table patients add column if not exists intake jsonb;
alter table patients add column if not exists intake_completed_at timestamptz;
