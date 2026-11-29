import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { sopRequestSchema } from "@/lib/sop-assistant";
import { requireStaff } from "@/server/auth";
import { generateSopRecommendation } from "@/server/sop-assistant";

export const recommendSop = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => sopRequestSchema.parse(input))
  .handler(async ({ data }) => {
    await requireStaff();
    setResponseHeader("Cache-Control", "no-store");
    return generateSopRecommendation(data);
  });