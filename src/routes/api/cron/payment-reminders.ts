// Daily payment-reminder run, called by Vercel Cron (nitro.config.ts: 04:00 UTC = 09:30 India time).
// Vercel sends "Authorization: Bearer $CRON_SECRET"; anything else gets 401.
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import { runPaymentReminders } from "@/server/payment-reminders";

function authorised(header: string | null): boolean {
  const secret = process.env["CRON_SECRET"];
  if (!secret || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/cron/payment-reminders")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!authorised(request.headers.get("authorization"))) return new Response("Unauthorized", { status: 401 });
        const summary = await runPaymentReminders();
        return Response.json(summary);
      },
    },
  },
});
