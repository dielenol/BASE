import type { FgoEntity } from "./types";

export type FgoSummonProbabilityGroup = { isSvt: boolean; rarity: number; weight: number; ids: number[] };
export type FgoSummonBanner = {
  id: string; name: string; start: number | null; end: number | null; sourceUrl: string | null;
  servants: FgoEntity[]; equips: FgoEntity[];
  missingServants: number[]; missingEquips: number[];
  variants: Array<{ title: string; groups: FgoSummonProbabilityGroup[] }>;
};
export type FgoSummonBannerData = { sourceRegion: "JP"; fetchedAt: string; banners: FgoSummonBanner[]; sourceUrl: string };
export type FgoCopyDistribution = { exactly: number[]; atLeast: number[] };
export type FgoSummonPity = { enabled: boolean; progress: number };
export type FgoElevenSlotKind = "ordinary" | "rarity" | "servant";
/** User-specified probabilities and order; not a claim about the game's hidden implementation. */
export type FgoElevenSlotModel = {
  ordinaryRate: number;
  rarityRate: number;
  servantRate: number;
  order: readonly FgoElevenSlotKind[];
};
