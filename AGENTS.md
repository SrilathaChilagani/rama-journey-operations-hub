<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- SOP business rules (tiers, assignment gate, supervision cycles, complaint deadlines) live in src/lib/care-rules.ts with tests beside it; keep UI logic calling these. Why: one source of truth for the SOP.
- Rama Cares has its own Neon Postgres database (separate from telemed-in) and Vercel project. Server-only code goes in src/server/, server functions in src/lib/api/, schema changes as numbered SQL in db/migrations/ (bun run db:migrate). All console data is in the database; src/lib/store.ts is only a client cache. SOP rules are re-checked server-side in src/lib/api/console.ts using care-rules.ts functions. Why: keep the two businesses' data and infrastructure separate (ADR-007/008).
- Scope patient-home styling tokens to its wrapper; this allows homepage refreshes without changing staff-console styling. Keep images as real files in src/assets (not Lovable asset pointers). Why: the site is hosted on Vercel, where Lovable-hosted asset URLs 404 (ADR-007).
- Keep the homepage photo collection and deterministic India-time weekly selector in src/lib/home-photos.ts; hydrate date-dependent selection in an effect to avoid SSR mismatches without a scheduled backend job.
- Keep public assessment booking in AssessmentBooking with care/contact/review steps using enquirySchema and the existing submitEnquiry function. Why: mobile presentation must not duplicate validation or confirm unassessed caregiver assignments.
- Use auditedQuery for console mutations/completed sessions, recordAudit for failed sign-ins, and requireAuditAdmin for log reads; activate STAFF_AUDIT_ENABLED only after migration 007, then fail closed. Why: avoid pre-migration outages while keeping activated history atomic, append-only and free of credentials or patient notes.
- Patient intake lives in patients.intake (jsonb validated by src/lib/intake.ts, migration 008); addFamilyContact refuses until required intake fields are filled, and console reads use to_jsonb(p) so they work before 008 is applied. Why: details are recorded before family access without a deploy-order outage.
- Keep the SOP assistant read-only, staff-session protected, and limited to strict non-identifying selections; generate advice by calling Anthropic Claude directly (server-only ANTHROPIC_API_KEY, optional ANTHROPIC_MODEL) in src/server/sop-assistant.ts and derive enforced next actions from care-rules. Why: owner chose Claude billed to Rama Cares' Anthropic account; no patient identifiers reach inference and AI cannot bypass care gates.
