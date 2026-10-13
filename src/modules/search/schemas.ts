import { z } from "zod";
import { SEARCH_KINDS } from "@/modules/search/types";
export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).default(""),
  type: z.enum(["all", ...SEARCH_KINDS]).default("all"),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});
