import type { FgoItem, FgoRegion } from "./types";

export type FgoEventCurrency = FgoItem & { traits: number[]; kind?: "item" | "point" };
export type FgoEventShop = {
  id: number; name: string; detail: string; currencyId: number; unitCost: number;
  quantity: number; limit: number; rewardType: string; rewardIds: number[];
  rewardIcon: string | null; conditions: string[];
  /** commonConsume replaces the legacy single cost; every entry is paid together. */
  costs?: Array<{ currencyId: number; unitCost: number }>;
};
export type FgoEventQuest = {
  id: number; name: string; location: string; ap: number; recommendLevel: string;
  phases: number[]; openedAt: string; closedAt: string;
};
export type FgoEventData = {
  region: FgoRegion; id: number; name: string; startAt: string; endAt: string;
  currencies: FgoEventCurrency[]; shop: FgoEventShop[]; quests: FgoEventQuest[];
  sourceUrl: string; notice: string;
};
export type FgoQuestEnemy = {
  id: number; name: string; className: string; hp: number; atk: number; level: number;
  face: string; attribute: string | null; npRate: number | null; traits: Array<{ id: number; name: string }>;
};
export type FgoQuestDrop = {
  type: string; itemId: number; quantity: number; expectedStacks: number; samples: number;
};
export type FgoQuestData = {
  region: FgoRegion; sourceRegion: FgoRegion; id: number; phase: number; name: string;
  ap: number; recommendLevel: string; waves: Array<{ wave: number; enemies: FgoQuestEnemy[] }>;
  drops: FgoQuestDrop[]; sourceUrl: string; notice: string;
};
export type FgoEventCeBonus = {
  equipId: number; name: string; face: string; itemId: number; normal: number; maxLimitBreak: number;
  kind?: "flat" | "percent";
};
