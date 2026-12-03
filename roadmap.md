# Mobile-friendly booking
- [x] Simplify assessment requests into care, contact and review steps.
- [x] Make booking easy to reach and use on phones without changing staff operations.
- [x] Verify mobile/desktop presentation, validation/retry flows, tests and handoff record.
- [ ] Verify database save/readback on Vercel — blocked by missing DATABASE_URL in this sandbox.

# Admin audit log
- [x] Add durable, append-only events and atomic console-change auditing.
- [x] Record staff sign-in outcomes and staff-account changes without credentials or health details.
- [x] Add admin-only review with staff, category, action, outcome and date filters.
- [x] Test server security/recording/filters in isolated PostgreSQL, admin UI with mocked RPC, and signed-out browser gate; document activation.
- [ ] Apply migration 007, enable STAFF_AUDIT_ENABLED on Vercel and verify signed-in browser readback — blocked by missing existing database credentials.
# Staff SOP assistant
- [x] Switch inference to Claude directly (owner choice).
- [ ] Owner adds ANTHROPIC_API_KEY in Vercel and redeploys, then runs one signed-in request.
- [x] Add a staff-only, non-identifying request form and AI Gateway recommendations grounded in care-rules.
- [x] Test privacy, staff authorization, SOP safeguards and recommendation flows; document deployment requirements.
- [ ] Verify real signed-in inference on Vercel — blocked by absent existing database/session access and unverified Vercel AI key configuration; real sandbox inference and fixture UI checks passed.

# Patient intake
- [x] Intake form on each patient card; family access blocked until required fields are filled.
- [ ] Apply migration 008 to the Rama Cares database and verify a live save — needs database access.
