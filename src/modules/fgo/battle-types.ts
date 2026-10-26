import type { FgoRegion } from "./types";
import { FGO_BATTLE_CLASS_NAMES } from "./battle-class-data";

export const FGO_BATTLE_CLASSES = FGO_BATTLE_CLASS_NAMES;
export const FGO_BATTLE_ATTRIBUTES = ["human", "sky", "earth", "star", "beast"] as const;
export type FgoBattleCard = "arts" | "buster" | "quick";
export type FgoBattleEnemy = { name: string; hp: number; className: string; attribute: string; npRate: number; breakBars?: number[]; deathRate?: number | null; deathResist?: number; deathImmune?: boolean; conditionalNp?: boolean; specialCount?: number; guts?: number[]; classAffinity?: number };
export type FgoBattleBuffs = { attack: number; defense: number; card: number; cardResist: number; npDamage: number; power: number; npGain: number; flatDamage: number; deathSuccess?: number; criticalDamage?: number };
export type FgoBattleEffect = {
  id: string; label: string; kind: keyof FgoBattleBuffs | "charge" | "regeneration";
  target: "self" | "ally" | "party"; card?: FgoBattleCard | "extra";
  values: number[][]; turns: number[][]; timing?: "before" | "after";
};
export type FgoBattleSkill = { id: number; name: string; slot: number; source: "skill" | "passive" | "equip"; limitCount?: number; levels: number; cooldown: number[]; effects: FgoBattleEffect[]; warnings: string[] };
export type FgoBattleSkillUse = { skillId: number; level: number; turn: number };
export type FgoBattleAction = { kind: "np" | FgoBattleCard; target: number; critical: boolean };
export type FgoBattleNp = {
  id: number; name: string; card: "arts" | "buster" | "quick"; target: "all" | "single";
  multipliers: number[][]; distribution: number[]; npGain: number[];
  supported: boolean; warnings: string[];
  ignoresDefense?: boolean;
  specialDamage?: { trait: number; multipliers: number[][]; condition?: string };
  hpScaling?: { direction: "low" | "high"; additions: number[][] };
  traitCount?: { target: number; traits: number[]; bases: number[][]; increments: number[][]; maxCount: number };
  effects?: FgoBattleEffect[];
  effectWarnings?: string[];
  instantDeath?: { timing: "before" | "after"; rates: number[][]; ignoresDeathRate: boolean };
};
export type FgoBattleData = {
  region: FgoRegion; servant: { id: number; name: string; className: string; attribute: string; atkGrowth: number[]; noblePhantasms: FgoBattleNp[]; skills?: FgoBattleSkill[]; cards?: FgoBattleCard[]; commandCards?: Partial<Record<FgoBattleCard | "extra", { distribution: number[]; npGain: number[] }>> };
  equip: { id: number; name: string; atkGrowth: number[]; skills?: FgoBattleSkill[] } | null; sourceUrl: string;
};
export type FgoBattleSetup = { data: FgoBattleData; npId: number; level: number; npLevel: number; fou: number; ceLevel: number; attackBonus: number; overcharge: number; automaticEffects?: boolean; ceLimit?: 0 | 4; skillUses?: FgoBattleSkillUse[]; hpPercent?: number; npCard?: FgoBattleCard; turn?: number };
export type FgoBattleTurn = { enemies: FgoBattleEnemy[]; charge: number; afterCharge: number; buffs: FgoBattleBuffs; target: number; actions?: FgoBattleAction[]; attacker?: number };
export type FgoBattleEnemyResult = { name: string; damage: number; remainingHp: number; killed: boolean; refund: number; hits: number[]; overkillHits: number; refundMax?: number; instantDeathChance?: number | null; clearChance?: number | null; breakTriggered?: boolean; remainingBars?: number; nextBarHp?: number; gutsTriggered?: boolean; remainingGuts?: number; nextGutsHp?: number; refundHits?: number[] };
export type FgoBattleTurnResult = { turn: number; gaugeBefore: number; gaugeAfter: number; fired: boolean; cleared: boolean; refund: number; enemies: FgoBattleEnemyResult[]; reason: string; attackerName?: string; actions?: Array<{ kind: string; target: number; damage: number; refund: number; gaugeAfter: number }> };
export const emptyBattleBuffs = (): FgoBattleBuffs => ({ attack: 0, defense: 0, card: 0, cardResist: 0, npDamage: 0, power: 0, npGain: 0, flatDamage: 0, deathSuccess: 0 });
export const newBattleEnemy = (): FgoBattleEnemy => ({ name: "적", hp: 100000, className: "saber", attribute: "earth", npRate: 100, breakBars: [], deathRate: null, deathResist: 0, deathImmune: false, conditionalNp: false });
