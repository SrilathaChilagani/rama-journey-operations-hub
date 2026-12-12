// Store-app push registration (ADR-031). The app calls these after sign-in / before sign-out. The phone
// is linked to whoever is signed in right now: a staff login takes priority over a family session.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Refusal } from "@/lib/errors";
import { currentStaff } from "@/server/auth";
import { sessionPhone } from "@/server/family-auth";
import { registerDevice, unregisterDevice } from "@/server/push";

const token = z.string().trim().min(20).max(4096);

export const registerPushDevice = createServerFn({ method: "POST" })
  .validator(z.object({ token, platform: z.enum(["android", "ios"]) }))
  .handler(async ({ data }) => {
    const staff = await currentStaff();
    if (staff) {
      await registerDevice(data.token, data.platform, { staffUserId: staff.id });
      return { ok: true as const, for: "staff" as const };
    }
    const phone = await sessionPhone();
    if (!phone) throw new Refusal("Sign in first to turn on notifications.");
    await registerDevice(data.token, data.platform, { familyPhone: phone });
    return { ok: true as const, for: "family" as const };
  });

/** Signing out of the app stops its notifications. Anyone holding the token may remove it — that's harmless. */
export const unregisterPushDevice = createServerFn({ method: "POST" })
  .validator(z.object({ token }))
  .handler(async ({ data }) => {
    await unregisterDevice(data.token);
    return { ok: true as const };
  });
