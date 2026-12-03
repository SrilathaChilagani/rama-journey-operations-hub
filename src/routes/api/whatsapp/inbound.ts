// Twilio posts incoming WhatsApp messages here (configured on the Rama Cares WhatsApp sender).
// Server-only route: no page. Requests without a valid Twilio signature get 403.
import { createFileRoute } from "@tanstack/react-router";
import { handleInbound } from "@/server/whatsapp-inbox";

export const Route = createFileRoute("/api/whatsapp/inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => handleInbound(request),
    },
  },
});
