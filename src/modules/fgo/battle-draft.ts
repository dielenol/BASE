import { z } from "zod";
import { emptyBattleBuffs, newBattleEnemy, FGO_BATTLE_ATTRIBUTES, FGO_BATTLE_CLASSES } from "./battle-types";

const integer = (max = 2_000_000_000) => z.number().int().min(0).max(max);
const rawInputs = z.record(z.string().max(160), z.object({ value: integer(2_147_483_647), text: z.string().max(64) }).strict()).refine((value) => Object.keys(value).length <= 400);
const enemy = z.object({ name: z.string().max(500), hp: integer(), className: z.string().refine((value) => FGO_BATTLE_CLASSES.includes(value as typeof FGO_BATTLE_CLASSES[number])), attribute: z.string().refine((value) => FGO_BATTLE_ATTRIBUTES.includes(value as typeof FGO_BATTLE_ATTRIBUTES[number])), npRate: integer(1000), breakBars: z.array(integer()).max(3).optional(), deathRate: z.number().min(0).max(1000).nullable().optional(), deathResist: integer(1000).optional(), deathImmune: z.boolean().optional(), conditionalNp: z.boolean().optional(), specialCount: integer(1000).optional(), guts: z.array(integer()).max(3).optional(), classAffinity: z.number().finite().min(0).max(10).optional() }).strict();
const buffs = z.object({ attack: integer(1000), defense: integer(1000), card: integer(1000), cardResist: integer(1000), npDamage: integer(1000), power: integer(1000), npGain: integer(1000), flatDamage: integer(1_000_000), deathSuccess: integer(1000).optional(), criticalDamage: integer(1000).optional() }).strict();
const skillUses = z.array(z.object({ skillId: integer(2_147_483_647), level: z.number().int().min(1).max(10), turn: z.number().int().min(1).max(3) }).strict()).max(9);
const effectSettings = { automaticEffects: z.boolean().optional(), ceLimit: z.union([z.literal(0), z.literal(4)]).optional(), skillUses: skillUses.optional(), hpPercent: integer(100).optional(), npCard: z.enum(["arts", "buster", "quick"]).optional() };
const replacement = z.object({ servantId: integer(2_147_483_647), equipId: integer(2_147_483_647), level: integer(120), ceLevel: integer(100), npLevel: z.number().int().min(1).max(5), npId: integer(2_147_483_647), fou: integer(2000), attackBonus: integer(100000), overcharge: z.number().int().min(1).max(5), initialGauge: integer(300), ...effectSettings }).strict();
export const fgoBattleDraftSchema = z.object({
  mode: z.enum(["damage", "three"]), search: z.string().max(200), ceSearch: z.string().max(200), servantId: integer(2_147_483_647), equipId: integer(2_147_483_647),
  level: integer(120), ceLevel: integer(100), npLevel: z.number().int().min(1).max(5), npId: integer(2_147_483_647), fou: integer(2000), attackBonus: integer(100000), overcharge: z.number().int().min(1).max(5), initialGauge: integer(300),
  turns: z.array(z.object({ enemies: z.array(enemy).min(1).max(3), charge: integer(300), afterCharge: integer(300), buffs, target: integer(2), attacker: integer(1).optional(), actions: z.array(z.object({ kind: z.enum(["np", "arts", "buster", "quick"]), target: integer(2), critical: z.boolean() }).strict()).min(1).max(3).optional() }).strict()).length(3),
  ...effectSettings, replacement: replacement.nullable().optional(),
  questId: integer(2_147_483_647), phase: integer(100), rawInputs,
}).strict();
export type FgoBattleDraft = z.infer<typeof fgoBattleDraftSchema>;
export const createFgoBattleDraft = (servantId = 0): FgoBattleDraft => ({
  mode: "damage", search: "", ceSearch: "", servantId, equipId: 0, level: 90, ceLevel: 1, npLevel: 1, npId: 0, fou: 1000, attackBonus: 0, overcharge: 1, initialGauge: 100, automaticEffects: true, ceLimit: 0, skillUses: [],
  turns: Array.from({ length: 3 }, () => ({ enemies: [newBattleEnemy(), newBattleEnemy(), newBattleEnemy()].map((value) => ({ ...value, className: "saber" as const, attribute: "earth" as const })), charge: 0, afterCharge: 0, buffs: emptyBattleBuffs(), target: 0 })), questId: 0, phase: 1, rawInputs: {},
});
