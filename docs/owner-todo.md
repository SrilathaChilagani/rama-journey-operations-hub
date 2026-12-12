# Rama Cares — owner's to-do list

Things only the owner (or their CA / lawyer) can do. Claude Code keeps this list up to date: tick an
item by telling Claude it's done. Newest additions are marked **new**. Last updated: 2026-12-12 (step-by-step mobile app list, Firebase steps, test-data clean-up).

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
- [ ] **new — Reset your own admin password:** https://ramacares.in/console → **Forgot password?** → enter
      srilathapratap12@gmail.com → open the email from Rama Cares → choose a new password (10+ characters)
      → sign in → enter the SMS code. Save the password in your password manager.
- [ ] Send a real WhatsApp to +91 91826 83228 and reply from Console → WhatsApp inbox.
- [ ] Caregivers: add two, reassign one with a reason, mark one Left.
- [ ] Patients: care plan & quote → Print → Send → accept (staff or family portal) → Advance.
- [ ] Payments → Receipt; End package early → refund → Void & re-issue; Reverse a test payment.
- [ ] Invoices: create one, apply a payment, see the stage badge and the Overview card; print it.
- [ ] **new — Payment reminders:** issue a test invoice due today to a test family member who agreed to WhatsApp (your own number) — the 09:30 run sends the due-date WhatsApp; try "Send reminder now" and "Hold automatic reminders"; switch "Bills and payment reminders" off in the portal.
- [ ] **new — Refund reminders:** end a test package early with a refund → the family gets "refund approved, paid by …"; staff get WhatsApp + email reminders before and on the deadline; record the refund (with UTR) → the family gets "refund paid".
- [ ] Handovers & tasks, Enquiries & leads (note, follow-up, mark lost).

## Later (when it makes sense)
- [ ] **new — Store apps (Android + iPhone):** the apps are built; step-by-step list in
      **"Mobile apps — your steps"** below. Until they're in the stores, families and staff can install the
      web app from https://ramacares.in/app.
- [ ] **Razorpay** — once the terms are approved and you have families abroad or 20–30+ payments a month.
      Its KYC (company PAN, GST, incorporation, company bank account) takes a few days, so it can start early.
- [ ] Prices and caregiver pay (still `[TO SET]`).

## Clean up test data (after you've tried everything)
- [ ] **Close the test patient** "TEST — Demo Patient" (move it to journey step 8, Closure) and mark any
      test caregivers as Left. Created 2026-12-10 in the live database.
- [ ] **Turn off the test staff login** `srilathapratap12+staff@gmail.com` on **/staff** (or ask Claude).
      Its password was given in chat on 2026-12-10 and isn't stored anywhere; reset it on /staff if needed.

## Mobile apps — your steps (store apps built 2026-12-12; details in `mobile/README.md`)
Do these in order, in the company's name (TRICON CODE PRIVATE LIMITED). After each step, tell Claude it's done.

### A. Try the Android test app (5 min, no account needed)
- [ ] Copy `~/Downloads/RamaCares-test.apk` to an Android phone (WhatsApp it to yourself, Google Drive, or
      USB cable), open it and allow "install unknown apps". The app opens the Rama Cares portal chooser.
      Notifications stay off until step B.

### B. Firebase: turns on Android notifications (free, about 5 min)
Use the company's Google account if Rama Cares has one.
- [ ] **1. Create the project.** Go to https://console.firebase.google.com → **Create a project** → name it
      **Rama Cares**. Google Analytics isn't needed; switch it off.
- [ ] **2. Add the Android app.** On the project home, click the **Android** icon (Add app). Package name:
      **`in.ramacares.app`**, exactly as written. Nickname: Rama Cares. Leave SHA-1 empty → **Register app**
      → **Download google-services.json**. Skip the remaining steps in that wizard (the SDK steps are already done).
- [ ] **3. Create the server key.** ⚙️ gear → **Project settings** → **Service accounts** tab → **Generate
      new private key** → **Generate key**. A file like `rama-cares-firebase-adminsdk-xxxxx.json`
      downloads. Treat it like a password: don't email it or paste its contents into chat.
- [ ] **4. Put both files in the project folder** (`rama-journey-operations-hub`):
      `google-services.json` → **`mobile/android/app/`**; the `…firebase-adminsdk….json` key → the
      **top level** of the folder (keep its name, or rename it `firebase-service-account.json`; both are
      git-ignored, so they can't be committed).
- [ ] **5. Tell Claude "Firebase files are in".** Claude then:
      - fills `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` in `.env.local` from the key file,
        then deletes the key file
      - checks the key with Google (asks for an access token; sends no notification)
      - adds the same three settings to Vercel production + preview (or gives you the values to paste in
        the Vercel dashboard if Claude's Vercel access isn't working)
      - rebuilds the test app with Firebase and replaces `~/Downloads/RamaCares-test.apk`
- [ ] **6. Test it.** Install the new APK, sign in (staff or family), tap **Allow** on the notifications
      question, and Claude walks you through a test notification.

### C. Apple: iPhone notifications and the App Store
- [ ] **Get a D-U-N-S number** for TRICON CODE PRIVATE LIMITED (free, 1–2 weeks):
      https://developer.apple.com/enroll/duns-lookup
- [ ] **Enrol in the Apple Developer Program as an organisation** (yearly fee):
      https://developer.apple.com/programs/enroll
- [ ] **Create the push key:** developer.apple.com → Certificates, IDs & Profiles → **Identifiers** → register
      `in.ramacares.app` with **Push Notifications** ticked; then **Keys** → **+** → Apple Push
      Notifications service (APNs) → download the `.p8` file (it can only be downloaded once). Put it in the
      project folder's top level and tell Claude, along with the Key ID and your Team ID (top right of the
      portal). Claude sets `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` in `.env.local` and Vercel.
- [ ] **Install Xcode** (free, Mac App Store, large download) so the iPhone app can be built. Then open it once
      and accept the licence.

### D. Google Play: the Android store
- [ ] **Create a Google Play Console organisation account** (one-time fee): https://play.google.com/console/signup
      Google verifies the organisation (can take a few days).

### E. Release (Claude does most of this once A–D are done)
- [ ] Claude creates the Android upload key; **you store the key file and its password** in the company
      password manager (losing it means asking Google to reset it).
- [ ] Claude makes the release builds; you upload/approve them in Play Console and App Store Connect.
- [ ] Store listings: Claude drafts the description, privacy answers (Data safety / App Privacy labels),
      health declaration and reviewer notes. You check them, and give the reviewers a test login.
- [ ] Screenshots use TEST data only, never real patients.
