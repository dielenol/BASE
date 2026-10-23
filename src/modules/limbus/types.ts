export const LIMBUS_SINS = ["wrath", "lust", "sloth", "gluttony", "gloom", "pride", "envy"] as const;
export type LimbusSin = (typeof LIMBUS_SINS)[number];

export type LimbusSkill = {
  id: string;
  name: string;
  sin?: LimbusSin;
  attackType?: string;
  basePower: number;
  coinPower: number;
  coins: number;
  description: string;
  tier?: number;
  count?: number;
  uptie?: number;
  attackWeight?: number;
  levelCorrection?: number;
  defenseType?: string;
  coinTypes?: string[];
  noClash?: boolean;
  sanityCost?: number;
  effectsLocalization?: "ko" | "en";
};

type CatalogEntry = {
  id: string;
  name: string;
  nameEn: string;
  image: string;
  localization: "ko" | "en";
};

export type LimbusIdentityStage = {
  stage: number;
  skills: LimbusSkill[];
  passive: string;
  supportPassive: string;
  hp: { base: number; level: number };
  speed: number[];
  resistances: Record<string, number>;
  defenseCorrection: number;
  staggerThresholds: number[];
};

export type LimbusEgoStage = {
  stage: number;
  resistances?: Partial<Record<LimbusSin, number>>;
  awakeningSkills: LimbusSkill[];
  corrosionSkills: LimbusSkill[];
  passive: string;
  resourceCost: Partial<Record<LimbusSin, number>>;
  sanityCost: number;
};

export type LimbusIdentity = CatalogEntry & {
  stages?: LimbusIdentityStage[];
  sinnerId: number;
  rarity: number;
  season: string;
  keywords: string[];
  skills: LimbusSkill[];
  passive: string;
  supportPassive: string;
  releaseDate?: string;
  hp?: { base: number; level: number };
  speed?: number[];
  tags?: string[];
  maxUptie?: number;
};

export type LimbusEgo = CatalogEntry & {
  stages?: LimbusEgoStage[];
  sinnerId: number;
  rank: string;
  keywords: string[];
  resourceCost: Partial<Record<LimbusSin, number>>;
  sanityCost: number;
  awakening: LimbusSkill;
  corrosion?: LimbusSkill;
  passive: string;
  releaseDate?: string;
  maxThreadspin?: number;
};

export type LimbusRecipeIngredient = string | { count: number; options: string[] };
export type LimbusGift = CatalogEntry & {
  tier: number;
  tierLabel?: string;
  keywords: string[];
  description: string;
  upgrades: string[];
  recipes: LimbusRecipeIngredient[][];
  themePackIds: string[];
  price?: number;
};

export type LimbusThemePack = {
  id: string;
  name: string;
  nameEn?: string;
  image?: string;
  floors: number[];
  giftIds: string[];
  difficulty?: string;
};

export type LimbusChoiceEvent = {
  id: string;
  name: string;
  nameEn?: string;
  image?: string;
  description: string;
  choices: { label: string; result: string }[];
};

export type LimbusGrowthData = {
  levelCap: number;
  xp: { level: number; required: number; cumulative: number }[];
  uptie: Record<string, { thread: number; shard: number; spinchain: number }[]>;
  xpLux: { level: number; experience: number; skipExperience: number; modules: number }[];
  threadLux: { level: number; thread: number; bonusThread: number; skipThread: number; modules: number }[];
  sourceNote: string;
};

export type LimbusCatalog = {
  metadata: {
    version: string;
    updatedAt: string;
    importedAt: string;
    sources: { name: string; url: string; revision?: string }[];
    localizationNote?: string;
  };
  identities: LimbusIdentity[];
  egos: LimbusEgo[];
  gifts: LimbusGift[];
  themePacks: LimbusThemePack[];
  choiceEvents: LimbusChoiceEvent[];
  growth: LimbusGrowthData;
};

export const LIMBUS_SINNERS = ["이상", "파우스트", "돈키호테", "료슈", "뫼르소", "홍루", "히스클리프", "이스마엘", "로쟈", "싱클레어", "오티스", "그레고르"] as const;
export const SIN_LABELS: Record<LimbusSin, string> = { wrath: "분노", lust: "색욕", sloth: "나태", gluttony: "탐식", gloom: "우울", pride: "오만", envy: "질투" };
export const KEYWORD_LABELS: Record<string, string> = { Burn: "화상", Bleed: "출혈", Tremor: "진동", Rupture: "파열", Sinking: "침잠", Poise: "호흡", Charge: "충전", Keywordless: "범용", Blunt: "타격", Pierce: "관통", Slash: "참격" };

export function sinnerName(id: number) { return LIMBUS_SINNERS[id - 1] ?? `수감자 ${id}`; }
export function keywordName(keyword: string) { return KEYWORD_LABELS[keyword] ?? keyword; }
