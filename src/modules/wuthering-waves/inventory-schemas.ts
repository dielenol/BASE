import { z } from "zod";

import { wuwaCatalog } from "@/modules/wuthering-waves/catalog";
import { WUWA_INVENTORY_STAT_KEYS, type WuwaInventory } from "@/modules/wuthering-waves/inventory-state";

const identifier = z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/);
export const wuwaOwnedEchoSchema = z.object({
  id: identifier, echoId: identifier, setId: identifier, name: z.string().max(120),
  main: z.string().max(500), role: z.string().max(500),
  level: z.number().int().min(0).max(25), tuned: z.number().int().min(0).max(5), locked: z.boolean(),
  stats: z.partialRecord(z.enum(WUWA_INVENTORY_STAT_KEYS), z.number().min(0).max(100_000)),
}).strict().refine((echo) => echo.tuned <= Math.floor(echo.level / 5), { path: ["tuned"], message: "튜닝 횟수는 강화 단계에서 열린 슬롯 수를 넘을 수 없습니다." })
  .refine((echo) => Object.values(echo.stats).filter((value) => value > 0).length <= echo.tuned, { path: ["stats"], message: "양수 부옵션 수는 튜닝 횟수를 넘을 수 없습니다." });
// Reads preserve structurally valid historic catalog IDs after catalog revisions.
export const wuwaInventoryStateSchema = z.object({ version: z.literal(1), echoes: z.array(wuwaOwnedEchoSchema).max(1_000) }).strict()
  .refine((state) => new Set(state.echoes.map((echo) => echo.id)).size === state.echoes.length, { path: ["echoes"], message: "에코 식별자가 중복되었습니다." });
export const updateWuwaInventorySchema = z.object({ state: wuwaInventoryStateSchema, expectedUpdatedAt: z.iso.datetime().nullable() }).strict()
  .superRefine(({ state }, context) => {
    state.echoes.forEach((owned, index) => {
      const echo = wuwaCatalog.echoes.find((entry) => entry.id === owned.echoId);
      if (!echo) context.addIssue({ code: "custom", path: ["state", "echoes", index, "echoId"], message: "현재 도감에 없는 에코입니다." });
      if (!wuwaCatalog.sonatas.some((entry) => entry.id === owned.setId) || !echo?.sonataIds.includes(owned.setId)) {
        context.addIssue({ code: "custom", path: ["state", "echoes", index, "setId"], message: "해당 에코에 적용할 수 없는 소나타입니다." });
      }
    });
  });
export const wuwaInventorySchema = z.object({ state: wuwaInventoryStateSchema, updatedAt: z.iso.datetime().nullable() }).strict();
export function readWuwaInventory(value: unknown): WuwaInventory {
  return z.object({ inventory: wuwaInventorySchema }).strict().parse(value).inventory;
}
