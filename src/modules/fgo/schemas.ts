import { z } from "zod";

import { FGO_REGIONS, type FgoAccountData } from "@/modules/fgo/types";
import { emptyFgoSummonPlanning } from "@/modules/fgo/summon-types";
import { fgoSummonPlanningSchema } from "@/modules/fgo/summon-schemas";
import { emptyFgoCalculatorDrafts, fgoCalculatorDraftsSchema } from "./calculator-drafts";

export const FGO_ACCOUNT_MAX_BYTES = 2 * 1024 * 1024;
const MAX_VALUE = 2_000_000_000;
const idSchema = z.number().int().min(1).max(MAX_VALUE);
const amountSchema = z.number().int().min(0).max(MAX_VALUE);
export const fgoRegionSchema = z.enum(FGO_REGIONS);

const levelsSchema = z.object({
  ascension: z.number().int().min(0).max(4),
  skills: z.array(z.number().int().min(1).max(10)).length(3),
  appendSkills: z.array(z.number().int().min(0).max(10)).length(5),
}).strict();

const servantSchema = z.object({
  id: idSchema,
  level: z.number().int().min(1).max(120),
  targetLevel: z.number().int().min(1).max(120).optional(),
  training: z.object({ expProgress: amountSchema, grails: z.number().int().min(0).max(20), cardRarity: z.union([z.literal(4), z.literal(5)]), sameClass: z.boolean(), batchSize: z.number().int().min(1).max(20) }).strict().optional(),
  npLevel: z.number().int().min(1).max(5),
  current: levelsSchema,
  target: levelsSchema,
}).strict().superRefine(({ current, target, level, targetLevel }, context) => {
  if (targetLevel !== undefined && targetLevel < level) context.addIssue({ code: "custom", path: ["targetLevel"], message: "목표 레벨은 현재 레벨 이상이어야 합니다." });
  if (target.ascension < current.ascension) context.addIssue({ code: "custom", path: ["target", "ascension"], message: "목표 영기재림은 현재 단계 이상이어야 합니다." });
  for (const key of ["skills", "appendSkills"] as const) {
    target[key].forEach((value, index) => {
      if (value < current[key][index]) context.addIssue({ code: "custom", path: ["target", key, index], message: "목표 레벨은 현재 레벨 이상이어야 합니다." });
    });
  }
});

const equipSchema = z.object({
  id: idSchema,
  level: z.number().int().min(1).max(100),
  targetLevel: z.number().int().min(1).max(100).optional(),
  training: z.object({ expProgress: amountSchema, limitBreakCount: z.number().int().min(0).max(4), materialExp: z.number().int().min(1).max(MAX_VALUE), qpPerFeed: amountSchema.nullable() }).strict().optional(),
  copies: z.number().int().min(1).max(999),
  limitBreak: z.boolean(),
}).strict().superRefine(({ level, targetLevel, training, limitBreak }, context) => {
  if (targetLevel !== undefined && targetLevel < level) context.addIssue({ code: "custom", path: ["targetLevel"], message: "목표 레벨은 현재 레벨 이상이어야 합니다." });
  if (training && (training.limitBreakCount === 4) !== limitBreak) context.addIssue({ code: "custom", path: ["training", "limitBreakCount"], message: "해방 횟수와 최대 해방 상태가 일치해야 합니다." });
});

const itemIdSchema = z.string().regex(/^[1-9]\d{0,9}$/).refine((value) => Number(value) <= MAX_VALUE, "유효한 아이템 ID를 입력하세요.");
const inventorySchema = z.preprocess((value, context) => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length > 5_000) context.addIssue({ code: "custom", message: "아이템 종류가 너무 많습니다." });
    // Validate original keys before the record parser discards unsafe property names.
    if (keys.some((key) => !itemIdSchema.safeParse(key).success)) context.addIssue({ code: "custom", message: "유효한 아이템 ID를 입력하세요." });
  }
  return value;
}, z.record(itemIdSchema, amountSchema));

export const fgoAccountDataSchema: z.ZodType<FgoAccountData> = z.object({
  servants: z.array(servantSchema).max(3_000),
  equips: z.array(equipSchema).max(5_000),
  inventory: inventorySchema,
  qp: amountSchema,
  summonPlanning: fgoSummonPlanningSchema.default(emptyFgoSummonPlanning),
  calculators: fgoCalculatorDraftsSchema.default(emptyFgoCalculatorDrafts),
}).strict().superRefine((data, context) => {
  for (const key of ["servants", "equips"] as const) {
    const seen = new Set<number>();
    data[key].forEach(({ id }, index) => {
      if (seen.has(id)) context.addIssue({ code: "custom", path: [key, index, "id"], message: "중복된 ID입니다." });
      seen.add(id);
    });
  }
});

export const saveFgoAccountSchema = z.object({
  data: fgoAccountDataSchema,
  expectedUpdatedAt: z.iso.datetime().nullable(),
}).strict();
