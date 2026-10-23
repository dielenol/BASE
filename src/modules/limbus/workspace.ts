import { z } from "zod";

import { lunacyPlanSchema } from "@/modules/limbus/lunacy";

const idSchema = z.string().min(1).max(160).refine((value) => !/[\u0000-\u001f]/.test(value) && !["__proto__", "prototype", "constructor"].includes(value), "올바른 식별자가 필요합니다.");
const countSchema = z.number().int().min(0).max(1_000_000_000);
const tierSchema = z.number().int().min(1).max(4);
const levelSchema = z.number().int().min(1).max(100);
const uniqueIds = (values: string[]) => new Set(values).size === values.length;
const boundedRecord = <T extends z.ZodType>(value: T, max: number) => z.record(idSchema, value).refine((entries) => Object.keys(entries).length <= max, "항목이 너무 많습니다.");

export const limbusDeckSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(120),
  keyword: z.string().max(80),
  notes: z.string().max(10_000),
  members: z.array(z.object({
    sinnerId: z.number().int().min(1).max(12),
    identityId: idSchema.nullable(),
    egoIds: z.array(idSchema).max(7).refine(uniqueIds, "중복된 E.G.O가 있습니다."),
    active: z.boolean(),
  }).strict()).max(12).refine((members) => uniqueIds(members.map((member) => String(member.sinnerId))), "수감자는 한 번만 배치할 수 있습니다."),
  legacyRecordId: z.uuid().optional(),
  sourceCode: z.string().max(4_000).optional(),
}).strict();

export const limbusRunSchema = z.object({
  id: idSchema,
  deckId: idSchema.nullable(),
  difficulty: z.enum(["normal", "hard"]),
  floor: z.number().int().min(1).max(20),
  targetGiftIds: z.array(idSchema).max(300).refine(uniqueIds, "중복된 목표 기프트가 있습니다."),
  ownedGiftIds: z.array(idSchema).max(300).refine(uniqueIds, "중복된 보유 기프트가 있습니다."),
  floorPacks: boundedRecord(idSchema, 20),
  notes: z.string().max(10_000),
}).strict();

export const limbusGoalSchema = z.object({
  id: idSchema,
  kind: z.enum(["identity", "ego"]),
  targetId: idSchema,
  level: levelSchema,
  uptie: z.number().int().min(1).max(5),
}).strict();

export const limbusWorkspaceSchema = z.object({
  version: z.literal(1),
  ownedIdentities: boundedRecord(z.object({ level: levelSchema, uptie: tierSchema }).strict(), 2_000),
  ownedEgos: boundedRecord(z.object({ threadspin: z.number().int().min(1).max(5) }).strict(), 1_000),
  decks: z.array(limbusDeckSchema).max(50),
  run: limbusRunSchema.nullable(),
  resources: z.object({
    thread: countSchema,
    shards: boundedRecord(countSchema, 12),
    crates: countSchema,
    exp: countSchema,
    modules: countSchema,
    lunacy: countSchema,
    spinchains: countSchema,
  }).strict(),
  goals: z.array(limbusGoalSchema).max(100),
  lunacyPlan: lunacyPlanSchema.nullable().default(null),
  weekly: z.object({ weekKey: z.string().max(32), mirrorRuns: countSchema, threadRuns: countSchema }).strict(),
  selectedDeckId: idSchema.nullable(),
}).strict().superRefine((state, context) => {
  if (!uniqueIds(state.decks.map((deck) => deck.id))) context.addIssue({ code: "custom", path: ["decks"], message: "중복된 덱이 있습니다." });
  if (!uniqueIds(state.goals.map((goal) => goal.id))) context.addIssue({ code: "custom", path: ["goals"], message: "중복된 목표가 있습니다." });
  const deckIds = new Set(state.decks.map((deck) => deck.id));
  if (state.selectedDeckId !== null && !deckIds.has(state.selectedDeckId)) context.addIssue({ code: "custom", path: ["selectedDeckId"], message: "선택한 덱이 존재하지 않습니다." });
  if (state.run?.deckId && !deckIds.has(state.run.deckId)) context.addIssue({ code: "custom", path: ["run", "deckId"], message: "탐색 덱이 존재하지 않습니다." });
  if (JSON.stringify(state).length > 500_000) context.addIssue({ code: "custom", message: "작업 공간이 너무 큽니다. 메모나 덱을 줄여주세요." });
});

export const saveLimbusWorkspaceSchema = z.object({ state: limbusWorkspaceSchema, expectedUpdatedAt: z.iso.datetime().nullable() }).strict();

export type LimbusDeck = z.infer<typeof limbusDeckSchema>;
export type LimbusRun = z.infer<typeof limbusRunSchema>;
export type LimbusGoal = z.infer<typeof limbusGoalSchema>;
export type LimbusWorkspace = z.infer<typeof limbusWorkspaceSchema>;
export type LimbusWorkspaceSnapshot = { state: LimbusWorkspace; updatedAt: string | null };

export function createEmptyLimbusWorkspace(): LimbusWorkspace {
  return {
    version: 1, ownedIdentities: {}, ownedEgos: {}, decks: [], run: null,
    resources: { thread: 0, shards: {}, crates: 0, exp: 0, modules: 0, lunacy: 0, spinchains: 0 },
    goals: [], lunacyPlan: null, weekly: { weekKey: "", mirrorRuns: 0, threadRuns: 0 }, selectedDeckId: null,
  };
}
