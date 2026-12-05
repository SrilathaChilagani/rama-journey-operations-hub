# Rama Cares — compliance checklist

For the owner, the lawyer and the CA. This is a working checklist, **not legal advice**: every item
marked **Confirm** needs a qualified professional in India to confirm what applies to Rama Cares.
Last reviewed: 2026-12-03 (Claude Code, during the production-readiness audit).

Status key: ✅ done in the product · 🟡 partly done · ⬜ owner / professional to do

## 1. Personal and health data — Digital Personal Data Protection Act, 2023 (DPDP) and its Rules

| Item | Status | Where / notes |
| --- | --- | --- |
| Privacy notice in plain language (what, why, sharing, storage, retention, rights) | 🟡 | `/privacy`, with legal name (TRICON CODE PRIVATE LIMITED), contact and grievance officer filled in. Have the lawyer review the text. |
| Consent before showing health information to family | ✅ | Family portal asks every family member to agree on first sign-in; time of consent stored (`family_contacts.consent_at`). |
| Consent for WhatsApp updates, and an easy way to stop | ✅ | Consent text mentions WhatsApp; family can switch updates off in the portal or reply **STOP** on WhatsApp. |
| Enquiry form: purpose stated at the point of collection | ✅ | "We use your details only to arrange care…" with a link to the privacy policy. |
| Grievance officer named, with contact details and response time | 🟡 | Pavan Kumar Chilagani, admin@ramacares.in, named in `/privacy`. **Confirm** the response time the Rules require. |
| Rights: access, correction, erasure, withdrawal of consent | 🟡 | Described in `/privacy`; requests are handled by staff by hand (no self-service export/delete yet). Keep a log of requests. |
| Data breach response | 🟡 | Draft plan in the CA/lawyer page (https://claude.ai/artifact/GQDZantTJVPfehiL4k3hxg): contain within 1 h, CERT-In within 6 h, families and Board without delay, Board report within 72 h (Rule 7, in force 13 May 2027). Deputy lead to be named; lawyer to review. Original note: write a one-page breach plan: who decides, how families are told, reporting to the Data Protection Board. **Confirm** reporting timelines. Sentry alerts on errors (not on breaches). |
| Retention: how long records are kept, then deleted | 🟡 | Proposed in the CA/lawyer page: enquiries 1 y, care records 5 y after closure, money records 8 y, audit 5 y; awaiting lawyer/CA confirmation, then automatic clean-up gets built. Original note: decide periods (enquiries that don't convert, care records after closure, WhatsApp messages, audit log). **Confirm** any minimum retention for nursing/clinical records. Then I can add automatic clean-up. |
| Data stored outside India | ✅ disclosed | Database: Neon, **Singapore**. Hosting: Vercel. Messaging: Twilio (SMS, WhatsApp) and Meta (WhatsApp). Email: Resend. Error alerts: Sentry. All listed in `/privacy`. **Confirm** none of these countries is restricted by a government notification under DPDP. |
| Processor contracts (data processing terms) | 🟡 | Reviewed 2026-12-05: Neon, Twilio, Resend, Anthropic automatic; **Vercel covers Pro/Enterprise only (we are on Hobby → upgrade)**; **Sentry must be accepted in its settings**; Meta via Twilio for the lawyer to confirm. Save PDF copies. |
| AI use | ✅ | The SOP assistant sends Claude **no names, phone numbers or free-text patient notes** — only service type, needs, journey step and tier (enforced in code). Staff see it is advisory. |
| Children's data | ⬜ | If a patient is under 18, **Confirm** verifiable parental consent requirements. |
| Security basics | ✅ | Staff sign-in = password + SMS code, sessions in secure cookies, lockout after failed tries, admin-only staff management, append-only audit history, signed Twilio webhooks, spam limits on the enquiry form, no secrets in the code. |

## 2. Healthcare and nursing

| Item | Status | Notes |
| --- | --- | --- |
| Registration of the establishment | ⬜ | **Confirm** whether home nursing/home care needs registration in Telangana (e.g. under the Telangana private medical care establishments law or the Clinical Establishments Act as adopted) and display the registration number on the site. |
| Nurse credentials | ⬜ | Keep a copy of each nurse's registration with the State Nursing Council and check it is current. Not yet stored in the console. |
| Caregiver checks | ⬜ | Police verification, ID, references, training certificates — keep on file; not yet stored in the console. |
| Clinical boundaries | ✅ | SOP rules in `src/lib/care-rules.ts`: nurse assessment before any caregiver; tier-qualified staff only; severity escalation (Red = call 108 first). |
| Emergency disclaimer | ✅ | Website footer and booking form: "Not an emergency service — in a medical emergency, call 108." |
| Care records | 🟡 | Daily logs, incidents, complaints, nurse visits are recorded and audited. **Confirm** record-keeping and retention rules for nursing notes. |
| Biomedical waste from home nursing (dressings, sharps) | ⬜ | **Confirm** disposal arrangements under the Bio-Medical Waste Management Rules. |
| Medical equipment rental/sale | ⬜ | **Confirm** any licences needed for the devices offered (oxygen concentrators etc.). |
| Professional indemnity / liability insurance | ⬜ | Recommended before taking patients. |

## 3. Consumer and commercial

| Item | Status | Notes |
| --- | --- | --- |
| Terms of service (scope of care, quotes, payment, cancellation, refunds, liability) | 🟡 | Draft live at `/terms` (marked not in force), with tightened B1–B12 policies; lawyer brief in `docs/terms-legal-review.md`. Waiting on the lawyer's wording. |
| Clear pricing before commitment | 🟡 | Site says care is quoted in writing after the nurse assessment. |
| Contact details on the website (phone, email, address) | ✅ | Phone, email and contact name in the footer, service pages and privacy policy. |
| Complaint handling | ✅ | Complaints logged with 2-hour acknowledgement / 48-hour resolution deadlines; families can raise concerns in the portal or on WhatsApp. |
| GST | ⬜ | **Confirm** with the CA which services are exempt (health care) and which are taxable (e.g. non-clinical care, equipment rental). |
| Invoices | 🟡 | Console issues numbered invoices (`RC/<FY>/<seq>`, gapless, can't be edited, cancel with reason). CA to confirm they meet GST invoice rules (GSTIN, SAC, place of supply) or keep issuing tax invoices from accounting software; fill `gstin`, `sacCode`, `invoiceAddress` in `site-config.ts`. |

## 4. Messaging rules

| Item | Status | Notes |
| --- | --- | --- |
| WhatsApp Business policy: opt-in, approved templates, 24-hour reply rule | ✅ | Opt-in via portal consent; 11 approved or pending UTILITY templates; inbox only allows typed replies within 24 hours. |
| Opt-out | ✅ | Portal switches + STOP/START on WhatsApp. |
| SMS (TRAI / DLT) | ✅ | Sign-in codes go through Twilio Verify, which handles India's DLT rules. No marketing SMS is sent. |
| Business verification (Meta) | ✅ | Completed 2026-12-03. |

## 5. Employment (staff and caregivers)

| Item | Status | Notes |
| --- | --- | --- |
| Contracts, minimum wages, PF/ESI, Shops & Establishments registration | ⬜ | **Confirm** with the CA/lawyer based on whether caregivers are employees or contractors. Pay is `[TO SET]`. |
| Staff leaving: access removed the same day | ✅ | Admin can turn a staff login off (`/staff`); resetting a password signs them out everywhere. |
| Caregiver leaving | ✅ | Caregivers can be marked Left; their patients are reassigned with a recorded reason. |
