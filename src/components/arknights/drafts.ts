import { z } from "zod";

import { arknightsAccountStateSchema } from "@/modules/arknights/schemas";

const sessionDraftSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1).max(120),
  state: arknightsAccountStateSchema,
  baseUpdatedAt: z.iso.datetime().nullable(),
}).strict();

export type ArknightsSessionDraft = z.infer<typeof sessionDraftSchema>;

export function arknightsDraftKey(userId: string) { return `life-os-arknights-draft:${userId}`; }

export function readArknightsDraft(raw: string): ArknightsSessionDraft {
  // A draft may contain an unfinished value rejected by save-time/catalog validation.
  // Keep the read contract structural, like saved accounts, so recovery cannot erase it.
  return sessionDraftSchema.parse(JSON.parse(raw));
}

/** Compare the full snapshot, including its unique edit ID, before removing it.
 * A late response from an unmounted editor must not remove a newer editor's draft.
 */
export function removeArknightsDraft(storage: Pick<Storage, "getItem" | "removeItem">, key: string, expected: string | null) {
  if (expected !== null && storage.getItem(key) === expected) storage.removeItem(key);
}
