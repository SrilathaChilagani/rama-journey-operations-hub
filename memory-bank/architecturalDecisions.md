# Architectural Decisions

> ADR-style log. Append new decisions; supersede rather than rewrite.

## Format
```
## ADR-XXX: <Title>
- Date: YYYY-MM-DD
- Status: Proposed | Accepted | Superseded by ADR-YYY
- Context:
- Decision:
- Alternatives considered:
- Consequences:
```

---

## ADR-001: One app for patient website and staff console
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Families need a public site; staff need an SOP console; both share patient data.
- **Decision:** Single TanStack Start app. Public site at `/`, console moved to `/console` (`ce3a7de`).
- **Alternatives considered:** Two separate apps.
- **Consequences:** Enquiries flow straight into the console. Console must eventually get auth,
  since it shares the public origin.

## ADR-002: SOP rules as tested code in `care-rules.ts`
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The owner's SOP defines tiers, gates, deadlines and escalation.
- **Decision:** Encode every rule in `src/lib/care-rules.ts` with tests beside it; UI calls them.
- **Consequences:** One source of truth; any rule change = code + test change.

## ADR-003: Browser-local persistence (temporary)
- **Date:** 2026-11-23
- **Status:** Accepted (temporary — to be superseded)
- **Context:** Lovable Cloud could not be enabled (workspace had no credits).
- **Decision:** `src/lib/store.ts` persists to localStorage under `rama-cares-v1` with a demo seed.
- **Alternatives considered:** Lovable Cloud (Supabase) tables — blocked at the time.
- **Consequences:** No multi-user sync, no auth. Migrating to Cloud tables + console auth is the
  top open item and blocks most other work.

## ADR-004: Find-care search/map/booking rolled back
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** A search-by-area/PIN + map + booking flow was built (`d5c78fb`, `83b31d1`).
- **Decision:** Rolled back at owner's request (`3a7957f`).
- **Consequences:** Any future version must keep the assessment gate — search OK, confirming a
  caregiver is not, until step 2 (home assessment) is done.

## ADR-005: Deterministic weekly homepage photo rotation
- **Date:** 2026-11-25
- **Status:** Accepted
- **Context:** Owner wanted a fresh hero photo weekly without a backend or scheduled job.
- **Decision:** 10-photo collection in `src/lib/home-photos.ts`; index computed from the clock
  (Monday 00:00 IST, anchored 23 Nov 2026); selection hydrated in an effect.
- **Consequences:** No storage needed; tests assert 10 distinct entries and the schedule.

## ADR-006: Enquiries by Web3Forms email + WhatsApp; cosmetic console passcode
- **Date:** 2026-11-26
- **Status:** Accepted (stopgap until Lovable Cloud — ADR-003)
- **Context:** Before go-live, enquiries only saved in the family's own browser, and the
  console was linked publicly with no login. No backend available.
- **Decision:** Public form POSTs to Web3Forms (owner's inbox; public access key in
  `src/lib/site-config.ts`) and offers a prefilled `wa.me` button. Public form no longer writes
  the local store. Console: footer link removed, `noindex`, passcode screen comparing SHA-256
  against a hash in config; unlock remembered in localStorage (`rama-console-unlock`).
- **Alternatives considered:** WhatsApp-only (family must tap Send — enquiries can be lost);
  Lovable Cloud DB + auth (blocked on credits).
- **Consequences:** Enquiry details (incl. health condition) pass through Web3Forms, a third
  party. Passcode is not security — anyone can read the hash/bypass in devtools. Replace both
  with Cloud tables + real staff auth when available.

## ADR-007: Leave Lovable — host on Vercel, own backend services
- **Date:** 2026-11-26
- **Status:** Accepted (supersedes the "Lovable Cloud" plan in ADR-003 and ADR-006)
- **Context:** Owner wants no long-term association with Lovable (no Lovable hosting, no
  Lovable Cloud). May keep editing in Lovable for a while. Owner already runs telemed-in on
  Vercel + Neon Postgres + Sentry + Twilio + WhatsApp Cloud API + Resend.
- **Decision:**
  - Phase 1 (now): deploy from GitHub to **Vercel**; keep code Lovable-compatible so the
    editor still works. Outside the Lovable sandbox `@lovable.dev/vite-tanstack-config`
    honours `NITRO_PRESET`/Vercel detection, so no build rewrite is needed yet.
  - Backend: **new, separate Neon Postgres database** for Rama Cares (not telemed-in's DB).
  - Messaging: owner chose to **reuse telemed-in's Twilio + WhatsApp + Resend accounts as-is**
    (messages carry the Telemed sender/brand until swapped).
  - Phase 2 (when owner stops using Lovable): replace the Lovable build package with plain
    TanStack Start + nitro, move homepage photos from Lovable-hosted asset pointers into the
    repo, replace `lovable-error-reporting.ts` with Sentry, remove `.lovable/`, Lovable meta
    tags and Lovable rules in `AGENTS.md`.
  - Secrets live only in Vercel env vars and a git-ignored `.env.local` — never in the repo.
- **Alternatives considered:** Lovable hosting/Cloud (rejected by owner); shared telemed-in DB
  (rejected — keeps two businesses' patient data apart); immediate Lovable cut (would break
  the Lovable editor while owner still uses it).
- **Consequences:** Phase 1 still leaves Lovable photo URLs and build package in place.
  Families may see Telemed branding on WhatsApp/SMS until Rama Cares numbers exist.

## ADR-008: Enquiries in Postgres + real staff logins (no third parties)
- **Date:** 2026-11-27
- **Status:** Accepted (supersedes ADR-006; refines ADR-007 messaging choice)
- **Context:** Owner asked to keep telemed-in and Rama Cares fully separate and to build the
  enquiry + console-gate work on the new Rama Cares Neon DB instead of Web3Forms/passcode.
- **Decision:** Public form → `submitEnquiry` server fn → `enquiries` table (zod validation on
  both sides, honeypot). Console → email + scrypt password logins in `staff_users`, httpOnly
  session cookie with SHA-256 in `staff_sessions`, lockout after 5 fails. No Twilio/Resend/
  WhatsApp API from telemed-in — nothing shared between the two businesses.
- **Alternatives considered:** Twilio OTP via telemed-in's account (rejected — separation);
  Web3Forms email (rejected — third party sees patient details).
- **Consequences:** No automatic alert when an enquiry arrives; staff check `/enquiries`.
  Add notifications later with Rama Cares' own email/WhatsApp accounts. Patients/caregivers/
  shifts/incidents still browser-local until migrated.

## ADR-009: Staff two-step sign-in — password + SMS code via Twilio Verify
- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** Owner asked for SMS codes on staff login with autofill, keeping Rama Cares
  separate from telemed-in.
- **Decision:** Twilio Verify on a **Rama Cares Twilio subaccount** (own SID/token/service).
  REST calls from `src/server/twilio.ts` (no SDK). Required for staff whose `staff_users.phone`
  is set; fails closed if Twilio isn't configured; staff without a phone stay password-only
  during rollout. Pending challenge and "trust this device 30 days" are random tokens in
  httpOnly cookies, stored as SHA-256 (`staff_login_challenges`, `staff_trusted_devices`).
  Autofill via `autocomplete="one-time-code"` + Web OTP API.
- **Alternatives considered:** OTP-only login (weaker: phone alone = access); WhatsApp channel
  (later, as fallback); storing our own codes + sending SMS (needs India DLT registration —
  Verify handles it).
- **Consequences:** Each SMS costs Twilio Verify per-verification fees. Android Chrome full
  auto-fill needs the SMS to end with `@<domain> #<code>`, which requires a custom Verify
  template once the domain is live; keyboard suggestion works without it.

## ADR-010: Console data in Postgres; SOP rules enforced server-side
- **Date:** 2026-11-27
- **Status:** Accepted (supersedes ADR-003)
- **Context:** Patients, caregivers, logs, incidents and complaints lived in each browser, so
  staff couldn't share data and a family portal was impossible.
- **Decision:** Migration 003 adds those tables (with `created_by`-style audit columns).
  `src/lib/api/console.ts` exposes one server fn per action; each requires a staff session and
  re-runs SOP checks via shared functions in `care-rules.ts` (`advanceBlockReason`,
  `assignmentBlockReason`). DB check constraint enforces the assignment gate. Tier changes drop
  newly-unqualified caregivers. Client `store.ts` is a cache loaded after sign-in; `run()` shows
  server refusals. Demo seed removed — console starts empty.
- **Alternatives considered:** React Query per page (more moving parts for small data); trust
  UI-only checks (bypassable).
- **Consequences:** One fetch loads all console data (fine at current scale; paginate later).
  Old localStorage demo data is ignored.

## ADR-011: Family portal — phone + SMS code, staff-granted access per patient
- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** The SOP promises families daily reports and visibility "wherever in the world".
  Guardians are often abroad; passwords would be a support burden.
- **Decision:** `/family` with passwordless phone + Twilio Verify SMS code. Staff add
  `family_contacts` per patient (E.164). Identical response for unregistered numbers (no SMS,
  can't pass), 5 requests/number/hour, 30-day session, DPDP consent on first sign-in. Access is
  re-derived from `family_contacts` on every request. Families see journey, care team, nurse
  schedule, logs, incident kind/status (not staff descriptions); concerns feed `complaints`.
- **Alternatives considered:** magic links by email (many guardians WhatsApp-first); passwords;
  showing full incident notes (internal language, may alarm without context).
- **Consequences:** International SMS cost per sign-in (30-day session limits it). Twilio trial
  can only text verified numbers. Staff must keep family contacts current.

## ADR-012: Notifications — WhatsApp (Twilio) + email (Resend), logged outbox
- **Date:** 2026-11-27
- **Status:** Accepted — WhatsApp channel superseded by ADR-014
- **Context:** Owner wants alerts for new enquiries and family concerns, and family messages for
  Red/Amber incidents and daily reports. Plain SMS to Indian numbers needs DLT registration
  (weeks); families abroad are WhatsApp-first.
- **Decision:** WhatsApp via Twilio Messages API on the Rama Cares subaccount (sandbox for
  testing; approved templates via `TWILIO_WA_TEMPLATE_<KIND>` for production) + email via a Rama
  Cares Resend account for staff. Send inline after the DB write, 8 s timeout, never throw; log
  every attempt to `notifications`. Family messages require portal consent and per-contact
  preferences; families can switch them off in the portal; incident messages carry kind only.
- **Alternatives considered:** SMS (DLT delay); email-only (no family reach); background queue +
  cron retries (more moving parts; can add later — failed rows are already recorded).
- **Consequences:** No automatic retry yet. Sandbox limits until a WhatsApp sender is approved.
  Families who never sign in to the portal receive no messages (privacy by default).

## ADR-013: Error alerts via Sentry without the SDK; `Refusal` for expected errors
- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Nobody was told when the live site broke. Owner already uses Sentry. Server
  functions throw for both real faults and deliberate refusals (not signed in, SOP rules), so a
  naive hook would email the owner about every refused action.
- **Decision:** A ~100-line reporter (`src/lib/sentry.ts`) posts Sentry envelopes with `fetch`
  from both browser (window error/unhandledrejection, root error boundary) and server (request
  middleware, a global server-function middleware in `src/start.ts`, `server.ts`, notification
  failures). One DSN, `VITE_SENTRY_DSN`, in a separate "Rama Cares" Sentry project. Expected
  refusals throw `Refusal` (`src/lib/errors.ts`) and are skipped. Phones/emails are masked; no
  request bodies, cookies or form data are sent. Max 10 events/min, same fault once per minute.
- **Alternatives considered:** `@sentry/tanstackstart-react` / `@sentry/node` (heavier, needs
  build-plugin changes inside the Lovable vite config, OpenTelemetry bundling risk on Vercel).
- **Consequences:** No breadcrumbs, performance tracing or source-map upload — stack frames point
  at built files. Revisit with the official SDK after the Phase 2 Lovable removal.

## ADR-014: WhatsApp via Meta Cloud API directly; Twilio only for SMS codes
- **Date:** 2026-11-28
- **Status:** Deferred by ADR-015 (code kept; becomes active when Meta keys are set)
- **Context:** Twilio adds its own per-message fee (≈ $0.005, sent or received) on top of Meta's
  charge — several times Meta's India utility rate (≈ ₹0.115). Owner chose to avoid the markup.
- **Decision:** `sendWhatsApp` calls Meta's Graph API (`/{phone-number-id}/messages`) with a
  permanent system-user token. Every WhatsApp is an approved UTILITY template defined in
  `src/lib/wa-templates.ts` (single source); `notify-messages.ts` fills structured params (no line
  breaks — Meta rule), `scripts/wa-templates.ts` (`bun run wa:templates`) submits/checks them.
  Email keeps the full text body. Twilio stays for Verify (SMS sign-in codes) only.
- **Alternatives considered:** Twilio WhatsApp (markup, already coded); Indian BSPs such as
  AiSensy/Interakt/WATI (monthly subscription + markup).
- **Consequences:** Owner must set up a Rama Cares Meta Business portfolio, WhatsApp Business
  Account, phone number and token. Changing approved wording needs a new template name. No
  inbound webhook yet (replies from families aren't read by the app).

## ADR-015: WhatsApp through Twilio for now; Meta direct kept as an automatic switch
- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Going direct to Meta needs the owner to create a personal Facebook account, a
  business portfolio, app, system-user token and payment setup. Owner prefers Twilio for now.
- **Decision:** `sendWhatsApp` picks Meta if `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`
  are set, otherwise Twilio. Twilio sends the approved Content template
  (`TWILIO_WA_CONTENT_<TEMPLATE>`) with numbered variables from the same `wa-templates.ts`, or free
  text when no Content SID is set (sandbox). `scripts/twilio-wa-templates.ts` creates/submits the
  templates. The four templates were created and submitted on 2026-11-28.
- **Alternatives considered:** Meta direct now (owner setup burden); revert to the old
  single-variable Twilio template (Meta rejects line breaks in variables).
- **Consequences:** Twilio's per-message fee applies until a switch to Meta. A real Rama Cares
  WhatsApp sender in Twilio still goes through Meta's sign-up (Facebook login + business
  portfolio) and needs the Twilio upgrade; the sandbox needs no Facebook account.

## ADR-016: Server-generated append-only staff audit history
- **Date:** 2026-11-29
- **Status:** Accepted (migration pending in the production database)
- **Context:** Owner requested staff sign-ins, failed login attempts and important console
  changes with filters for admins. Existing database and cookie staff auth remain authoritative.
- **Decision:** Migration 007 adds audit_events. Server mutations and completed sign-ins use
  auditedQuery (one data-modifying CTE for the save and audit insert); authentication failures
  use recordAudit. Audit writes fail closed; failed inserts roll back their paired mutation.
  An explicit STAFF_AUDIT_ENABLED rollout flag stays off until migration 007 is applied;
  sign-ins and console actions retain existing behavior before activation. Admin-only reads
  re-check the current session and role; /audit has server-side filters and
  50-row timestamp/ID keyset pages. Dates use Asia/Kolkata. A trigger rejects update/delete/truncate.
  Metadata is a strict allowlist of field names and fixed reason/method codes; no credentials,
  health notes or patient contact values. Unknown attempted emails are SHA-256 fingerprints.
- **Alternatives considered:** browser-generated logs (forgeable), best-effort writes (gaps),
  separate external archive (outside request), full before/after patient snapshots (privacy risk).
- **Consequences:** Apply migration 007, then set STAFF_AUDIT_ENABLED=true and redeploy. History starts at activation,
  not retroactively. A privileged database owner could disable the append-only trigger. No
  retention policy invented. PGlite is a dev-only dependency for isolated SQL regression tests;
  production runtime continues using the existing database helper.

## ADR-017: Read-only staff SOP assistant through AI Gateway
- **Date:** 2026-11-29
- **Status:** Accepted (production AI configuration and signed-in verification pending)
- **Context:** Owner requested AI Gateway recommendations for a patient's non-identifying
  service request. Existing Neon database, cookie staff auth and Vercel hosting remain unchanged.
- **Decision:** `/sop-assistant` mounts behind StaffGate without fetching patient data. Strict
  closed selections (service, care needs, journey step, existing nurse-set tier, concern) exclude
  free text and identifiers; extra fields are rejected. `recommendSop` checks requireStaff before
  inference and sets no-store. The SDK calls default openai/gpt-6-astra on Responses using generated
  contracts, strict JSON output and SOP facts derived from care-rules. The required next-action code
  is constrained and validated server-side; canonical action/owner text is not model-written.
  Red/Amber guidance appears immediately; AI cannot update records, assign care or set tiers.
- **Alternatives considered:** free-text request with regex redaction (cannot reliably exclude
  names/addresses), patient-record lookup (unnecessary disclosure), new auth/backend (already exists).
- **Consequences:** Selections/results are transient page state and are not stored in DB, audit
  history or localStorage. Gateway/provider process anonymous inputs. App logs omit content.
  AI text remains advisory, not clinically verified. SDK default safe retries only; no model switch
  or application replay loop. Vercel requires server-only LOVABLE_API_KEY plus existing DATABASE_URL.
  Real inference succeeded; signed-in UI checked with isolated fixtures only because DB is absent.
  This requested AI integration is a deliberate exception to the long-term Gateway removal goal
  in ADR-007; it does not restore Lovable hosting, Cloud, assets or auth.

## ADR-018: SOP assistant calls Claude directly (supersedes the provider part of ADR-017)
- **Date:** 2026-12-03 (Lovable)
- **Decision:** Owner chose Claude directly. `src/server/sop-assistant.ts` calls the Anthropic Messages API with forced tool use for structured output; key is server-only `ANTHROPIC_API_KEY` in Vercel (prod + preview), model default `claude-sonnet-4-5`, override with `ANTHROPIC_MODEL`. All ADR-017 privacy and canonical next-action safeguards unchanged.
- **Consequence:** No Lovable API key needed on Vercel. Missing key fails closed with a staff-facing message.

## ADR-019: Patient intake before family portal access
- **Date:** 2026-12-03 (Lovable)
- **Decision:** Migration 008 adds `patients.intake` (jsonb) + `intake_completed_at`. Staff fill an intake on each patient card (address, PIN, conditions, allergies, mobility, emergency contact required; DOB, gender, language, medicines, doctor optional). `addFamilyContact` refuses until required fields are filled. Reads use `to_jsonb(p)` so the console works before 008 is applied; the gate is skipped and saving intake shows "needs migration 008" until then. Audit records `patient.intake_saved` with field name `intake` only.
- **Activation:** run `bun run db:migrate` against the Rama Cares database.

## ADR-020: SOP assistant on the Anthropic SDK, Claude Opus 5.5, structured outputs
- **Date:** 2026-12-03 (Claude Code)
- **Status:** Accepted (refines ADR-018)
- **Context:** ADR-018 used raw `fetch`, model `claude-sonnet-4-5`, and forced `tool_choice` for JSON.
  Current models (Opus 5.5, Sonnet 5.5) reject forced tool use with a 400.
- **Decision:** `@anthropic-ai/sdk` (`client.beta.messages.create`), default model `claude-opus-5-5`
  (override `ANTHROPIC_MODEL`), `output_config.format` JSON schema instead of forced tools, effort
  `medium`, `max_tokens` 16000, server-side refusal fallback (`fallbacks: "default"`,
  `server-side-fallback-2026-07-01`), `maxRetries: 0` (no silent replay), typed SDK errors. Server
  still validates with `finalizeRecommendation`; privacy safeguards unchanged. Test file runs in the
  Node environment (`// @vitest-environment node`); `src/test/setup.ts` guards browser stubs.
- **Consequences:** Opus 5.5 costs $4/$20 per MTok — set `ANTHROPIC_MODEL=claude-sonnet-5-5` to halve it.

## ADR-021: WhatsApp inbox — receive, alert, reply from the console
- **Date:** 2026-12-03 (Claude Code)
- **Status:** Accepted
- **Context:** Messages sent to the Twilio WhatsApp sender (+91 91826 83228) went nowhere (no webhook);
  families replying to daily reports would never be seen.
- **Decision:** Server route `POST /api/whatsapp/inbound` (TanStack server route) verifies
  `X-Twilio-Signature` (HMAC-SHA1, `src/server/twilio-signature.ts`) against `APP_BASE_URL` + path
  and the request URL; stores rows in `whatsapp_messages` (migration 009, Twilio MessageSid unique →
  retries harmless); patient/contact looked up from `family_contacts` at read time. Staff alert:
  email only (`notifyStaff(..., ["email"])`, kind `whatsapp_in`), at most one per conversation per
  30 min. STOP/START (whole message) toggles the contact's notify prefs with a confirmation reply.
  Console `/whatsapp`: conversations, thread, free-text reply only within 24 h of the last incoming
  message (WhatsApp rule), "Mark handled"; replies and handled are audited
  (`whatsapp.reply_sent`, `whatsapp.handled`). Attachments are counted, not shown.
- **Alternatives considered:** WhatsApp Business app on the same number (not possible while on the
  API; coexistence only for numbers that start on the app); staff WhatsApp alert (needs another
  approved template — can add later).
- **Consequences:** Twilio bills inbound + outbound messages (~$0.005 each). No media viewing yet.

## ADR-022: Lifecycle — reassignment history, caregiver leaving, leads, handovers & tasks
- **Date:** 2026-12-03 (Claude Code)
- **Status:** Accepted
- **Context:** Audit gaps: no caregiver offboarding or reassignment trail, no lead pipeline, patient
  details uneditable, Equipment & supplies not bookable, no documented staff handovers/tasks.
- **Decision:** Migration 010. `caregiver_assignments` = history of every caregiver/backup stint;
  `patients.caregiver_id/backup_id` stay the current pointers and `syncAssignments()`
  (`src/server/assignments.ts`) reconciles history + roster status after every change (assign,
  reassign, tier change, closure, caregiver leaving). Roster status is automatic: Deployed while
  main caregiver for an active patient, otherwise back to Bench; Training/Left untouched; backups
  stay on the bench. Replacing someone needs a reason (`REASSIGN_REASONS`). Caregiver "Left"
  (+`left_at`) unassigns them everywhere and blocks reassignment. Rules (`availableCaregivers`,
  `rosterStatus`, `needsCaregiver`) live in `care-rules.ts`. Leads: statuses new / contacted /
  follow_up / converted / lost (+`follow_up_on`, `lost_reason`, `enquiry_notes`); rules in
  `src/lib/leads.ts`; converting = creating the patient record. `updatePatient` audits field names
  only. `care_notes` (handover / note / task, free text + `checklist` of standard-task ids from
  `src/lib/care-notes.ts`, tasks with due date and done by/at), page `/notes`. Equipment & supplies
  added to `SERVICE_LINES` and the patients constraint.
- **Consequences:** Never rename/reuse a standard-task id (stored). Enquiries page no longer needs
  console data (`loadConsoleData={false}`).

## ADR-023: Care plan & written quote (journey step 3)
- **Date:** 2026-12-03 (Claude Code)
- **Status:** Accepted
- **Context:** Step 3 "Care plan & quote" had no record; nothing showed what the family agreed to.
- **Decision:** Migration 011 `care_plans`: versioned rows (draft → sent → accepted | declined;
  older accepted → superseded; one open draft/sent per patient). Fields: goals, routine, shift
  pattern, services (ids in `src/lib/care-plan.ts`), red flags, start date, package, line items
  (label/qty/unit/unit price in **paise**), discount, GST 0/5/12/18 (CA to confirm), validity, notes
  for family; acceptance who/when/how. Server recalculates totals (`quoteTotals`). New SOP rule in
  `care-rules.ts`: step 3 → 4 requires an accepted plan (`carePlanAccepted`). Staff UI on the
  patient card; printable quote `/plan/$id` (print CSS hides the console chrome); family portal
  card with "I agree" (`familyAcceptPlan`, audited with null actor, staff emailed — notification
  kind `plan_accepted`). No prices built in (owner's price list still [TO SET]).
- **Consequences:** Stored service/shift ids are filtered on read, so removing one never breaks the
  console — but don't reuse ids. No WhatsApp message to family when a plan is sent (would need a new
  approved template); staff share the printable PDF.

## ADR-024: Price list and negotiated prices on quotes
- **Date:** 2026-12-03 (Claude Code)
- **Status:** Accepted (extends ADR-023)
- **Context:** Owner will publish standard prices, but the customer-care person may settle a
  different price with the family; all of it must be captured.
- **Decision:** Migration 012: `price_list` (name, unit, price in paise, service line, show on
  website, active, sort, note) + `price_list_history` (old → new, who, when) — admins edit
  (`/prices`), any staff read; `listPublicPrices` (no auth, public fields only) feeds the service
  pages. Quote lines carry `priceItemId` + `listPricePaise` (the standard price at the time) beside
  the agreed `unitPricePaise`; `care_plans.price_note` (internal) records who agreed and why.
  `priceChanges()` computes list vs agreed totals; `planMissing()` requires the note whenever a
  line differs from the list or there's a discount, so a negotiated quote can't be sent/accepted
  without it. Each negotiation round can be a new plan version. The family sees the agreed price
  (with the list price struck through when lower) — never the internal note (stripped in
  `familyView`). Service pages restyled to the homepage's `patient-home` tokens.
- **Consequences:** Changing a list price never changes existing quotes. No approval workflow for
  large discounts yet (could add an admin-approval threshold later).

## ADR-025: Package early-end settlement (policy B4) in the console
- **Date:** 2026-12-04 (Claude Code)
- **Status:** Accepted
- **Context:** Owner accepted B4: a 7/15/30-day package ended early loses its discount.
- **Decision:** Migration 013 `plan_settlements` (one per accepted package plan). Rule
  `earlyEndSettlement()` in `src/lib/care-plan.ts`: days used × standard daily rate + 2 days' notice
  (never past the package end; waivable only with a written reason) = care charge, **capped at the
  amount paid** (family never owes more for care); other deductions (unpaid dues, damage) need a note
  and can create a balance due. Defaults: days used from plan start date, paid = accepted total,
  standard daily rate = Σ(list price × qty) ÷ package days — all editable, all recalculated and
  validated server-side (`src/server/settlements.ts`). UI: "End package early…" on accepted package
  plans; printable itemised statement `/settlement/$id` (B6 "itemised in writing"). Audited
  (`care_plan.settled`; waiver flagged).
- **Consequences:** Settlements are final (no edit) — a mistake needs a correcting note/refund outside
  the tool. Paused (hospital) days are subtracted by staff in "days used". Refund payment itself isn't
  tracked (no payments ledger yet).

## ADR-026: Payments ledger and settlement corrections
- **Date:** 2026-12-04 (Claude Code)
- **Status:** Accepted (extends ADR-025)
- **Context:** Refund payments weren't tracked and a recorded settlement couldn't be corrected.
- **Decision:** Migration 014. `payments` = append-only ledger (DB trigger blocks update/delete):
  kinds received / refund / reversal; UTR/transaction reference required; a reversal points at the
  entry it cancels (once, reason required). Any staff record money received; **refunds and reversals
  admin-only**; a refund can't exceed net received; no future dates. Rules in `src/lib/payments.ts`
  (`effective`, `ledgerTotals`, `settlementStatus`, `addWorkingDays` Mon–Fri): refund owed = active
  settlement refund − refunds paid for the plan; overdue after 7 working days (B6) → red badge on the
  patient + "Refunds due" card on the Overview. Settlements: void (admin, reason) → `voided_at/by,
  void_reason`; one active per plan (partial unique index); re-issue links `replaces_id`; statements
  show VOID / refund already paid / still owed. Printable receipt `/receipt/$id`. Early-end form
  pre-fills "amount paid" from the ledger. GST invoices stay in accounting software (invoice number
  stored per payment).
- **Consequences:** Working days ignore public holidays. No invoices/dues schedule for regular
  monthly billing yet (B2 dues are tracked manually).

## ADR-027: Invoices and due dates (policies B1/B2)
- **Date:** 2026-12-04 (Claude Code)
- **Status:** Accepted (extends ADR-026)
- **Context:** Late payments (B2) were tracked by hand; no invoices or due dates in the console.
- **Decision:** Migration 015. `invoices` numbered `RC/<FY>/<seq>` per April–March financial year from
  `invoice_counters`, assigned in the same INSERT (gapless, never reused). Row trigger: no deletes; the
  only update allowed is issued → cancelled (admin, reason; refused while payments are applied).
  Lines default from the accepted plan (per-shift plans: qty = shift logs in the period); period default
  continues after the last non-extra invoice; due = issue + 3 days; non-extra invoices can't overlap a
  billed period. `payments.invoice_id` links money received to an invoice. Rules `src/lib/invoices.ts`:
  `invoiceStatus` (paid / balance / stage due → reminder (day 1) → call (day 3) → pause_notice (day 7)),
  `lateInLastSixMonths` (≥2 → move to 14 days in advance). UI: patient Invoices section, printable
  `/invoice/$id` ("Tax invoice" + CGST/SGST only when `SITE_CONFIG.gstin` is set), Overview "Invoices
  overdue", family portal "Bills". Settings `gstin`, `sacCode`, `invoiceAddress`, `upiId`, `bankDetails`
  are [TO SET] with the CA. Audit: `invoice.issued` (recordAudit — the numbering CTE can't nest inside
  auditedQuery), `invoice.cancelled`.
- **Consequences:** Whether these serve as GST tax invoices is for the CA (format, numbering, SAC).
  No automatic monthly generation or reminders sent to families yet (staff create and follow up).

## ADR-028: Automatic WhatsApp payment reminders (policy B2)
- **Date:** 2026-12-04 (Claude Code)
- **Status:** Accepted (extends ADR-027)
- **Decision:** Migration 016: `invoice_reminders` (kind due / overdue_1 / overdue_3 / pause_staff_alert
  / pause_notice / manual; automatic kinds unique per invoice), `family_contacts.notify_billing`
  (portal switch; STOP/START toggles it), `patients.billing_hold_until/_reason`, notification kind
  `payment_reminder`. Daily Vercel Cron 04:00 UTC (09:30 IST) → `GET /api/cron/payment-reminders`
  (Bearer `CRON_SECRET`, timing-safe) → `runPaymentReminders()`: rule `nextAutomaticReminder()` in
  `src/lib/invoices.ts` — due date, day 1, day 3 WhatsApp to consented contacts with billing on
  (`notifyBilling`, still sent after closure); day 3 and no-contact cases email staff to call; day 7
  emails staff that a pause notice is due — **the 48 h pause notice itself is only sent by a person**
  (`sendPauseNotice`, once, ≥7 days). Missed days catch up to the current step only. A failed send isn't
  recorded (retries next day); no consented contact is recorded (no daily retry) with a staff call.
  "Send reminder now" max once per 24 h. Holds skip a patient until a date (reason required). Cron is
  declared in root `nitro.config.ts` (`vercel.config.crons`), since Lovable's config wrapper doesn't
  expose it. Templates `rama_payment_due`, `rama_payment_overdue`, `rama_pause_notice` (UTILITY)
  submitted 2026-12-04; SIDs in `.env.local` + Vercel.
- **Consequences:** Until Meta approves the templates, family reminders fail and retry daily (visible
  in Notifications). Vercel Hobby crons run once a day at an approximate time within the hour.
- **2026-12-04 addendum — new-invoice WhatsApp:** migration 017 adds reminder kind `issued`. Sent right
  after an invoice is issued (`notifyInvoiceIssued`, invoice form tick-box on by default) with template
  `rama_invoice_new` (amount, period, due date, portal link); recorded once. If nothing was delivered,
  `nextAutomaticReminder` returns `issued` on later days before the due date so the 09:30 run retries;
  on the due date the due reminder covers it. Never triggers a staff "call". Holds suppress it.

## ADR-029: Automatic refund reminders and family refund notices (policy B9)
- **Date:** 2026-12-04 (Claude Code)
- **Status:** Accepted (extends ADR-026/028)
- **Decision:** Migration 018: `refund_notices` (settlement, kind scheduled / paid / staff_soon /
  staff_due / staff_overdue, day, recipients; once-only and once-per-day unique indexes; `paid` must
  link the refund payment) and notification kind `refund`. Rule `refundStaffReminder()` in
  `src/lib/payments.ts`: Mon–Fri only; ≤2 working days before `refundDueBy` → `staff_soon` once; on the
  date → `staff_due` once; after → `staff_overdue` daily; nothing once `settlementStatus().refundOwed` is
  0 or the settlement is voided. Staff get WhatsApp (`rama_refund_staff`) + email via `notifyStaff`.
  Family (consented contacts with billing on, `notifyBilling`) get `rama_refund_scheduled` right after
  `settleCarePlan` and `rama_refund_paid` (amount, date, reference) after a refund payment linked to a
  plan with an active settlement. Family notices recorded when sent or when there's no one to send to;
  failed sends aren't recorded. Runs from the existing daily cron after `runPaymentReminders`.
- **Consequences:** Until Meta approves the three templates, WhatsApp sends fail (staff email still
  goes). A refund recorded without a plan link doesn't send the paid notice.

## ADR-030: Mobile apps — installable web app first, store apps by wrapping the same site
- **Date:** 2026-12-10 (Claude Code)
- **Status:** Accepted (phase 1 built; phase 2 waits on owner's store accounts)
- **Context:** Owner wants Android and iPhone apps so patients, families, staff and admins reach their
  portals quickly, reusing the website's functionality. A separate native app (React Native) would
  duplicate every screen and rule; the SOP must stay in one place (`care-rules.ts`, server checks).
- **Decision:** Phase 1 — make ramacares.in an installable app (PWA): web manifest, icons, a service
  worker that caches only an offline page (no patient or account data on the phone), and `/app` as the
  app's home (one tap to `/family` or `/console`, remembers the last portal, install instructions).
  Phase 2 — publish Play Store and App Store apps with Capacitor loading the live site, adding native
  push notifications (and optionally biometric unlock) so Apple doesn't reject it as "just a website"
  (guideline 4.2). Same logins, same server, no second codebase of screens.
- **Consequences:** Phase 1 works today with no store accounts or fees; iPhone install is manual (Share →
  Add to Home Screen). Phase 2 needs owner-held developer accounts under TRICON CODE PRIVATE LIMITED
  (Apple Developer Program for organisations needs a D-U-N-S number; Google Play organisation account),
  store listings, privacy labels / Data safety form, health-app declarations and an account-deletion
  route. WhatsApp stays the main alert channel until push exists.

## ADR-031: Store apps — Capacitor shell + generic push (FCM / APNs) alongside WhatsApp
- **Date:** 2026-12-12 (Claude Code)
- **Status:** Accepted (built; release waits on owner's Firebase, Apple and Google Play accounts)
- **Context:** Phase 2 of ADR-030. Apple rejects plain website wrappers (4.2), so the app needs a native
  feature; push notifications are the useful one. Patient data must not land on lock screens or phones.
- **Decision:** `mobile/` is its own npm package (Capacitor 9, app ID `in.ramacares.app`) whose WebView
  loads `https://ramacares.in/app` (`server.url`, `allowNavigation` = ramacares.in, offline page in `www/`).
  Native plugins are reached from the site via `window.Capacitor.Plugins` (`src/lib/native-app.ts`), so the
  website takes no Capacitor dependency. Push: after staff sign-in or family consent, the site registers
  the device token (`registerPushDevice` → `push_devices`, migration 019, one owner per token: staff login
  XOR family phone). `notifyStaff` / `notifyFamily` / `notifyBilling` also call `pushToStaff` /
  `pushToFamily` (`src/server/push.ts`): Android via FCM HTTP v1 (service-account JWT, RS256 WebCrypto),
  iPhone via APNs token auth (ES256, HTTP/2 through a lazily imported `node:http2`). Wording is fixed and
  generic (`src/lib/push-messages.ts`) — no names, amounts or conditions. Family pushes go only to the
  consented, opted-in phones already chosen for WhatsApp. Pushes are logged in `notifications` (channel
  `push`); dead tokens deleted. No push keys → nothing sent, nothing queried. Android-only guard
  `RamaAppPlugin.pushReady()` (true only when google-services.json produced `google_app_id`), because
  `PushNotifications.register()` without Firebase crashes the app.
- **Consequences:** Web changes reach the apps instantly; store releases only for native changes. Owner
  must create Firebase + Apple + Play accounts and set FCM_* / APNS_* on Vercel. iOS builds need Xcode.
  WhatsApp remains the record channel (reminder rules count WhatsApp sends only).

## ADR-032: Staff "Forgot password?" by emailed single-use link; families stay passwordless
- **Date:** 2026-12-12 (Claude Code)
- **Status:** Accepted
- **Context:** Staff could only get a new password from an admin (/staff) or the `staff:create` script.
  Family/patient sign-in has no password (phone + SMS code), so it needs no reset.
- **Decision:** "Forgot password?" on the staff sign-in emails a link via Resend (ramacares.in verified):
  `staff_password_resets` (migration 020) stores only SHA-256 of a 32-byte token; 30-minute expiry; single
  use (claimed with `used_at` before the password changes); a new link expires older ones (expire, never
  delete, so they count); max 3 per login per hour; same answer for unknown emails (no account fishing);
  turned-off logins get nothing. Completing it unlocks the login, then `signOutEverywhere` (sessions,
  trusted devices, challenges), so staff with a phone still need the SMS code next time — email access
  alone can't open the account. Audit: `staff.password_reset_requested` (reasons unknown_email /
  rate_limited / email_unavailable) and `staff.password_reset_self`, category sign-in. `/reset-password`
  strips the token from the address bar, noindex, no-referrer. Server: `src/server/password-reset.ts`.
- **Consequences:** Staff with no email access still need an admin. Reset emails depend on Resend.

