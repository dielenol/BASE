import { z } from "zod";
import type { FgoRegion } from "./types";

const number = (max: number) => z.number().int().min(0).max(max);
const text = z.string().max(64);
export const fgoProbabilityDraftSchema = z.object({
  source: z.enum(["manual", "JP"]),
  bannerId: z.string().max(300),
  variantIndex: z.string().regex(/^\d{1,3}$/),
  targetId: z.string().max(100),
  mode: z.enum(["ordinary", "daily", "guaranteed", "eleven"]),
  rateText: text,
  rarityRateText: text,
  servantRateText: text,
  slotOrder: z.enum(["ordinary-rarity-servant", "ordinary-servant-rarity", "rarity-ordinary-servant", "rarity-servant-ordinary", "servant-ordinary-rarity", "servant-rarity-ordinary"]),
  extraGuaranteedSlots: z.array(z.object({ id: z.string().min(1).max(64), rateText: text }).strict()).max(10).refine((slots) => new Set(slots.map((slot) => slot.id)).size === slots.length).default([]),
  values: z.object({ quartz: number(30_000), tickets: number(10_000), bonusProgress: number(9), pityProgress: number(329), paidQuartz: number(10_000), days: number(10_000), poolCount: number(1000), targetCount: number(1000), guaranteedDraws: number(5).default(1), cost: number(10_000), ordinaryDraws: number(10_000) }).strict(),
  pity: z.boolean(),
  rawInputs: z.record(z.string().max(160), z.object({ value: number(2_000_000_000), text }).strict()).refine((inputs) => Object.keys(inputs).length <= 200),
}).strict();

export type FgoProbabilityDraft = z.infer<typeof fgoProbabilityDraftSchema>;
export function createFgoProbabilityDraft(region: FgoRegion): FgoProbabilityDraft {
  return {
    source: region === "JP" ? "JP" : "manual", bannerId: "", variantIndex: "0", targetId: "", mode: "ordinary",
    rateText: "0.8", rarityRateText: "", servantRateText: "", slotOrder: "ordinary-rarity-servant", extraGuaranteedSlots: [], pity: false, rawInputs: {},
    values: { quartz: 300, tickets: 0, bonusProgress: 0, pityProgress: 0, paidQuartz: 15, days: 15, poolCount: 5, targetCount: 1, guaranteedDraws: 1, cost: 15, ordinaryDraws: 0 },
  };
}
