import { createServerFn } from "@tanstack/react-start";
import { auditFilterSchema } from "@/lib/audit";
import { readAudit } from "@/server/audit";

export const listAudit = createServerFn({ method: "POST" })
  .inputValidator(auditFilterSchema)
  .handler(async ({ data }) => readAudit(data));