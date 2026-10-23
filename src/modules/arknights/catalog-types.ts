/** Immutable game identifiers are retained so saved plans survive catalog refreshes. */
export type ArknightsCost = Record<string, number>;
export type ArknightsProfession = "PIONEER" | "WARRIOR" | "TANK" | "SNIPER" | "CASTER" | "MEDIC" | "SUPPORT" | "SPECIAL";
export interface ArknightsOperator {
  id: string;
  name: string;
  englishName: string;
  rarity: number;
  profession: ArknightsProfession;
  position: "MELEE" | "RANGED";
  tags: string[];
  recruitable: boolean;
  avatar: string;
  /** Index is elite stage; promotionCost is the cost to enter this phase (E0 is empty). */
  phases: { maxLevel: number; promotionCost: ArknightsCost }[];
  /** Index 0 upgrades shared skill rank 1 to 2. */
  skillCosts: ArknightsCost[];
  skills: { id: string; name: string; masteryCosts: ArknightsCost[] }[];
  /** Costs are module unlock, level 2, level 3. Task/trust requirements are not materials. */
  modules: { id: string; name: string; type: string; costs: ArknightsCost[]; unlockLevel: number }[];
}
export interface ArknightsItem {
  id: string;
  name: string;
  rarity: number;
  type: string;
  icon: string;
  /** Inputs to produce one item. Shop exchanges and chip conversions are excluded. */
  recipe?: ArknightsCost;
  recipeLmd?: number;
  experience?: number;
}
export interface ArknightsStage {
  id: string;
  code: string;
  zone: string;
  apCost: number;
  stageType: string;
  availability: "permanent" | "scheduled";
  startAt: string | null;
  endAt: string | null;
  /** Observed Penguin Statistics samples, not a guaranteed drop rate. */
  drops: { itemId: string; quantity: number; times: number; start: number; end: number | null }[];
}
export interface ArknightsSource {
  id: string;
  url: string;
  revision: string;
  sourceUpdatedAt: string | null;
  license: string;
  note: string;
}
export interface ArknightsCatalog {
  schemaVersion: 1;
  server: "KR";
  fetchedAt: string;
  sourceUpdatedAt: string | null;
  sources: ArknightsSource[];
  operators: ArknightsOperator[];
  items: ArknightsItem[];
  recruitmentTags: { id: string; name: string }[];
  /** Each phase array index 0 is the cost of level 1→2. Max levels are indexed rarity−1. */
  level: { maxLevel: number[][]; experience: number[][]; lmd: number[][]; promotionLmd: number[][] };
  farming: { server: "KR"; fetchedAt: string; source: string; stages: ArknightsStage[] };
  /** Only dates present in the KR game snapshot; this is not a live schedule. */
  activities: { id: string; name: string; startAt: string; endAt: string }[];
  limitations: string[];
}
