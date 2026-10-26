import { z } from "zod";

const boundedRecord = <T extends z.ZodType>(schema: T, limit: number) => z.record(z.string().min(1).max(160), schema).superRefine((value, context) => {
  if (Object.keys(value).length > limit) context.addIssue({ code: "custom", message: `최대 ${limit}개까지 저장할 수 있어요.` });
});
const numberInput = z.object({ value: z.number().int().min(0).max(2_147_483_647), text: z.string().max(64) }).strict();
const rawInputs = boundedRecord(numberInput, 2000);
const quantity = z.number().int().min(0).max(2_000_000_000);
const eventPlanSchema = z.object({
  purchases: boundedRecord(quantity, 1000),
  owned: boundedRecord(quantity, 1000),
  bonuses: boundedRecord(z.number().int().min(0).max(1000), 1000),
  percentageBonuses: boundedRecord(z.number().int().min(0).max(10000), 1000).default({}),
  pointTargets: boundedRecord(quantity, 1000).default({}),
  pointBase: boundedRecord(quantity, 1000).default({}),
  apDiscount: z.number().int().min(0).max(100).default(0),
  effectiveAp: z.number().int().min(0).max(1000).nullable().default(null),
  questKey: z.string().max(160),
  currentAp: quantity,
  hours: z.number().int().min(0).max(87600),
  maxAp: z.number().int().min(0).max(1000),
  search: z.string().max(64),
  ceSearch: z.string().max(64),
  equipId: z.number().int().min(0).max(2_147_483_647),
  copies: z.number().int().min(0).max(6),
  limitBreak: z.enum(["normal", "mlb"]),
  rawInputs,
}).strict();

export const fgoEventDraftSchema = z.object({
  eventId: z.number().int().min(0).max(2_147_483_647),
  draftId: z.number().int().min(0).max(2_147_483_647),
  rawInputs,
  plans: boundedRecord(eventPlanSchema, 100),
}).strict();
export type FgoEventDraft = z.infer<typeof fgoEventDraftSchema>;
export type FgoEventPlanDraft = z.infer<typeof eventPlanSchema>;
export const createFgoEventDraft = (): FgoEventDraft => ({ eventId: 0, draftId: 0, rawInputs: {}, plans: {} });
export const createFgoEventPlanDraft = (hours: number): FgoEventPlanDraft => ({
  purchases: {}, owned: {}, bonuses: {}, percentageBonuses: {}, pointTargets: {}, pointBase: {}, apDiscount: 0, effectiveAp: null,
  questKey: "none", currentAp: 0, hours, maxAp: 140,
  search: "", ceSearch: "", equipId: 0, copies: 1, limitBreak: "normal", rawInputs: {},
});
