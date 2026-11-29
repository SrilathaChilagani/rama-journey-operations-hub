# Active Context

> What is being worked on RIGHT NOW. Volatile — overwrite freely.
> Session-state file for Claude Code.

## Current Focus
- **2026-11-29:** Mobile-friendly assessment booking completed: care/contact/review steps,
  back/edit/retry preserves input, shared enquiry validation, mobile booking bar. No scheduling,
  caregiver assignment, map, server or schema changes. 19 tests pass; 320/375/843/1280 px browser
  checks clean. Preview save cannot be verified because DATABASE_URL is missing in this sandbox.
- **2026-11-29:** Confirmed staff sign-in is already built (Claude Code: `ca03234`, `c9d24b3`,
  `3cb1832`) — password + SMS code, `/staff` admin page, server-side checks on every console call.
  Do NOT re-build it or add Lovable Cloud auth.
- **2026-11-28:** Launch hardening done: `/privacy`, Sentry reporter (ADR-013), `/staff` logins
  page, enquiry spam limits (migration 006 applied). Pushed to `main` → Vercel.
- Waiting on owner (`.env.local` placeholders, then copy to Vercel production + preview):
  - WhatsApp via Twilio (ADR-015): sandbox join code from Twilio console (Rama Cares subaccount);
    staff numbers for `STAFF_ALERT_WHATSAPP`. Templates already submitted. (Email alerts + Sentry LIVE.)
  - Owner to revoke the Sentry setup tokens.
  - Privacy contacts + legal name in `src/lib/site-config.ts`.
- WhatsApp through Twilio for now (owner has no Facebook account; Meta direct deferred). Sandbox
  first; real sender later via Twilio self sign-up (needs Facebook login) + Twilio upgrade.

## Assumptions
- Claude Code is the only agent writing this memory bank (Lovable edits arrive as commits;
  reconcile them into `progress.md` at the start of a session by checking `git log`).
- Owner prefers no yes/no confirmations — proceed and finish.

## Next Action
- Verify an assessment request saves and appears in staff enquiries on the configured Vercel deployment.
- When owner fills values: copy to Vercel (`env -u VERCEL_TOKEN vercel env add …`), redeploy,
  live-test WhatsApp.
- Domain live: https://ramacares.in; email alerts send from @ramacares.in (verified live).
- Later: Phase 2 Lovable removal (then consider official Sentry SDK).
