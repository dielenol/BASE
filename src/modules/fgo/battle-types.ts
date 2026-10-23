import type { FgoRegion } from "./types";

export const FGO_BATTLE_CLASSES = ["saber", "archer", "lancer", "rider", "caster", "assassin", "berserker", "ruler", "avenger", "moonCancer", "alterEgo", "foreigner", "pretender", "shielder"] as const;
export const FGO_BATTLE_ATTRIBUTES = ["human", "sky", "earth", "star", "beast"] as const;
export type FgoBattleEnemy = { name: string; hp: number; className: string; attribute: string; npRate: number; breakBars?: number[]; deathRate?: number | null; deathResist?: number; deathImmune?: boolean; conditionalNp?: boolean };
export type FgoBattleBuffs = { attack: number; defense: number; card: number; cardResist: number; npDamage: number; power: number; npGain: number; flatDamage: number; deathSuccess?: number };
export type FgoBattleNp = {
  id: number; name: string; card: "arts" | "buster" | "quick"; target: "all" | "single";
  multipliers: number[][]; distribution: number[]; npGain: number[];
  supported: boolean; warnings: string[];
  ignoresDefense?: boolean;
  specialDamage?: { trait: number; multipliers: number[][] };
  instantDeath?: { timing: "before" | "after"; rates: number[][]; ignoresDeathRate: boolean };
};
export type FgoBattleData = {
  region: FgoRegion; servant: { id: number; name: string; className: string; attribute: string; atkGrowth: number[]; noblePhantasms: FgoBattleNp[] };
  equip: { id: number; name: string; atkGrowth: number[] } | null; sourceUrl: string;
};
export type FgoBattleSetup = { data: FgoBattleData; npId: number; level: number; npLevel: number; fou: number; ceLevel: number; attackBonus: number; overcharge: number };
export type FgoBattleTurn = { enemies: FgoBattleEnemy[]; charge: number; afterCharge: number; buffs: FgoBattleBuffs; target: number };
export type FgoBattleEnemyResult = { name: string; damage: number; remainingHp: number; killed: boolean; refund: number; hits: number[]; overkillHits: number; refundMax?: number; instantDeathChance?: number | null; clearChance?: number | null; breakTriggered?: boolean; remainingBars?: number; nextBarHp?: number };
export type FgoBattleTurnResult = { turn: number; gaugeBefore: number; gaugeAfter: number; fired: boolean; cleared: boolean; refund: number; enemies: FgoBattleEnemyResult[]; reason: string };
export const emptyBattleBuffs = (): FgoBattleBuffs => ({ attack: 0, defense: 0, card: 0, cardResist: 0, npDamage: 0, power: 0, npGain: 0, flatDamage: 0, deathSuccess: 0 });
export const newBattleEnemy = (): FgoBattleEnemy => ({ name: "적", hp: 100000, className: "saber", attribute: "earth", npRate: 100, breakBars: [], deathRate: null, deathResist: 0, deathImmune: false, conditionalNp: false });
