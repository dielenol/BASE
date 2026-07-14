import { z } from "zod";

export const gameSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2_000).optional().nullable(),
});

export const updateGameSchema = gameSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const knowledgeQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  gameId: z.string().uuid().optional(),
  type: z.enum(["all", "documents", "collections"]).default("all"),
});
