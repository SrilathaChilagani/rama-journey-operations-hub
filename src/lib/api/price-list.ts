// Server functions for the price list. Reading needs a staff session (public list excepted);
// changing needs an admin.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { SERVICE_LINES } from "@/lib/enquiry";
import { listPrices, listPublicPrices, savePrice } from "@/server/price-list";

export const getPriceList = createServerFn({ method: "GET" }).handler(async () => listPrices());

/** For the public service pages — only items marked "show on website". */
export const getPublicPrices = createServerFn({ method: "GET" }).handler(async () => listPublicPrices());

export const savePriceItem = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120),
    unit: z.string().trim().max(30).default(""),
    pricePaise: z.number().int().min(0).max(100_000_000),
    serviceLine: z.enum(SERVICE_LINES).nullable(),
    showOnWebsite: z.boolean(),
    active: z.boolean(),
    sort: z.number().int().min(0).max(999).default(0),
    note: z.string().trim().max(300).default(""),
  }))
  .handler(async ({ data }) => savePrice(data));
