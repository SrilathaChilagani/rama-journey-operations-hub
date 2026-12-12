# Progress

> Source of truth for project status and the log of every change the user requests.
> Update at the end of every session. Newest dated section at the bottom of "Done".

Last updated: 2026-12-12 — Claude Code (staff forgot password)

## ✅ Done / Working
### 2026-11-23
- Operations console built from the SOP: patient journey, caregivers, daily care log,
  incidents & complaints (`73dd4a4`).
- Patient-facing website with assessment request form; console moved to `/console` (`ce3a7de`).
- Find-care search/map/booking added (`d5c78fb`, `83b31d1`) then **rolled back** (`3a7957f`).
- Detail page for each of the four services (`da13ef2`).

### 2026-11-25
- Homepage modernised with fresh photography and sleek patient-facing design (`9ee5411`).
- Ten homepage care photos with automatic weekly rotation (`5e3d60f`).

### 2026-11-26
- Build tooling lockfile updated to vite-tanstack-config 2.28.0 (`cb4d789`).
- Project README written for Claude and other agents (`136362a`, `be54bfe`).
- Back button and website link added to staff console pages — `AppShell.tsx` (`4609c5a`).
- Memory bank (`memory-bank/`) + `CLAUDE.md` protocol set up (Claude Code) (`902cdb6`).
- Public enquiry form now emails the owner via Web3Forms (no longer writes the family's own
  localStorage); WhatsApp button prefilled with the enquiry on thank-you and error states.
- Staff console: footer link removed, `noindex` on console pages, cosmetic passcode screen in
  `AppShell` with "Lock console" link. Settings in `src/lib/site-config.ts`. 5 new tests.

### 2026-11-27
- Vercel project `rama-journey-operations-hub` linked (GitHub connected, env `DATABASE_URL`
  = new Neon DB `ep-calm-darkness…`, `NITRO_PRESET=vercel`). First production deploy of `main`
  READY at https://rama-journey-operations-hub.vercel.app (/, /console, /services/* = 200).
- Homepage photos downloaded from Lovable storage (sizes verified) into `src/assets/*.jpg`;
  asset pointers removed (`e6da88e`).
- telemed-in audited: no Rama Cares code, tables or schema — nothing to remove. Rama
  `.env.local` trimmed from a full telemed-in copy to Rama-only keys (59 identical telemed values
  removed; comment that broke `DATABASE_URL` removed). Vercel `DATABASE_URL` re-set clean
  (production + preview).
- Enquiries saved to Neon `enquiries` table; new console page `/enquiries`; Web3Forms removed.
- Real staff sign-in (email + scrypt password, httpOnly session, lockout) replaces the passcode;
  `staff-gate.ts` deleted. `db/migrations/001_…sql` applied to Rama DB. Scripts `db:migrate`,
  `staff:create`. 14 tests pass; browser end-to-end test passed (form → DB → sign-in → list →
  status → sign-out; server refuses data without session). Test data deleted.
- Pushed `e6da88e` + `ca03234`; Vercel auto-deployed. Live check: form saved a row in Neon
  (deleted after), live sign-in queries the DB, photos load.

- **Live SMS sign-in confirmed by owner on phone (autofill + trust device).**
- Staff SMS sign-in code (ADR-009): migration 002 applied; two-step UI with autofill,
  resend timer, trust-device; `staff:phone` script. 19 tests pass; browser e2e against a fake
  Twilio passed (masked phone, no session before code, wrong code rejected, auto-submit,
  trusted device skips code, untrusted device asked). Test data deleted.

- **Phase 1 (ADR-010):** console data in Neon (migration 003), server-side SOP checks, DB
  assignment-gate constraint, enquiry → patient button, demo data removed. 21 tests pass.
  Browser e2e (11 steps) passed: enquiry→patient, caregivers, journey gates, server refused an
  injected unqualified caregiver, tier change dropped unqualified backup, logs, incidents,
  complaints, second device sees same data, audit column set. Test data deleted.

- **Phase 2 (ADR-011):** family portal `/family` + staff "Family portal access" panel; migration
  004; `normalizePhone` (+3 tests, 24 total). E2E vs fake Twilio passed: unregistered number gets
  same screen + no SMS; consent stored; portal content; staff notes + other patients hidden;
  forged cross-family request refused; concern → staff "from family" → ack shown to family;
  removing access ends session; phone normalised; hourly limit. Desktop + mobile screenshots
  checked. Test data deleted.

- **Notifications (ADR-012):** migration 005, notify module + wording, triggers in enquiry/
  concern/incident/shift-log, `/notifications` page, family prefs in portal, consent text
  mentions WhatsApp. 32 tests pass. E2E vs fake Twilio+Resend passed (staff alerts WA+email,
  daily report only to consented + opted-in, failed send logged with reason, Green → none,
  Amber → opted-in families, no staff notes, concern alert, pref saved). Test data deleted.
  Env placeholders added to `.env.local` (empty → no recipients, nothing sent or logged).

### 2026-11-28
- **Privacy policy** `/privacy` (DPDP: collection, purposes, consent, sharing/processors,
  storage outside India, retention, rights, grievance, cookies). Linked from footer, enquiry form
  and family consent screen. Business/grievance contacts are `[TO SET]` in `site-config.ts`.
- **Sentry error alerts (ADR-013):** dependency-free reporter, browser + server + server-function
  middleware; `Refusal` class for expected errors (not reported). Needs `VITE_SENTRY_DSN`.
- **Staff logins page** `/staff` (admins only): add, edit name/mobile/role, turn off/on, reset
  password (signs them out everywhere); can't lock yourself out.
- **Enquiry spam limits:** migration 006 (`ip_hash`, `phone_key`, `alerted`); 3/phone/day (first
  alerts staff), 5/IP/hour, staff alerts capped 20/hour; friendly messages on the form.
- Bug found by e2e and fixed: a NUL character in any form crashed the save → `query()` strips it.
- 49 unit tests pass; 11-step browser e2e (fake Sentry) passed; build + typecheck clean; no server
  code in client bundle. Test data deleted.
- **Email alerts live:** Resend domain ramacares.in verified (owner); `RESEND_API_KEY`,
  `NOTIFY_EMAIL_FROM`, `STAFF_ALERT_EMAILS` added to Vercel production + preview; redeployed.
  Live test: enquiry on https://ramacares.in → staff email logged `sent` with Resend id. Test
  enquiry + log row deleted.
- **Sentry live:** org `medplex` (us region, shared with CalDoc/telemed but separate team + project):
  team `rama-cares`, project `rama-cares` (id 4512512165740544). Data scrubbers + IP scrubbing on;
  allowed domains `ramacares.in`, `*.ramacares.in`, `*.vercel.app`, `localhost`; spike protection
  on; workflow "Rama Cares: email on every new issue" → team email (plus Sentry's default
  high-priority alert). `VITE_SENTRY_DSN` in `.env.local` + Vercel prod/preview; redeployed.
  Live test: browser uncaught error + server-function validation fault → 2 events received, 0
  rejected. Setup token removed from `.env.local` (owner to revoke in Sentry).
- **WhatsApp → Meta Cloud API directly (ADR-014):** `sendWhatsApp` posts approved templates to
  Graph API; 4 UTILITY templates in `src/lib/wa-templates.ts` (`rama_enquiry_new`,
  `rama_concern_new`, `rama_incident_update`, `rama_daily_report`); `bun run wa:templates`
  submits/checks them. Twilio kept only for SMS codes. Privacy page lists Meta (WhatsApp) as a
  processor. `.env.local` placeholders `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
  `WHATSAPP_BUSINESS_ACCOUNT_ID` (replaced `TWILIO_WHATSAPP_FROM`). Sentry test fixed to ignore a
  real DSN in `.env.local`. 51 tests pass; typecheck + build clean.
- **WhatsApp back on Twilio for now (ADR-015):** provider auto-select (Meta if its keys set, else
  Twilio). Twilio sends approved Content templates (`TWILIO_WA_CONTENT_*`) or free text in the
  sandbox. `bun run wa:twilio-templates` created the 4 templates in the Rama Cares subaccount and
  submitted them to WhatsApp (status "received", UTILITY); Content SIDs saved in `.env.local`
  (not yet in Vercel). 53 tests pass.

### 2026-11-29
- Audit implementation reconciled from Lovable commit `b1d1474`; production activation still pending.
- Staff SOP assistant implemented at /sop-assistant (ADR-017): non-identifying care selections,
  existing staff sign-in, AI Gateway default Responses model, relevant journey steps and canonical
  SOP-checked next action. No patient lookups, free text, persistence or console mutations.
  Real anonymous elderly-care inference succeeded. All 109 tests passed, including 30 new assistant
  privacy/SOP/auth/inference/UI cases. Build OK. Signed-out gate checked at 375/843/1280 px;
  signed-in form/result checked using isolated fixtures at 320/375/843/1280 px without overflow
  or page errors; urgent warning, confirmation, clear and stale-result invalidation verified.
  Live signed-in inference remains unverified: sandbox has no DATABASE_URL; Vercel AI key
  configuration has not been inspected or changed. README documents server-only key setup.
- Staff sign-in confirmed already built (`8e451c9`); no replacement authentication added.
- Mobile booking implementation saved as `2af422b` (Lovable); reconciled at audit-log task start.
- Mobile assessment booking: care/contact/review steps, shared enquiry validation, editable review,
  preserved details on back/retry, larger touch targets, phone-friendly inputs and a mobile booking bar.
  Existing submitEnquiry API, staff workflows and assessment gate unchanged. 19 targeted tests pass;
  browser checks at 320/375/843/1280 px found no overflow or page errors; preview build OK.
- Actual preview submission reached the existing error/retry state: DATABASE_URL is unavailable in
  this sandbox. Database save/readback was not verified; success/retry tested with a mocked API only.
- Admin audit implementation: append-only migration 007, server-generated sign-in outcomes and
  important console/staff-account changes, atomic mutation+event SQL, strict metadata allowlist,
  admin-only /audit with staff/category/action/outcome/date filters, keyset pagination and retry.
  Default-off STAFF_AUDIT_ENABLED rollout switch protects existing Vercel sign-ins until migration.
  Real PostgreSQL tests run in isolated PGlite; signed-out mobile/desktop gate checked in browser.
  All 79 regression tests pass, including 23 audit-specific tests; latest preview build OK.
  Production migration/activation and real signed-in browser readback remain unverified: no database
  credentials available in sandbox. README and ADR-016 cover activation and coverage.

### 2026-12-01
- **Own Twilio account for Rama Cares** (off CalDoc's): new account "RamaCares", upgraded (Full),
  $20 balance. Created Verify service "Rama Cares" (6-digit, don't-share warning, lookup on).
  Recreated + submitted the 4 WhatsApp Content templates (status "received", UTILITY); new
  `TWILIO_WA_CONTENT_*` SIDs in `.env.local`. Vercel prod + preview `TWILIO_ACCOUNT_SID`,
  `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` switched to the new account; redeployed.
  Staff phone numbers in the DB are unchanged.
- Live sign-in failed: Twilio **21608** — new account needs an approved **Primary Compliance Profile**
  (Trust Hub) before texting unverified numbers. Workaround: add numbers as Verified Caller IDs.
  Server now logs Twilio Verify error codes (`src/server/twilio.ts`) so Vercel logs show the reason.
- Fixed by owner: own number added as Verified Caller ID; Primary Customer Profile "Rama Cares"
  **twilio-approved** (2026-12-01) → SMS to any number allowed. **Live SMS sign-in on the new
  account confirmed by owner (2026-12-01).** Old subaccount in CalDoc's Twilio closed by owner.
- **Rama Cares WhatsApp sender live in Twilio:** +91 91826 83228, display name "Rama Cares", Online
  (Meta business portfolio + WABA created via Twilio self sign-up). Vercel prod + preview now have
  `TWILIO_WHATSAPP_FROM`, `STAFF_ALERT_WHATSAPP` (3 test/staff numbers) and the 4
  `TWILIO_WA_CONTENT_*`.
- **WhatsApp templates were stuck at "received"** (submitted before the WABA existed → never
  forwarded to Meta). Deleted and resubmitted → now **pending** Meta review; new Content SIDs in
  `.env.local` + Vercel; redeployed. Live test before resubmission: WhatsApp alerts accepted by
  Twilio but **undelivered 63016** (template not approved). Email alert sent fine.
- **Audit history live:** fixed flaky audit tests (PGlite ms clock ties → test-only µs tick +
  content matching; 112/112 pass ×15 runs, `da64036`); migration 007 applied (append-only guard
  confirmed); `STAFF_AUDIT_ENABLED=true` on Vercel prod + preview; redeployed. Live probe: failed
  sign-in for a fake email recorded as `staff.sign_in_failed` / invalid_credentials, no actor, no
  email stored. That probe row stays (append-only by design).
- **Mobile booking verified live** (iPhone 13 viewport): validation message, 3 steps, review,
  "Assessment requested.", no page errors; enquiry saved; test rows deleted.

### 2026-12-02
- Site colours matched to the Rama Cares logo — deep teal + warm orange (Lovable, `7343a31`, `src/styles.css` only).
- **WhatsApp alerts LIVE (2026-12-03):** Meta approved all 4 templates. Live test enquiry → email
  sent + WhatsApp **delivered** to all 3 staff numbers from the Rama Cares sender. Test rows deleted.
- **Meta business verification completed by owner (2026-12-03).** Sender quality rating HIGH; limit
  still 250/24 h at check time (Meta raises it after verification is processed + sending history).
- **WhatsApp business profile set** (Twilio sender `XE13c4…`): logo `public/whatsapp-profile.png`
  (640×640, served at ramacares.in/whatsapp-profile.png — keep that file), about, description,
  website, category Medical and Health. Email/address left blank until owner's contact details.
  Display name "Rama Cares" set; number still shows to people who haven't saved it until Meta
  business verification.
- **Automatic WhatsApp payment reminders live (ADR-028, `3407992`).** Daily 09:30 IST cron; templates approved. 180 tests pass.
- **Invoices + due dates live (ADR-027).** Migration 015 applied. 174 tests pass.
- **Owner to-do list:** `docs/owner-todo.md` — single list of everything waiting on the owner (keep it current).
- **Payments ledger + settlement corrections live (ADR-026, `cb51be9`)** and package early-end settlement
  (ADR-025, `4ae9493`). Migrations 013–014 applied. 170 tests pass.
- **Price list + negotiated prices live (ADR-024, `a91a9d4`):** migration 012 applied; service pages
  restyled; legal name TRICON CODE PRIVATE LIMITED shown. 163 tests pass.
- **Care plan & quote live (ADR-023, `eaa3299`):** migration 011 applied; patient-card editor, printable
  quote /plan/$id, family-portal acceptance, step 3→4 gate. Contact details live. 160 tests pass.
- **Lifecycle features live (ADR-022, `b19233a`):** Reassign button + caregiver history, caregiver
  Left, lead pipeline, edit patient details, Equipment & supplies bookable, Handovers/notes/tasks.
  Migration 010 applied. 153 tests pass.
- **Production-readiness audit (2026-12-03):** public pages crawled desktop + iPhone (links OK, no
  console errors, no sideways scroll). Fixed: closure (step 8) now releases caregiver + backup, refuses
  new daily logs / nurse visits, and stops family WhatsApps (rule `careClosed` in care-rules.ts);
  emergency "call 108" note on booking form + footers; service pages get the logo header + full
  footer, "Staff console" link removed; 404 tab title; bigger footer tap targets. New end-to-end
  journey test `src/server/journey.test.ts` (enquiry → closure, real Postgres in memory). New
  `docs/compliance-checklist.md`. 140 tests pass.
- **WhatsApp inbox live (ADR-021):** migration 009 applied; Twilio sender webhook set to
  https://ramacares.in/api/whatsapp/inbound (POST); unsigned POST → 403; signed live test stored and
  staff email sent; test rows deleted. Chat button still waits for the new SIM (owner decision).
- **SOP assistant → Anthropic SDK + Claude Opus 5.5 (ADR-020):** structured output replaces forced tool
  use (400 on current models), refusal fallback on, no auto-retry. 117 tests pass ×3. `ANTHROPIC_API_KEY`
  in Vercel prod + preview. Live call reached Anthropic but **account has no credit** (400 "credit
  balance is too low") — owner to add credit, then retest.
- Pulled Lovable `4d07f27`…`dfb43a9`: SOP assistant → Claude directly (ADR-018), patient intake before
  family access (ADR-019, migration 008), logo + favicon, booking age-field alignment. 116 tests pass
  ×3, typecheck + build clean; live on ramacares.in. Migration 008 **applied** 2026-12-03 (intake +
  intake_completed_at columns confirmed; 0 patients so far). Still pending: `ANTHROPIC_API_KEY` empty locally and absent in Vercel (placeholder added).

### 2026-12-04
- **Refund reminders (ADR-029):** staff WhatsApp + email 2 working days before the refund deadline,
  on it, then every overdue working day until the refund is recorded; family WhatsApp when a settlement
  with a refund is recorded and when the refund is paid (with reference). Runs in the 09:30 cron after
  payment reminders. Notices listed under the settlement summary. 186 tests pass, build OK. Templates
  `rama_refund_staff/_scheduled/_paid` submitted; SIDs in `.env.local` + Vercel. Migration 018 applied,
  deployed (`23f1546`), cron verified live.
### 2026-12-10
- WhatsApp template check (`bun run wa:twilio-templates`): all 11 Twilio templates approved,
  including `rama_refund_scheduled`, so family refund-scheduled messages can now be delivered.
- Installable app, phase 1 (ADR-030): manifest, icons, offline-only service worker, `/app` portal
  chooser with install help. Build OK; 186 tests pass; `/app`, manifest, sw.js, icons served (dev
  server); layout checked at 500 px.
- Fixed a date-dependent test: `refund-reminders.test.ts` now pins the settlement's `created_at`
  (deadline counts from it), so it no longer fails after 4 Dec 2026. Production code unchanged.
### 2026-12-12
- Store apps built (ADR-031): `mobile/` Capacitor 9 project (Android + iOS, `in.ramacares.app`) loading
  ramacares.in/app; icons/splash generated; Android debug APK builds (7 MB). Push end to end in code:
  migration 019 `push_devices` (applied to production), `src/server/push.ts` (FCM + APNs), generic
  wording, registration after staff sign-in / family consent, unregister on sign-out, pushes alongside
  WhatsApp/email. 196 tests pass (10 new push tests), tsc clean, build OK. Privacy page lists app
  notifications + Google/Apple push (updated 12 Dec 2026). Push stays off until FCM_* / APNS_* are set.
- Staff "Forgot password?" (ADR-032): emailed single-use 30-minute link, `/reset-password`, migration 020
  (applied to production), audit events, sign-out everywhere after reset. 5 new tests (caught and fixed a
  rate-limit bug before release); 201 tests pass; tsc clean; build OK; sign-in and expired-link screens
  checked in the browser. Family sign-in now says there's no password (phone + SMS code).

## 🐞 Known Issues / Limitations
- **Store apps not run on a device or emulator yet.** This Mac's Android emulator and system images are
  x86_64 (can't run on Apple silicon) and Xcode isn't installed, so the APK was built but not launched;
  iOS project not compiled. Owner to install the APK on an Android phone; install Xcode for iOS.
- **Refund deadline uses the UTC date** of the settlement (`s.createdAt.slice(0, 10)` in
  `src/lib/payments.ts`): a settlement made 00:00–05:29 India time counts from the previous day, so the
  deadline is one day earlier (stricter, not later). Fix by converting to IST if it matters.
- **iPhone app install is manual** (Safari → Share → Add to Home Screen) until store apps exist (ADR-030).
- **Vercel project on Hobby plan** — its DPA covers only Pro/Enterprise and Hobby is non-commercial; owner to upgrade to Pro before launch.
- **Sentry DPA not yet accepted** (opt-in, unlike the other providers).
- No automatic data retention clean-up yet — periods proposed (CA/lawyer page), awaiting confirmation.
- Invoice settings `gstin`, `sacCode`, `invoiceAddress`, `upiId`, `bankDetails` empty in `site-config.ts` — owner + CA to fill; CA to confirm the invoice format for GST.
- Fixed 2026-12-03: refusal messages weren't shown on pages with `loadConsoleData={false}` (Enquiries) — AppShell now shows an ErrorBanner there.
- Privacy policy text should get a lawyer's review before launch.
- **Terms of service:** draft live at /terms (not in force). B1–B12 accepted by owner; waiting on lawyer's wording for T1–T19 (`docs/terms-legal-review.md`); then set `termsStatus: "approved"`, link from footer/quote/portal "I agree". Contact details + legal name done 2026-12-03.
- Console screens not clicked through signed-in by Claude (needs SMS code / prod test data) —
  server-level journey test covers the logic; owner UAT script recommended.
- Audit history only covers events from 2026-12-01 onward (no historical coverage).
- Android Chrome full SMS auto-fill needs a custom Verify template ending `@ramacares.in #<code>` (Twilio support approval); keyboard suggestion works now.
- Twilio console-only settings still to do: low-balance alert / auto-recharge, SMS geo permissions (India + family countries).
- **SOP assistant blocked by Anthropic billing** — add credit at console.anthropic.com → Plans & Billing.
- WhatsApp sender limit still 250 customers/24 h — business verification done 2026-12-03; recheck later.
- Resend API key is send-only (can't list domains) — fine for the app.
- No automatic retry for failed notifications.
- Owner should revoke the `rama-cares-setup` Sentry personal tokens (both) — no longer needed.
- Two test issues in Sentry `rama-cares` ("Rama Cares test error from browser", a validation error on `submitEnquiry`) — owner can resolve them.
- Sentry reporter has no breadcrumbs/source maps (ADR-013).
- Existing Lovable code doesn't pass `prettier/prettier` lint (pre-existing).
- Complaint/status checkboxes update after the server confirms (~0.5 s), not instantly.
- All console data loads in one request — fine now, paginate when records grow.
- Owner's shell profile sets a stale `VERCEL_TOKEN` that overrides `vercel login`; run the CLI
  as `env -u VERCEL_TOKEN vercel …` (or remove it from the profile).

## 📋 Next Up (open items from README)
00. **Patient intake** — apply migration 008 (`bun run db:migrate`), then fill an intake and add a family member on the live console.
0a. **SOP assistant** — owner chose Claude direct (ADR-018, code done 2026-12-03). Add server-only `ANTHROPIC_API_KEY` to Vercel prod + preview, redeploy,
    and verify a real staff request/readback. Requires existing database/session and deployment access.
0. ~~Audit activation~~ — done 2026-12-01. Owner to open /audit once signed in.
1. ~~Messaging go-live~~ — done 2026-12-03 (email, SMS codes, WhatsApp). Remaining: Meta business
   verification (raises 250/day limit); WhatsApp reply handling (optional); Meta direct later (ADR-014).
1b. **Owner config** — privacy contact fields in `site-config.ts`. (Sentry done 2026-11-28.)
2. ~~Booking go-live verification~~ — done 2026-12-01. Caregiver search and maps remain rolled back; must respect assessment gate if requested.
3. **Prices and pay** — still `[TO SET]`.
4. **Contact details** — phone/email/address not final.
5. **Domain** — live at https://ramacares.in (2026-11-28). Resend verified.

## 📝 Change Request Log
> Every change the user asks for, in order. Status: Requested | In progress | Done | Rolled back | Dropped.

| Date | Request | Status | Commit / files |
| --- | --- | --- | --- |
| 2026-11-23 | Find-care search by area/PIN with map and booking | Rolled back | `83b31d1` → `3a7957f` |
| 2026-11-26 | Back button + website link on console pages | Done | `4609c5a` |
| 2026-11-26 | Set up memory bank like telemed-in to record all requested changes | Done | `902cdb6` |
| 2026-11-26 | Publish website on Hostinger domain (steps given; user to do DNS + Lovable connect) | Dropped — replaced by Vercel hosting (ADR-007) | — |
| 2026-11-26 | Make enquiries reach staff: email via Web3Forms + WhatsApp button | Superseded by DB version (2026-11-27) | `src/lib/enquiry.ts`, `src/routes/index.tsx` |
| 2026-11-26 | Hide staff console: remove footer link, noindex, passcode screen | Superseded by real staff logins (2026-11-27) | `AppShell.tsx` |
| 2026-11-26 | Leave Lovable entirely: host on Vercel (not Lovable), own Postgres/Sentry/etc., no Lovable association long-term | In progress — decisions made (ADR-007); Vercel live; photos fixed (`e6da88e`); next: push, DB schema, staff auth | ADR-007, `e6da88e` |
| 2026-11-27 | Log in to Vercel, link project, find why production deployment missing | Done — deployed clean `main`; photos fixed | `e6da88e` |
| 2026-11-27 | Remove Rama Cares references from telemed-in; keep the two fully separate | Done — none existed in telemed-in; Rama `.env.local` trimmed of telemed values | `.env.local` (local only) |
| 2026-11-27 | Rebuild enquiries + console protection on the new Neon DB (no Web3Forms/passcode) | Done — pushed `ca03234`, live-verified on Vercel | ADR-008, `db/`, `src/server/`, `src/lib/api/` |
| 2026-11-27 | Create owner's console login using the password in `.env.local` | Done — admin login created, verified on live site | DB only |
| 2026-11-27 | Staff login: password + SMS code (Twilio Verify, Rama Cares subaccount) with code autofill | Done — live SMS sign-in confirmed by owner (2026-11-27) | ADR-009, `db/migrations/002…`, `src/server/twilio.ts` |
| 2026-11-27 | Add Twilio variable placeholders to `.env.local`; always add placeholders for new keys | Done — owner fills values | `.env.local` (local only) |
| 2026-11-27 | Use the Twilio keys added to `.env.local`; rename Ourspace subaccount to Rama Cares | Done — Verify service created, keys in Vercel; owner number verified + attached; **live SMS sign-in confirmed working by owner** | Twilio + Vercel env |
| 2026-11-27 | Phase 1: move console data (patients, caregivers, care logs, incidents, complaints) from browser storage to the Neon DB | Done | ADR-010, `db/migrations/003…`, `src/lib/api/console.ts` |
| 2026-11-27 | Phase 2: family portal at /family — guardian phone + SMS code, daily reports, care plan, nurse visits, raise a concern; homepage styling | Done | ADR-011, `db/migrations/004…`, `src/routes/family.tsx` |
| 2026-11-27 | Notifications: WhatsApp + email — new enquiry & family concern → staff; Red/Amber incident & daily report → family | Done — awaiting owner's Resend key + WhatsApp sandbox setup | ADR-012, `db/migrations/005…`, `src/server/notify.ts` |
| 2026-11-28 | Privacy policy page, Sentry error alerts, Staff page (add/disable/reset logins), spam limits on enquiry form | Done — awaiting owner's Sentry DSN + privacy contact details | ADR-013, `db/migrations/006…`, `src/routes/privacy.tsx`, `src/routes/staff.tsx`, `src/lib/sentry.ts` |
| 2026-11-28 | Connect domain ramacares.in (Hostinger) to Vercel | Done — DNS at Hostinger (A @ 76.76.21.21, CNAME www); HTTPS live; www 308-redirects to ramacares.in; `APP_BASE_URL` set | Vercel domains |
| 2026-11-28 | Email alerts set up — check and turn on | Done — keys in Vercel, redeployed, live enquiry email sent | Vercel env |
| 2026-11-28 | Set up Sentry for Rama Cares (separate project in existing account) — do all steps | Done — team + project created via API, alerts/scrubbing/domains/spike protection set, DSN in Vercel, live test events received | Sentry + Vercel env |
| 2026-11-28 | WhatsApp via Meta Cloud API directly (not Twilio); Twilio kept only for SMS sign-in codes | Done (code), deferred — owner chose Twilio for now (ADR-015); Meta path kicks in when its keys are set | ADR-014, `src/server/notify.ts`, `src/lib/wa-templates.ts`, `scripts/wa-templates.ts` |
| 2026-11-28 | WhatsApp through Twilio for now (Meta direct kept for later) | Done (code + templates submitted) — awaiting sandbox join / sender | ADR-015, `src/server/notify.ts`, `scripts/twilio-wa-templates.ts` |
| 2026-11-29 | Check whether Claude had already built staff sign-in before creating it | Done — already built (`ca03234`, `c9d24b3`, `3cb1832`); `/console` verified to show the sign-in gate when signed out; nothing new created | — |
| 2026-11-29 | Build mobile-friendly booking | Done — UI/tests verified; database readback unavailable in this sandbox | `src/components/rc/AssessmentBooking.tsx`, booking tests, homepage and scoped styles |
| 2026-11-29 | Add admin audit log for staff sign-ins, failed login attempts and important console changes with filters | In progress — implementation/tests done; live migration/activation blocked by missing database credentials | ADR-016; migration 007; src/server/audit.ts; src/lib/api/audit.ts; src/routes/audit.tsx; auth/console hooks |
| 2026-11-29 | Staff-only AI Gateway assistant for non-identifying service requests and SOP next actions | Done — code/tests/real inference; live signed-in verification blocked | ADR-017; src/lib/sop-assistant.ts; src/lib/api/sop-assistant.ts; src/server/sop-assistant.ts; src/routes/sop-assistant.tsx; adjacent tests |

- 2026-11-29 | Family portal: show care request status (all 8 steps done/current/upcoming) and next actions for Rama Cares and the family | Done | src/lib/care-rules.ts (familyRequestStatus), src/lib/family-status.test.ts, src/routes/family.tsx
| 2026-11-30 | Keep Rama Cares separate from the CalDoc US company (don't use it for Rama Cares accounts) | Done — recorded in productContext | `memory-bank/productContext.md` |
| 2026-12-01 | Move Rama Cares to its own new Twilio account (off CalDoc's) and make it production-ready | Done — live SMS sign-in confirmed; compliance profile approved. Remaining: close old subaccount, sandbox join, WhatsApp sender (needs Facebook) | Twilio + Vercel env |
| 2026-12-01 | Turn on WhatsApp alerts with the new Rama Cares sender (+91 91826 83228) and test numbers | Done 2026-12-03 — templates approved; live delivery confirmed to all 3 numbers | Vercel env |
| 2026-12-01 | Turn on audit history (migration 007 + STAFF_AUDIT_ENABLED) and check the mobile booking form on the live site | Done — audit live + probe recorded; booking verified on mobile; flaky audit tests fixed | `db/migrations/007_audit_log.sql`, Vercel env |
| 2026-12-02 | Match site colours to the Rama Cares logo (teal + orange) — made in Lovable | Done | `7343a31` |
| 2026-12-03 | Show brand orange on the website and use the Rama Cares logo | Done | RamaLogo.tsx, styles.css |
| 2026-12-03 | Use the exact uploaded Rama Cares logo mark and favicon | Done | src/assets/rama-cares-mark.png, public/favicon.png |
| 2026-12-03 | Staff password + text-code sign-in on ramacares.in | Dropped — already built and confirmed live 2026-12-01 | none |
| 2026-12-03 | Family portal to view progress without console access | Dropped — already built (/family, SMS sign-in, journey timeline) | none |
| 2026-12-03 | Patient intake form before family link | Done in code (ADR-019); needs migration 008 applied, live save unverified | db/migrations/008_patient_intake.sql, src/lib/intake.ts, src/routes/patients.tsx |
| 2026-12-03 | Publish from Lovable to ramacares.in + walk family flow | Dropped — ramacares.in is served by Vercel from GitHub; Lovable publish cannot update it; family flow needs owner sign-in and SMS | none |
| 2026-12-03 | Wire SOP assistant to live console for real AI answers | Done in code — switched to Claude directly (ADR-018); owner must add ANTHROPIC_API_KEY in Vercel and redeploy | src/server/sop-assistant.ts |
| 2026-12-03 | Fix booking form alignment: "Age (optional)" sat lower than "Full name" | Done — hint moved inline, columns aligned, verified at 320/375/1280 px | src/components/rc/AssessmentBooking.tsx |
| 2026-12-03 | Pull Lovable changes (SOP assistant on Claude, patient intake, logo) | Done — pulled + verified; 008 applied; Anthropic key pending | `dfb43a9` |
| 2026-12-03 | Apply migration 008 (patient intake) to the Rama Cares database | Done — columns confirmed, console 200 | `db/migrations/008_patient_intake.sql` |
| 2026-12-03 | Set up SOP assistant with the Anthropic key | Done (code + Vercel key) — awaiting Anthropic credit; then live test | ADR-020, `src/server/sop-assistant.ts` |
| 2026-12-03 | Set up the WhatsApp business profile (logo, about, website) for +91 91826 83228 | Done — logo, about, description, website, category set via Twilio | `628a46b`, Twilio sender profile |
| 2026-12-03 | Meta business verification for Rama Cares | Done by owner — waiting for Meta to raise limit / show name | Meta Business |
| 2026-12-03 | Chat button: keep +91 91826 83228 for alerts; owner to get a new SIM on the WhatsApp Business app for the chat button | Decided — awaiting new number | `src/lib/site-config.ts` |
| 2026-12-03 | WhatsApp reply handling: receive messages sent to +91 91826 83228, alert staff, console inbox, reply from console | Done — migration 009 applied, deployed (`586abea`), Twilio webhook → /api/whatsapp/inbound, signed live test stored + staff email sent (test rows deleted). Owner to send a real WhatsApp to confirm | ADR-021, `db/migrations/009…`, `src/server/whatsapp-inbox.ts`, `src/routes/whatsapp.tsx`, `src/routes/api/whatsapp/inbound.ts` |
| 2026-12-03 | Full end-to-end test of ramacares.in: buttons, text/alignment, all flows enquiry→lead→patient→onboarding→daily comms→offboarding, staff changes; production readiness + compliance notes | Done — fixes deployed; gaps listed for owner priority; `docs/compliance-checklist.md` | `src/server/journey.test.ts`, `src/lib/care-rules.ts`, `src/routes/services.$slug.tsx` |
| 2026-12-03 | Build: (1) caregiver leaving + Reassign button (caregiver left / family wants a change → pick an available, qualified caregiver), (3) edit patient details, (2) lead management (notes, follow-up, converted/lost + reason), (6) Equipment & supplies bookable, (5) staff handovers/notes/tasks with free text + standard-task checklist | Done — migration 010 applied, deployed (`b19233a`), live smoke check OK (4 booking options, console pages load, no errors). Owner to click through signed in | ADR-022, `db/migrations/010_lifecycle.sql`, `src/server/assignments.ts`, `src/routes/{caregivers,patients,enquiries,notes}.tsx` |
| 2026-12-03 | Contact details on the site: phone 9182683228, email admin@ramacares.in, contact person Pavan Kumar Chilagani | Done — live on footers, service pages, privacy (grievance officer), printable quote; WhatsApp profile email set | `src/lib/site-config.ts`, `src/components/rc/ContactLine.tsx` |
| 2026-12-03 | Build care plan & quote records (step 3) | Done — migration 011 applied, deployed (`eaa3299`), live check OK. Owner to try on a test patient | ADR-023, `db/migrations/011_care_plans.sql`, `src/server/care-plans.ts`, `src/routes/plan.$id.tsx` |
| 2026-12-03 | Owner confirmed: Pavan Kumar Chilagani is grievance officer; admin@ramacares.in receives email. Legal name: TRICON CODE PRIVATE LIMITED | Done — live on privacy, footers, quote header (`a91a9d4`) | `src/lib/site-config.ts` |
| 2026-12-03 | Restyle service pages' main content to match the homepage | Done — live on all 4 service pages, desktop + mobile, no errors (`a91a9d4`) | `src/routes/services.$slug.tsx` |
| 2026-12-03 | Price list + capture negotiated prices (list price vs agreed price, who/why) on quotes | Done — migration 012 applied, deployed (`a91a9d4`), live check OK. Owner to add standard prices | ADR-024, `db/migrations/012_price_list.sql`, `src/routes/prices.tsx`, `src/server/price-list.ts` |
| 2026-12-03 | Draft the Terms of service page + list what's needed from the lawyer | Done — draft /terms (banner, noindex, not in footer while `termsStatus: "draft"`), lawyer brief `docs/terms-legal-review.md` (B1–B11 owner decisions, T1–T19 legal questions) | `src/routes/terms.tsx`, `src/lib/site-config.ts` |
| 2026-12-04 | Turn the lawyer brief into a shareable page | Done — Claude Doc "Rama Cares — Terms of service: brief for legal review" https://claude.ai/artifact/7aykWBvLTcLybQoEmUwdYq (private until owner shares; B1–B11 table to fill in) | `docs/terms-legal-review.md` (repo copy) |
| 2026-12-04 | WhatsApp chat-button number 6300632863 (WhatsApp Business app) — complete WhatsApp setup | Done — `whatsappNumber: "916300632863"`: booking-form buttons, family portal "Message the care team", footer "WhatsApp us" | `src/lib/site-config.ts`, `src/components/rc/ContactLine.tsx` |
| 2026-12-04 | Recommended answers for B1–B11 (market standards + suggested policies) | Done — laid as 11 suggestion cards in the lawyer-brief doc's "Our answer" column for the owner to accept/edit | Claude Doc 7aykWBvLTcLybQoEmUwdYq |
| 2026-12-04 | Make B1–B11 policies clear and hard to abuse | Done — tightened versions laid as 11 replacement suggestions + new row B12 (rules for every policy: written time-stamped notice, console records as evidence, 24 h complaint window, replacement limits, abuse = immediate end, discounts lapse, single account holder, written waivers only, CPA 2019 check) in the lawyer-brief doc | Claude Doc 7aykWBvLTcLybQoEmUwdYq |
| 2026-12-04 | Accept all tightened policies (B1–B12); owner sending brief for legal review | Done — 12 suggestions accepted, brief wording updated to B1–B12. Waiting on lawyer's wording for T1–T19 + B1–B12 review; then update /terms and set `termsStatus: "approved"` | Claude Doc 7aykWBvLTcLybQoEmUwdYq |
| 2026-12-04 | Build the package early-end re-charge into the console (B4: days used at standard daily rate, 2-day notice, capped at paid; itemised statement) | Done — migration 013 applied, deployed (`4ae9493`) | ADR-025, `db/migrations/013_plan_settlements.sql`, `src/server/settlements.ts`, `src/routes/settlement.$id.tsx` |
| 2026-12-04 | Build payments ledger (received/refunds/reversals, balance, overdue refunds, receipts; refunds admin-only) + settlement corrections (void & re-issue, admin-only) | Done — migration 014 applied (append-only guard confirmed), deployed (`cb51be9`), live check OK | ADR-026, `db/migrations/014…`, `src/server/payments.ts`, `src/routes/receipt.$id.tsx` |
| 2026-12-04 | Build monthly invoices and due dates into the console | Done — migration 015 applied (guard + payment link confirmed), deployed | ADR-027, `db/migrations/015_invoices.sql`, `src/server/invoices.ts`, `src/routes/invoice.$id.tsx` |
| 2026-12-04 | Keep owner action items in a to-do list (incl. fill UPI ID + bank details before the first family pays) | Done — `docs/owner-todo.md` | `docs/owner-todo.md` |
| 2026-12-04 | Automatic WhatsApp payment reminders | Done — migration 016 applied; deployed (`3407992`); Vercel cron registered (0 4 * * *); endpoint 401 without secret, 200 with; 3 templates **approved** | ADR-028, `db/migrations/016…`, `src/server/payment-reminders.ts`, `src/routes/api/cron/payment-reminders.ts`, `nitro.config.ts` |
| 2026-12-04 | Automatic WhatsApp message for new invoices | Done — migration 017 applied, deployed (`a9e930d`); cron OK | ADR-028 addendum, `db/migrations/017…` |
| 2026-12-04 | Automatic WhatsApp reminders for refunds due (staff until paid; family told when scheduled and when paid) | Done — migration 018 applied, deployed (`23f1546`); cron 401 without secret, 200 with (refunds included); `rama_refund_staff` + `_paid` approved, `_scheduled` pending | ADR-029, `db/migrations/018_refund_notices.sql`, `src/server/refund-reminders.ts` |
| 2026-12-05 | Is the platform ready for production? (review) | Done — software ready; launch blockers are owner/legal items (see activeContext); stale checklist + known issues corrected | `docs/compliance-checklist.md` |
| 2026-12-05 | Shareable page for CA + lawyer; DPDP breach plan, retention schedule, provider DPAs | Done — Claude Doc https://claude.ai/artifact/GQDZantTJVPfehiL4k3hxg (C1–C7, L1–L7, breach plan, retention, DPAs); owner to share, upgrade Vercel to Pro, accept Sentry DPA | `docs/owner-todo.md`, `docs/compliance-checklist.md` |
| 2026-12-10 | Check WhatsApp templates (is `rama_refund_scheduled` approved?) | Done — all 11 templates approved by WhatsApp | `scripts/twilio-wa-templates.ts` (read-only check) |
| 2026-12-10 | Summarise the project + SOP as inputs for operating projections and budget | Done — summary given in chat (no code change); drivers taken from the SOP doc, B1–B12 and platform services | — |
| 2026-12-10 | Put the projection/budget summary in a downloadable document | Done — Claude Doc https://claude.ai/artifact/Ai66xWZFXciK8wEpWzVJLM (download via its Export menu: Word/PDF) | — |
| 2026-12-10 | Spreadsheet template with the projection/budget drivers | Done — Claude Sheet https://claude.ai/artifact/LeQHsJh2kpSgApTrXAcpFo (Inputs, Unit economics, 24-month Projection; inputs blank = [TO SET]; downloads as .xlsx) | — |
| 2026-12-10 | Test logins for staff/admin/family/patient + portal links and flows | Done — answered in chat; no global login exists (by design); one admin login in DB, 0 patients; ADMIN_PORTAL_DEFAULT_PASSWORD / ADMIN_ALLOWED_EMAILS in .env.local were unused (removed same day) | — |
| 2026-12-10 | Create a test staff login and a test patient | Done — staff login srilathapratap12+staff@gmail.com (role staff, password only, no SMS; password given to owner in chat, not stored here); patient "TEST — Demo Patient" (Post-hospitalisation, step 1, no tier), audit-logged under the owner. Close/remove after testing | live database |
| 2026-12-10 | Delete unused ADMIN_PORTAL_DEFAULT_PASSWORD / ADMIN_ALLOWED_EMAILS from .env.local | Done — removed locally (no code used them); Vercel not checked (CLI project not linked) | `.env.local` (git-ignored) |
| 2026-12-10 | Android + iPhone apps reusing the website, quick navigation to each portal | Phase 1 Done (installable app + `/app` portal home, deployed via `main`); phase 2 (Play Store / App Store via Capacitor + push) waits on owner's developer accounts | ADR-030, `public/manifest.webmanifest`, `public/sw.js`, `public/icons/`, `src/routes/app.tsx`, `src/routes/__root.tsx` |
| 2026-12-12 | Start building the store apps | In progress — apps + push built and tested in code, migration 019 applied; release waits on Firebase / Apple / Play accounts and a device test | ADR-031, `mobile/`, `db/migrations/019_push_devices.sql`, `src/server/push.ts`, `src/lib/push-messages.ts`, `src/lib/api/push.ts`, `src/lib/native-app.ts`, `src/routes/family.tsx`, `src/components/rc/AppShell.tsx`, `src/routes/privacy.tsx` |
| 2026-12-12 | Set up Firebase for Android notifications | Paused on owner — steps saved in `docs/owner-todo.md` ("Mobile apps — your steps", B1–B6); owner creates the project and drops google-services.json + service-account key into the repo folder (key file names git-ignored); Claude then fills FCM_* in .env.local + Vercel and rebuilds the APK | `.gitignore`, `docs/owner-todo.md` |
| 2026-12-12 | Save all owner steps (mobile apps, Firebase, test-data clean-up) in the memory bank to do later | Done | `docs/owner-todo.md`, `memory-bank/activeContext.md` |
| 2026-12-12 | Where's my console password? + forgot password for staff and patient logins | Done — admin password can't be read back (hashed); staff "Forgot password?" built (owner uses it on her own login as the first test); families/patients have no password (phone + SMS), sign-in copy says so | ADR-032, `db/migrations/020_staff_password_resets.sql`, `src/server/password-reset.ts`, `src/lib/api/staff.ts`, `src/components/rc/AppShell.tsx`, `src/routes/reset-password.tsx`, `src/lib/audit.ts`, `src/routes/family.tsx` |
