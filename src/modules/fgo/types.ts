import { emptyFgoSummonPlanning, type FgoSummonPlanning } from "./summon-types";
import { emptyFgoCalculatorDrafts, type FgoCalculatorDrafts } from "./calculator-drafts";
import type { FgoTrainingData, FgoTrainingRow, FgoServantTraining, FgoEquipTraining } from "./training-types";

export const FGO_REGIONS = ["KR", "JP"] as const;
export type FgoRegion = (typeof FGO_REGIONS)[number];
export type FgoKind = "servant" | "equip";

export type FgoEntity = {
  id: number;
  collectionNo: number;
  name: string;
  kind: FgoKind;
  rarity: number;
  className: string;
  face: string;
  atkMax: number;
  hpMax: number;
};
export type FgoItem = { id: number; name: string; icon: string };
export type FgoCost = { items: Array<{ item: FgoItem; amount: number }>; qp: number };
export type FgoDetail = FgoEntity & {
  illustrations: Array<{ label: string; url: string }>;
  skills: Array<{ name: string; detail: string; icon: string }>;
  noblePhantasms: Array<{ name: string; detail: string; card: string }>;
  ascensionMaterials: Record<string, FgoCost>;
  skillMaterials: Record<string, FgoCost>;
  appendSkillMaterials: Record<string, FgoCost>;
  coin?: FgoItem;
  appendUnlockMaterials?: Record<string, FgoCost>;
  training?: FgoTrainingData;
};
export type FgoCatalog = { region: FgoRegion; fetchedAt: string; servants: FgoEntity[]; equips: FgoEntity[]; items: FgoItem[] };
export type FgoLevels = { ascension: number; skills: number[]; appendSkills: number[] };
export type FgoOwnedServant = { id: number; level: number; targetLevel?: number; training?: FgoServantTraining; npLevel: number; current: FgoLevels; target: FgoLevels };
export type FgoOwnedEquip = { id: number; level: number; targetLevel?: number; training?: FgoEquipTraining; copies: number; limitBreak: boolean };
export type FgoAccountData = { servants: FgoOwnedServant[]; equips: FgoOwnedEquip[]; inventory: Record<string, number>; qp: number; summonPlanning: FgoSummonPlanning; calculators: FgoCalculatorDrafts };
export type FgoAccount = { region: FgoRegion; updatedAt: string | null; data: FgoAccountData };
export type FgoMaterialNeed = { item: FgoItem; required: number; owned: number; missing: number };
export type FgoPlan = { materials: FgoMaterialNeed[]; qp: number; ownedQp: number; missingQp: number; incompleteIds: number[]; training?: FgoTrainingRow[]; estimatedQp?: number };
export type FgoFarmQuest = { id: number; name: string; location: string; ap: number; runs: number; drops: Record<string, number>; sourceUrl: string };
export type FgoFarmData = { region: FgoRegion; sourceRegion: FgoRegion; fetchedAt: string; quests: FgoFarmQuest[]; notice: string };

export function emptyFgoAccount(region: FgoRegion): FgoAccount {
  return { region, updatedAt: null, data: { servants: [], equips: [], inventory: {}, qp: 0, summonPlanning: emptyFgoSummonPlanning(), calculators: emptyFgoCalculatorDrafts() } };
}

export function newOwnedServant(id: number): FgoOwnedServant {
  return { id, level: 1, npLevel: 1, current: { ascension: 0, skills: [1, 1, 1], appendSkills: [0, 0, 0, 0, 0] }, target: { ascension: 0, skills: [1, 1, 1], appendSkills: [0, 0, 0, 0, 0] } };
}
