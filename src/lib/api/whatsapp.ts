// Server functions for the staff WhatsApp inbox. Handlers run only on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MAX_REPLY_LENGTH } from "@/lib/whatsapp-inbox";
import { getConversation, listConversations, markHandled, sendReply } from "@/server/whatsapp-inbox";

const phone = z.string().regex(/^\+[1-9]\d{7,14}$/);

export const listWhatsAppConversations = createServerFn({ method: "GET" }).handler(async () => listConversations());

export const getWhatsAppConversation = createServerFn({ method: "POST" })
  .inputValidator(z.object({ phone }))
  .handler(async ({ data }) => getConversation(data.phone));

export const sendWhatsAppReply = createServerFn({ method: "POST" })
  .inputValidator(z.object({ phone, text: z.string().min(1).max(MAX_REPLY_LENGTH) }))
  .handler(async ({ data }) => sendReply(data.phone, data.text));

export const markWhatsAppHandled = createServerFn({ method: "POST" })
  .inputValidator(z.object({ phone }))
  .handler(async ({ data }) => markHandled(data.phone));
