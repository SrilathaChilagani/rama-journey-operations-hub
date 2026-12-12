# System Patterns

> Stack, conventions, data model. Stable — edit deliberately.
> Source: `README.md`, `package.json`, `AGENTS.md`, `src/`.

## Technology Stack
- **Framework:** TanStack Start v1 (React 19, Vite 8), file-based routing in `src/routes/`.
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`); theme tokens in `src/styles.css`.
- **Components:** shadcn/ui in `src/components/ui/`; app shell in `src/components/rc/AppShell.tsx`.
- **Hosting:** Vercel project `rama-journey-operations-hub` (GitHub `main` auto-deploys);
  env `DATABASE_URL`, `NITRO_PRESET=vercel`. Vercel CLI: unset the stale `VERCEL_TOKEN` first.
- **Data:** Neon Postgres (`@neondatabase/serverless`), own DB, separate from telemed-in.
  `src/server/` = server-only (db, auth, password); `src/lib/api/` = `createServerFn` wrappers;
  `db/migrations/NNN_*.sql` applied by `bun run db:migrate`. Tables: enquiries, staff_users,
  staff_*, patients, caregivers, shift_logs, incidents, complaints. `src/lib/store.ts` = client
  cache (`loadConsole` after sign-in, `useStore()!`, `run(serverFn)` shows refusals + reloads).
  Console server fns: `src/lib/api/console.ts` (requireStaff + care-rules re-check).
- **Staff auth:** email + scrypt password, httpOnly `rc_staff` session cookie (SHA-256 stored),
  lockout 5 fails/15 min. `requireStaff()` in every staff server fn. Page content that fetches
  data must be a child of `AppShell` so it mounts only after sign-in.
  `bun run staff:create <email> "<name>" [admin]`.
- **SMS step (ADR-009):** staff with `phone` set → Twilio Verify code after password
  (`src/server/twilio.ts`, REST, no SDK). Cookies `rc_challenge` (10 min) and `rc_trusted`
  (30 days). Fails closed if Twilio env missing. `bun run staff:phone <email> <+E164|none>`.
- **Tests:** Vitest + Testing Library (jsdom), setup `src/test/setup.ts`.
- **Fonts:** Fraunces (display), Inter (sans), Manrope (patient home) — in `src/routes/__root.tsx`.
- **Package manager:** bun (`bun.lock`) or npm.
- **Hosting/editor:** Lovable (project `11af10fd-04f2-4aa1-948b-ec650a369e19`).

## Commands
`npm run dev` · `npm run build` · `npm test` · `npm run lint` · `npm run format` ·
typecheck `npx tsc --noEmit`.

## Routes
| Route | File |
| --- | --- |
| `/` | `src/routes/index.tsx` |
| `/services/$slug` | `src/routes/services.$slug.tsx` |
| `/console` | `src/routes/console.tsx` |
| `/patients` | `src/routes/patients.tsx` |
| `/caregivers` | `src/routes/caregivers.tsx` |
| `/shifts` | `src/routes/shifts.tsx` |
| `/incidents` | `src/routes/incidents.tsx` |
| `/enquiries` | `src/routes/enquiries.tsx` |
| `/notifications` | `src/routes/notifications.tsx` |
| `/staff` (admins only) | `src/routes/staff.tsx` |
| `/audit` (admins only) | `src/routes/audit.tsx` |
| `/sop-assistant` (staff only) | `src/routes/sop-assistant.tsx` |
| `/family` (family portal) | `src/routes/family.tsx` |
| `/privacy` (public) | `src/routes/privacy.tsx` |
| `/app` (installed-app home: portal chooser + install help, noindex) | `src/routes/app.tsx` |
| `/reset-password` (staff reset link from email, noindex, no-referrer) | `src/routes/reset-password.tsx` |

**Installable app (ADR-030):** `public/manifest.webmanifest` (start_url `/app`, shortcuts Family /
Staff), `public/icons/` (192, 512, apple-touch 180 from `whatsapp-profile.png`), `public/sw.js`
(registered in `__root.tsx`, production only) caches ONLY `offline.html` + its icon — never pages,
API responses or patient data. Bump `CACHE` in sw.js if the offline page changes.

**Store apps (ADR-031):** `mobile/` = separate npm package (Capacitor 9, `in.ramacares.app`), loads
`https://ramacares.in/app`; see `mobile/README.md` for build/release. Never add Capacitor packages to the
root package.json — the site talks to native plugins via `window.Capacitor.Plugins` (`src/lib/native-app.ts`).
Push: `src/server/push.ts` (FCM + APNs), wording `src/lib/push-messages.ts` (generic only — never patient
details), tokens in `push_devices` (migration 019), registration `src/lib/api/push.ts`. Env (all optional):
`FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`,
`APNS_BUNDLE_ID`, `APNS_ENV`. Gradle on this Mac: `JAVA_HOME=/Applications/Android Studio.app/Contents/jbr/Contents/Home`.

## Data model (`src/lib/store.ts`)
- Types: `Patient`, `Caregiver`, `ShiftLog`, `Incident`, `Complaint`, `State`.
- Seed: 4 caregivers, 3 patients, 1 shift log, 1 Amber incident.
- API: `useStore()` (`useSyncExternalStore`), `update(fn)` immutable write, `resetDemo()`,
  `uid()`, `fmt()`.
- New enquiry (public form or console) = `Patient` with `journeyStep: 1`, `tier: null`, no caregiver.
- Per-browser only: no sync across devices/users; clearing storage resets to seed.

## Key Conventions
- SOP logic only in `src/lib/care-rules.ts`; update `care-rules.test.ts` with any rule change.
  Pages call these functions, never re-state them.
- Patient-home CSS stays inside the `.patient-home` wrapper in `src/styles.css`.
- Public assessment form: `src/components/rc/AssessmentBooking.tsx` holds care/contact/review UI;
  validates with enquirySchema and submits through the unchanged submitEnquiry API. No appointment
  time or caregiver is confirmed by this form; submission errors keep details for retry.
- `src/routeTree.gen.ts` is generated — never hand-edit; creating a route file is enough.
- Each content route sets its own `head()`; no `og:image`/`twitter:image` in `__root.tsx`.
- Homepage photos: `src/lib/home-photos.ts` (10 photos, weekly rotation Monday 00:00 IST,
  anchored Mon 23 Nov 2026, computed from clock, hydrated in an effect to avoid SSR mismatch).
  Photos are Lovable asset pointers (`src/assets/*.asset.json`) — broken in a plain local clone.

## Lovable guardrails (from `AGENTS.md`)
- Never rewrite pushed history (no force push / amend / rebase of pushed commits).
- Keep the connected branch (`main`) working — pushes sync to the Lovable editor.
- Don't edit generated files, `supabase/migrations/`, or `drizzle/`; schema changes go via Lovable.
- No secrets in the repo; AI calls via Lovable gateway, `LOVABLE_API_KEY` never in browser code.

## Security posture (current)
- **SOP assistant (ADR-017):** strict closed-selection schema in `src/lib/sop-assistant.ts`;
  reference facts from care-rules, enforced next action, no patient identifiers/free text/lookups.
  `src/lib/api/sop-assistant.ts` requires existing staff session before inference; SDK/model call
  in `src/server/sop-assistant.ts`, default openai/gpt-6-astra on Responses. Generated model
  declarations loaded by src/ai-gateway.types.ts. Page state only; no mutation or persistence.
  Vercel needs server-only LOVABLE_API_KEY; no new database or auth service. Gateway errors log
  codes/IDs only, preserve selections, and never trigger an app replay loop or model switch.
- **Audit history (ADR-016):** `src/server/audit.ts` holds recordAudit/auditedQuery/readAudit;
  `src/lib/audit.ts` holds metadata and filter schemas. `src/lib/api/audit.ts` re-checks admin
  access through readAudit. Mutation + event are atomic CTE writes. Migration 007 is required
  before enabling STAFF_AUDIT_ENABLED=true; default-off deployment preserves existing sign-ins
  and saves. Once enabled writes fail closed. Append-only trigger blocks update/delete/truncate. Events omit credentials
  and clinical values; unknown emails are fingerprints. /audit uses React Query pagination
  behind StaffGate without loading unrelated console data (AppShell loadConsoleData=false).
  PGlite is dev-only, used for real SQL tests without needing production credentials.
- Staff console behind real sign-in (password + SMS code, ADR-008/009); all data in Neon (ADR-010).
- **Refusals vs faults (ADR-013):** throw `Refusal` (`src/lib/errors.ts`) for expected "no"s
  (not signed in, SOP rule, missing record) — shown to the user, never sent to Sentry. Anything
  else thrown server-side is a fault and is reported by `src/lib/sentry.ts` (no SDK; envelope via
  fetch; DSN `VITE_SENTRY_DSN`; messages scrubbed of phones/emails; no request bodies).
- **Staff logins (`/staff`):** `src/server/staff-admin.ts` (`requireAdmin`), rules in
  `src/lib/staff-rules.ts` (no self-off/self-demote, ≥1 active admin, password ≥10). Turning off /
  password reset deletes sessions, trusted devices and challenges. `bun run staff:create` still works.
- **Enquiry spam limits:** `enquiryDecision` in `src/lib/enquiry.ts` — 3 saved per phone/24 h (only
  the first alerts staff), 5 per IP/hour, staff alerts capped at 20/hour. IP kept only as SHA-256
  (`src/server/request.ts`). `query()` strips NUL characters from string params.
- **Privacy policy:** `/privacy`; business/grievance contact fields in `src/lib/site-config.ts`
  are `[TO SET]` by the owner (page shows a fallback until filled).
- Never store real patient data (names, phones, health info) in seed data or the memory bank.
- **Env convention:** new keys get empty `NAME=` placeholders in `.env.local` (comment on its own
  line above, never trailing); the owner pastes values, then they're copied to Vercel env.
- **Family portal (ADR-011):** `src/server/family-auth.ts` (phone→SMS→`rc_family` session; no
  enumeration; per-number hourly limit), `src/lib/api/family.ts` (every read via
  `requireFamilyAccess`), `src/routes/family.tsx` (`.patient-home` styling). Phones via
  `src/lib/phone.ts` `normalizePhone`.
- **Notifications (ADR-012):** `src/server/notify.ts` (`notifyStaff`, `notifyFamily`; never throws;
  logs to `notifications`), wording in `src/lib/notify-messages.ts`. Family messages only after
  portal consent + per-contact prefs (`notify_daily`, `notify_incidents`). WhatsApp templates in
  `src/lib/wa-templates.ts`; provider = Meta Cloud API if its keys are set, else Twilio (ADR-015).
- **Local testing gotcha:** the Vite/Nitro dev server reads `.env.local` itself. To run with fake
  providers, park `.env.local`, export a scratchpad test env, run `npx vite dev`, then restore
  `.env.local` immediately.

## Owner to-do list
- `docs/owner-todo.md` holds every action waiting on the owner (accounts, settings, legal, test runs). Add items there
  when something needs the owner; tick them when the owner says done. Compliance detail stays in
  `docs/compliance-checklist.md`.

## Scheduled jobs
- Vercel Cron is declared in root `nitro.config.ts` (`vercel.config.crons`) — Lovable's `defineConfig` doesn't expose it.
  Cron routes live under `src/routes/api/cron/` and require `Authorization: Bearer $CRON_SECRET`.
