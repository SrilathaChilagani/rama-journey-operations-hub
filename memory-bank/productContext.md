# Product Context

> Core purpose, domain, audiences and business rules. Stable — edit deliberately.
> Source: `README.md`, owner's SOP document ("Rama Cares — Business Structure & Standard
> Operating Procedures"), `src/lib/care-rules.ts`, `src/lib/services.ts`.

## Product Vision
- **Product name:** Rama Cares (repo: `rama-journey-operations-hub`).
- **What it is:** Nurse-led home care in Hyderabad. One app, two audiences:
  - **Patient/family website** (`/`, `/services/$slug`) — services, care promise, tiers,
    how it works, assessment request form.
  - **Staff operations console** (`/console`, `/patients`, `/caregivers`, `/shifts`,
    `/incidents`) — runs the SOP workflow end to end.
- A family enquiry from the public site lands in the database and shows on `/enquiries`;
  staff turn it into a patient record with one click.
- Hosted on **Vercel** with its own Neon Postgres (separate from telemed-in). Still editable in
  Lovable for now; leaving Lovable entirely is planned (ADR-007).

## Non-negotiables
- The SOP is code, not prose: business rules live in `src/lib/care-rules.ts` only.
- **Assessment gate:** no caregiver is assigned before journey step ≥ 3 and a nurse-set tier.
- **Never invent prices, pay or headcounts** — they are `[TO SET]` by the owner. Public copy
  says "quoted in writing after assessment".
- Staff console styling must not be disturbed by homepage changes (`.patient-home` scope).

## Services (`src/lib/services.ts`)
`after-hospital-stay`, `elderly-care`, `rehabilitation`, `equipment-and-supplies`.
Unknown slug → `notFound()`.

## SOP rules (all in `src/lib/care-rules.ts`)
| Rule | Detail |
| --- | --- |
| Tiers T1–T4 | T1 Companion / Care Companion / monthly · T2 Personal care / Certified Caregiver / fortnightly · T3 Skilled support / Senior Caregiver or nurse / weekly · T4 Nursing / Registered Nurse / nurse lead + doctor on call |
| Cadre qualification | `CADRE_TIERS`, `cadreQualifies` — Care Companion can't do T3/T4; RN covers all |
| Assignment gate | `canAssignCaregiver` — step ≥ 3 **and** tier set |
| Nurse visits | `nextNurseVisitDue` — first within 48 h of care start, then 30 / 14 / 7 / 7 days |
| Complaints | `complaintDeadlines` — acknowledge ≤ 2 h, resolve/plan ≤ 48 h |
| Escalation | `SEVERITY` — Red: 108 → family → Care Manager, stay, guardian update every 30 min · Amber: Care Manager within 15 min · Green: log + daily report |
| Journey (8 steps) | Enquiry → Home assessment → Care plan & quote → Match & introduce → Care starts → 48-hour review → Ongoing care → Closure |

## Roles
- Families / patients: public site (no login) + **family portal** `/family` (phone + SMS code,
  access granted per patient by staff, consent recorded).
- Staff: Care Manager, nurses, caregivers by cadre (Care Companion, Certified Caregiver,
  Senior Caregiver, Registered Nurse). Console needs staff sign-in (password + SMS code for staff
  with a phone on file).

## Owner decisions on record
- Legal entity: **TRICON CODE PRIVATE LIMITED** (Rama Cares is a service of it). Grievance officer
  Pavan Kumar Chilagani confirmed; admin@ramacares.in receives mail (2026-12-03).
- Prices: a staff price list (some items shown on the website); customer care may agree a different
  price — quote keeps list vs agreed price and an internal reason (2026-12-03).
- Public contact (2026-12-03): Pavan Kumar Chilagani, +91 91826 83228, admin@ramacares.in — also listed
  as grievance officer on /privacy (confirmed 2026-12-03). Note +91 91826 83228 is also the
  WhatsApp API sender: calls ring the SIM phone; WhatsApps land in the console inbox.
- Care plan & quote must be accepted before matching (step 3 → 4) — Claude Code rule, owner may revise.
- Closure (journey step 8) ends care: caregiver + backup released, no new logs/nurse visits, no family
  WhatsApp updates; history kept (Claude Code, 2026-12-03 audit — owner may revise).
- Find-care search/map/booking flow was **rolled back at the owner's request** (2026-11-23,
  `3a7957f`). Any future version must still respect the assessment gate.
- Domain ramacares.in connected to Vercel (2026-11-28).
- **Rama Cares stays legally separate from CalDoc's US company** (2026-11-30): its own entity (Indian
  entity or sole proprietor for now), own Twilio subaccount/account, own Meta business portfolio,
  own WhatsApp sender. Don't run Rama Cares accounts, billing or the privacy policy's data
  controller under the CalDoc US company. Why: WhatsApp display-name/business verification,
  DPDP data-controller identity, and Indian tax/GST — plus ADR-007/008 separation.
- WhatsApp numbers (owner decision 2026-12-03): +91 91826 83228 stays the Twilio API sender for
  alerts/reports; the WhatsApp Business app on +91 63006 32863 is the website chat-button number
  (`whatsappNumber` in `src/lib/site-config.ts`, set 2026-12-04). Not a US Twilio number (families should see +91).
- WhatsApp through Twilio (owner confirmed 2026-12-01 after comparing with Meta direct); real Rama
  Cares sender via Twilio self sign-up. Separate WhatsApp Business **app** number recommended for the
  website chat button / manual chats (platform number can't receive replies in-app). Meta direct
  remains a later cost option (ADR-014/015).
