# Rama Cares — owner's to-do list

Things only the owner (or their CA / lawyer) can do. Claude Code keeps this list up to date: tick an
item by telling Claude it's done. Newest additions are marked **new**. Last updated: 2026-12-12 (store apps built — accounts needed to release).

## Before the first family pays
- [ ] **new — Fill in the UPI ID and bank details for the invoice's "How to pay" box.** Needed whether
      or not Razorpay is added later. Give them to Claude, or set `upiId` and `bankDetails` in
      `src/lib/site-config.ts` (e.g. `ramacares@okhdfcbank`; `TRICON CODE PRIVATE LIMITED · A/c … · IFSC …`).
- [ ] **With the CA: invoice details** — GSTIN, SAC code and registered address (`gstin`, `sacCode`,
      `invoiceAddress` in `site-config.ts`), and confirm whether console invoices can be the official GST
      tax invoices or tax invoices stay in accounting software.
- [ ] **Add your standard prices** — Console → Price list; tick "Show on the website" for public ones.

## Legal
- [ ] **new — Share "Rama Cares — launch questions for our CA and lawyer"** (https://claude.ai/artifact/GQDZantTJVPfehiL4k3hxg) with your CA and
      lawyer via its Share menu. CA answers C1–C7; lawyer answers L1–L7 and reviews the breach plan,
      retention periods and provider agreements in it. Tell Claude their answers.
- [ ] **Share the lawyer brief** ("Rama Cares — Terms of service: brief for legal review",
      https://claude.ai/artifact/7aykWBvLTcLybQoEmUwdYq) with the lawyer via its Share menu.
- [ ] **Send Claude the lawyer's approved wording** for T1–T19 and any changes to B1–B12 → Claude updates
      `/terms`, removes the draft notice and links it from the footer, quote and portal.
- [ ] Work through the rest of `docs/compliance-checklist.md` (registrations, nurse/caregiver checks,
      breach plan, retention periods, insurance).

## Accounts and settings
- [ ] **new — Move Vercel to the Pro plan** (vercel.com → SrilathaChilagani's projects → Settings → Billing).
      The project is on Hobby, which Vercel's data-processing agreement doesn't cover and which is meant
      for non-commercial use.
- [ ] **new — Accept Sentry's data-processing agreement** (sentry.io → Settings → Legal & Compliance).
- [ ] **new — Save PDF copies** of the Neon, Vercel, Twilio, Resend, Sentry and Anthropic agreements
      (links in the CA/lawyer page) in the company records.
- [ ] **new — Name a deputy incident lead** for the breach plan (answer the comment in the CA/lawyer page).
- [ ] **Anthropic credit for the SOP assistant** — console.anthropic.com → Plans & Billing (the key is
      already set; the assistant answers once there's credit). Then tell Claude to test it.
- [ ] **Twilio Console (RamaCares account)** — low-balance alert / auto-recharge (Admin → Account billing);
      SMS geo permissions: India + countries where families live, others off.
- [ ] **Sentry** — revoke both `rama-cares-setup` personal tokens; resolve the two test issues.
- [ ] **WhatsApp Business app on +91 63006 32863** — profile name Rama Cares, Medical & Health,
      ramacares.in, logo from ramacares.in/whatsapp-profile.png, greeting and away messages.
- [ ] **Meta** — check in a few days that the WhatsApp messaging limit rose above 250/day and chats show
      "Rama Cares" (or ask Claude to "check WhatsApp sender").

## Try it once (test patient)
- [ ] Send a real WhatsApp to +91 91826 83228 and reply from Console → WhatsApp inbox.
- [ ] Caregivers: add two, reassign one with a reason, mark one Left.
- [ ] Patients: care plan & quote → Print → Send → accept (staff or family portal) → Advance.
- [ ] Payments → Receipt; End package early → refund → Void & re-issue; Reverse a test payment.
- [ ] Invoices: create one, apply a payment, see the stage badge and the Overview card; print it.
- [ ] **new — Payment reminders:** issue a test invoice due today to a test family member who agreed to WhatsApp (your own number) — the 09:30 run sends the due-date WhatsApp; try "Send reminder now" and "Hold automatic reminders"; switch "Bills and payment reminders" off in the portal.
- [ ] **new — Refund reminders:** end a test package early with a refund → the family gets "refund approved, paid by …"; staff get WhatsApp + email reminders before and on the deadline; record the refund (with UTR) → the family gets "refund paid".
- [ ] Handovers & tasks, Enquiries & leads (note, follow-up, mark lost).

## Later (when it makes sense)
- [ ] **new — Store apps: the apps are built; these accounts are needed to release them** (details in
      `mobile/README.md`). All in the company's name (TRICON CODE PRIVATE LIMITED):
      - [ ] Try the test Android app: copy `~/Downloads/RamaCares-test.apk` to an Android phone and open it.
      - [ ] **Firebase** (free, console.firebase.google.com): create project "Rama Cares", add Android app
            `in.ramacares.app`, send Claude the `google-services.json`, and add the service-account key to
            Vercel (or let Claude do it from `.env.local`). Turns on Android notifications.
      - [ ] **Apple Developer Program**, organisation (needs a free D-U-N-S number, 1–2 weeks). Then create an
            APNs key (.p8) for iPhone notifications.
      - [ ] **Install Xcode** (free, Mac App Store) to build the iPhone app.
      - [ ] **Google Play Console**, organisation account.
      Until then, families and staff can install the web app from https://ramacares.in/app.
- [ ] **Razorpay** — once the terms are approved and you have families abroad or 20–30+ payments a month.
      Its KYC (company PAN, GST, incorporation, company bank account) takes a few days, so it can start early.
- [ ] Prices and caregiver pay (still `[TO SET]`).
