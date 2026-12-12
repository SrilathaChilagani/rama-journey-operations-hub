# Rama Cares store apps (Android + iPhone)

The store apps are a native shell (Capacitor 9) around the live site, as decided in ADR-031. Every screen,
login and SOP rule comes from **https://ramacares.in**: the app opens `/app` (the portal chooser). Website
changes therefore reach the apps immediately, with no store update. A new store release is only needed
when something in this folder changes (icon, plugins, native settings).

The native app adds:

- **Push notifications.** These are generic ("Daily care report", "New concern raised"), with no names or
  health details. They're sent next to the existing WhatsApp/email by `src/server/push.ts`.
- **App icon, splash screen and the Android back button.**
- **An offline page** (`www/offline.html`), shown when the site can't be reached.

App ID / bundle ID: `in.ramacares.app` · Name: **Rama Cares**

## Folder

| Path | What it is |
| --- | --- |
| `capacitor.config.ts` | App ID, the site URL, allowed domains, splash and push settings |
| `www/` | The offline page only (the app itself is the live site) |
| `assets/` | Icon and splash sources → `npm run assets` regenerates every size |
| `android/` | Android Studio project (Gradle). `RamaAppPlugin.java` tells the site whether push is set up |
| `ios/` | Xcode project (Swift Package Manager, no CocoaPods). `App.entitlements` turns on push |

## Day-to-day commands (run inside `mobile/`)

```bash
npm install                 # first time on a new machine
npx cap sync                # after changing capacitor.config.ts or plugins
npm run assets              # after changing assets/icon-*.png or splash*.png
npm run android:debug       # test APK → android/app/build/outputs/apk/debug/app-debug.apk
npx cap open android        # Android Studio
npx cap open ios            # Xcode (needs Xcode installed from the Mac App Store)
```

On this Mac, Gradle needs Android Studio's Java: `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`.

## Testing on your phone now (no store account needed)

**Android:** copy `app-debug.apk` to the phone, open it, and allow "install unknown apps". The app opens
the live site. Push stays off until Firebase is set up (step 1 below). This is deliberate: without
Firebase, asking for push would crash the app.

**iPhone:** install Xcode, run `npx cap open ios`, sign in with your Apple ID under Signing & Capabilities,
plug in the iPhone and press Run. Push needs a paid Apple Developer account (step 2).

## Release checklist

### 1. Firebase (Android push) — free
1. Go to console.firebase.google.com and create the project "Rama Cares" under the company Google account.
2. Add an **Android app** with package `in.ramacares.app`, download `google-services.json` and put it in
   `mobile/android/app/`. It's client configuration, not a secret.
3. Go to Project settings → Service accounts → **Generate new private key**. From that JSON, set
   `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` in `.env.local` and on Vercel (production +
   preview). Never commit the JSON.

### 2. Apple (iPhone push and the App Store) — Apple Developer Program, organisation
1. Enrol **TRICON CODE PRIVATE LIMITED** (needs a D-U-N-S number).
2. Go to Certificates, IDs & Profiles → Identifiers, register `in.ramacares.app` and tick **Push Notifications**.
3. Go to Keys → **+** → Apple Push Notifications service. Download the `.p8` file (it can only be
   downloaded once). Set `APNS_KEY_ID`, `APNS_TEAM_ID` (top right of the portal) and `APNS_PRIVATE_KEY` (the
   file contents) on Vercel.
4. In Xcode, open App target → Signing & Capabilities, choose the team, and check that the
   **Push Notifications** capability is listed.

### 3. Android release build — Google Play Console, organisation account
1. Create the upload key once, and keep it plus its password in the company password manager:
   `keytool -genkey -v -keystore rama-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
2. Add signing to `android/app/build.gradle` (keystore path and passwords come from
   `android/keystore.properties`, which is git-ignored).
3. Run `npm run android:release` → `android/app/build/outputs/bundle/release/app-release.aab`. Upload it to
   Play Console. Turn on **Play App Signing**, so a lost upload key can be reset.
4. Bump `versionCode` and `versionName` in `android/app/build.gradle` for every release.

### 4. iPhone release build
In Xcode, choose Product → Archive → Distribute App → App Store Connect. Bump Version and Build each time.

### 5. Store listings (both stores)
- **Privacy:** link https://ramacares.in/privacy.
  - Data collected: name, phone number, health information, the device push token.
  - Not used for tracking or ads. Not sold.
- **Apple App Privacy labels / Google Data safety:** answer to match the above. Data is encrypted in
  transit, and users can ask for deletion through the grievance officer.
- **Health declarations:** Google Play health apps declaration (care management, not a medical device).
- **Accounts:** users can't sign up in the app; Rama Cares staff create staff logins and family access.
  Say so in the review notes. Give reviewers a test staff login and a test family number with a fixed code,
  or arrange a demo.
- **Screenshots:** the `/app` chooser, family portal and staff console with TEST data only. Never real
  patients.
- **Category:** Medical (Apple) / Medical (Google).
- **Content rating:** no objectionable content.

## How push works

1. Someone signs in inside the store app: staff in the console, or a family member after agreeing to the
   privacy terms. The site (`src/lib/native-app.ts`) asks the phone for notification permission and sends
   the device token to `registerPushDevice`. The token is stored in `push_devices` (migration 019), linked
   to that staff login or family phone.
2. Whenever the server sends a WhatsApp/email alert, `push.ts` also sends a generic push. Who gets it:
   - Staff alerts go to the phones of active staff logins.
   - Family messages go only to the same consented, opted-in contacts who get the WhatsApp message.
3. Tapping the notification opens the right page (`/family`, `/incidents`, …).
4. Signing out removes the phone. Tokens that Google or Apple report as dead are deleted automatically.
   Every push is logged in `notifications` (channel `push`).
