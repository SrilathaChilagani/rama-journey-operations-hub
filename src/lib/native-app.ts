// Runs only inside the Rama Cares store apps (Capacitor shell around this site, ADR-031). In a normal
// browser every function here does nothing. Native plugins are reached through the bridge the app
// injects (window.Capacitor.Plugins), so the website needs no Capacitor packages of its own.

type Listener = { remove: () => Promise<void> };
type PushPlugin = {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  addListener: (event: string, cb: (data: never) => void) => Promise<Listener>;
};
type Capacitor = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { PushNotifications?: PushPlugin; RamaApp?: { pushReady: () => Promise<{ ready: boolean }> } };
};

const TOKEN_KEY = "rc_push_token";

function capacitor(): Capacitor | null {
  if (typeof window === "undefined") return null;
  const c = (window as unknown as { Capacitor?: Capacitor }).Capacitor;
  return c?.isNativePlatform?.() ? c : null;
}

/** True when the site is running inside the Android or iPhone store app. */
export const isStoreApp = () => capacitor() !== null;

let started = false;
let listening = false;
let sendToken: ((token: string) => Promise<unknown>) | null = null;

/**
 * Turns on push notifications for whoever is signed in (call after sign-in). Asks the phone's
 * permission once; never throws. `register` sends the token to the server.
 */
export async function enablePush(register: (d: { token: string; platform: "android" | "ios" }) => Promise<unknown>): Promise<void> {
  const cap = capacitor();
  const push = cap?.Plugins?.PushNotifications;
  const platform = cap?.getPlatform?.();
  if (!cap || !push || (platform !== "android" && platform !== "ios") || started) return;
  started = true;
  try {
    // Android: without Firebase set up in this build, register() would crash the app.
    if (platform === "android" && !(await cap.Plugins?.RamaApp?.pushReady().catch(() => ({ ready: false })))?.ready) return;
    let perm = await push.checkPermissions();
    if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await push.requestPermissions();
    if (perm.receive !== "granted") return;
    sendToken = (t) => register({ token: t, platform });
    if (!listening) {
      listening = true;
      await push.addListener("registration", ((t: { value: string }) => {
        localStorage.setItem(TOKEN_KEY, t.value);
        void sendToken?.(t.value).catch(() => undefined);
      }) as (d: never) => void);
      await push.addListener("pushNotificationActionPerformed", ((a: { notification?: { data?: { url?: unknown } } }) => {
        const url = a.notification?.data?.url;
        if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//")) window.location.href = url;
      }) as (d: never) => void);
    }
    await push.register();
  } catch {
    started = false; // try again next sign-in
  }
}

/** Stops this phone's notifications (call before signing out). */
export async function disablePush(unregister: (d: { token: string }) => Promise<unknown>): Promise<void> {
  if (!isStoreApp()) return;
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  await unregister({ token }).catch(() => undefined);
  started = false;
}
