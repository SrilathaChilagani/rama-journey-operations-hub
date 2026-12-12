import type { CapacitorConfig } from "@capacitor/cli";

// The store apps are a native shell around the live site (ADR-031): every screen, login and SOP rule
// comes from https://ramacares.in, so there is one codebase. Native adds push notifications, an app
// icon/splash and the Android back button. `www/` holds only the offline page shown when the site
// can't be reached.
const config: CapacitorConfig = {
  appId: "in.ramacares.app",
  appName: "Rama Cares",
  webDir: "www",
  server: {
    url: "https://ramacares.in/app",
    // Only our own site opens inside the app; any other link opens in the phone's browser.
    allowNavigation: ["ramacares.in", "www.ramacares.in"],
    errorPath: "offline.html",
  },
  // Lets the site tell it's running inside the store app (see src/lib/native-app.ts).
  appendUserAgent: "RamaCaresApp/1.0",
  backgroundColor: "#ffffff",
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: "automatic",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#ffffff",
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ["alert", "sound", "badge"],
    },
  },
};

export default config;
