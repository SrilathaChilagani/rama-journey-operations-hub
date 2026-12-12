# Active Context

> What is being worked on RIGHT NOW. Volatile — overwrite freely.
> Session-state file for Claude Code.

## Current Focus
- **2026-12-12:** Staff "Forgot password?" LIVE (ADR-032). Next action: owner resets her own admin password
  via /console → Forgot password? (first real test), then continues the end-to-end test run.
- **2026-12-12:** Store apps built (ADR-031, `mobile/README.md`); push code live but OFF until FCM_* / APNS_*
  are set; migration 019 applied. **PAUSED on the owner**, who will do the steps later: the full
  step-by-step list (A try APK → B Firebase → C Apple → D Google Play → E release) is in
  `docs/owner-todo.md` → "Mobile apps — your steps", with what Claude does after each step. When the
  owner says "Firebase files are in": read the `…firebase-adminsdk….json` / `firebase-service-account.json`
  at the repo root, fill FCM_* in `.env.local`, delete the key file, verify with a Google token request,
  set Vercel env, check `mobile/android/app/google-services.json`, rebuild APK → `~/Downloads/RamaCares-test.apk`.
- **2026-12-10:** Mobile app phase 1 LIVE (ADR-030): https://ramacares.in/app is the installed app's home.
  Next action: owner installs it on Android + iPhone and tries both portals; phase 2 (store apps via
  Capacitor + push) starts when the owner has Google Play + Apple organisation developer accounts.
- **2026-12-10:** Test data in the LIVE database for the owner's end-to-end test: staff login
  srilathapratap12+staff@gmail.com and patient "TEST — Demo Patient". Remove/close both after testing; don't count
  them in reports.
- **2026-12-05:** CA/lawyer page https://claude.ai/artifact/GQDZantTJVPfehiL4k3hxg (Claude Doc): CA questions C1–C7, lawyer L1–L7, draft breach plan,
  proposed retention schedule, provider DPA review. Next: owner shares it; when answers arrive, update
  site-config/invoices/terms and build retention clean-up. Vercel Hobby → Pro and Sentry DPA are owner actions.
- **2026-12-05:** Production-readiness review: software ready; launch blockers are owner items —
  UPI/bank details, lawyer-approved terms, prices, CA (GST/invoices), Telangana registration check,
  nurse/caregiver checks + insurance, one test-patient run. Next action: owner works through
  `docs/owner-todo.md`.
- **2026-12-04:** Refund reminders (ADR-029) LIVE — migration 018 applied, deployed, cron verified.
  2026-12-10: all 11 WhatsApp templates approved, incl. `rama_refund_scheduled`. Nothing pending.
- **2026-12-03:** Booking form label alignment fixed — "Age (optional)" is now one inline hint
  (same style as "Care needs (optional)") and the name/age inputs share a top edge. Verified at
  320/375/1280 px; 3 booking tests pass; build OK. Presentation only, no validation or schema change.
- **2026-11-29:** Staff SOP assistant completed (ADR-017). Closed care-needs selections only,
  staff-authenticated AI Gateway inference, canonical next-action safeguards, transient/read-only.
  Real anonymous inference succeeded; all 109 tests pass; build OK. Browser gate verified;
  signed-in request/result presentation tested with fixtures at 320/375/843/1280 px, no overflow.
  Actual signed-in end-to-end flow unavailable: no DATABASE_URL here. Vercel requires a server-only
  AI Gateway key; production configuration not changed. Do not claim production activation.
- **2026-11-29:** Admin audit log implemented (ADR-016): sign-in outcomes and important staff
  console changes, atomic save/event CTE, append-only database trigger, admin-only filters/pages.
  Tests use isolated PostgreSQL/PGlite; browser gate checked on phone/desktop. Live activation
  blocked by absent DATABASE_URL here. Code is safe to deploy with recording off by default.
  Activate only after migration 007 by setting STAFF_AUDIT_ENABLED=true on Vercel and redeploying.
  All 79 tests pass (23 audit-specific); latest preview build OK. No production migration applied.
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
- New-invoice WhatsApp LIVE 2026-12-04 (migration 017). All 8 WhatsApp templates approved (checked 2026-12-04 20:27 CST).
- Payment reminders (ADR-028) LIVE 2026-12-04; cron registered, templates approved.
- Invoices + due dates (ADR-027) LIVE 2026-12-04.
- **Owner's to-do list = `docs/owner-todo.md`.** Update it whenever an owner item is added or done.
- Payments ledger + settlement corrections (ADR-026) LIVE 2026-12-04. Owner to try on a test patient
  (payment → settlement → refund → void/re-issue).
- WhatsApp inbox LIVE. Owner to send a real WhatsApp to +91 91826 83228 and reply from /whatsapp.
- Care plan & quote (ADR-023) + contact details LIVE 2026-12-03; owner to test on a test patient.
- Price list + negotiated prices (ADR-024), legal name, service-page restyle LIVE 2026-12-03. Owner to
  add standard prices on /prices.
- Lifecycle build (ADR-022) LIVE; owner to click through signed in. Terms: draft live; owner sent brief (B1–B12 answered, tightened) for legal review 2026-12-04 — awaiting lawyer's T1–T19 wording.
- **2026-12-03:** WhatsApp alerts LIVE (templates approved, delivery confirmed). SOP assistant wired (Opus 5.5, SDK)
  but Anthropic account needs credit → then live test at /sop-assistant; owner's privacy/contact details; WhatsApp chat-button number; Meta business verification.
- **2026-12-01:** Rama Cares now on its OWN Twilio account (Full). Live SMS sign-in
  CONFIRMED. Old CalDoc subaccount closed. Sandbox skipped — owner has a Facebook
  account now and is registering the real Rama Cares WhatsApp sender via Twilio (self sign-up);
  then send Claude the sender number + staff numbers. Also set low-balance alert + SMS geo
  permissions in Twilio Console. Then sandbox join (new
  account's phrase) + staff numbers.
- **Now:** owner is joining the Twilio WhatsApp sandbox (Rama Cares subaccount). When they send the
  staff numbers: set `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886` + `STAFF_ALERT_WHATSAPP` in
  `.env.local` and Vercel (NOT the `TWILIO_WA_CONTENT_*` — sandbox is free text only), redeploy,
  live test with a ZZ enquiry, delete test rows.
- Configure the AI Gateway server key on the existing Vercel project, redeploy, and verify a
  real staff SOP request reads back its relevant steps/next action. Keep the current auth/database.
- Apply migration 007 in the existing Rama Cares database, enable STAFF_AUDIT_ENABLED on Vercel,
  redeploy, then verify signed-in admin activity readback and non-admin refusal on the live site.
- Verify an assessment request saves and appears in staff enquiries on the configured Vercel deployment.
- When owner fills values: copy to Vercel (`env -u VERCEL_TOKEN vercel env add …`), redeploy,
  live-test WhatsApp.
- Domain live: https://ramacares.in; email alerts send from @ramacares.in (verified live).
- Later: Phase 2 Lovable removal (then consider official Sentry SDK).
