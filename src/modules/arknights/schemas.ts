import { z } from "zod";

import type { ArknightsAccountState, FuturePlan, OperatorProgress, TrainingGoal } from "@/modules/arknights/state";

const identifier = z.string().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
const catalogIdentifier = z.string().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9_\[\]-]*$/);
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

function boundedRecord<T extends z.ZodType>(value: T, maximum: number, keySchema = identifier) {
  return z.preprocess((input, context) => {
    if (input && typeof input === "object" && !Array.isArray(input)) {
      const keys = Object.keys(input);
      if (keys.length > maximum) context.addIssue({ code: "custom", message: "항목 수가 너무 많습니다." });
      // Check raw keys before Zod's prototype-pollution protection omits __proto__.
      if (keys.some((key) => !keySchema.safeParse(key).success)) {
        context.addIssue({ code: "custom", message: "올바르지 않은 항목 ID가 있습니다." });
      }
    }
    return input;
  }, z.record(keySchema, value));
}

export const operatorProgressSchema: z.ZodType<OperatorProgress> = z.object({
  elite: amount,
  level: amount,
  skillLevel: amount,
  masteries: boundedRecord(amount, 32, catalogIdentifier),
  modules: boundedRecord(amount, 32),
  potential: amount,
}).strict();

export const trainingGoalSchema: z.ZodType<TrainingGoal> = z.object({
  id: identifier,
  operatorId: identifier,
  target: operatorProgressSchema,
  priority: amount,
}).strict();

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, "올바른 날짜를 입력하세요.");

export const futurePlanSchema: z.ZodType<FuturePlan> = z.object({
  id: identifier,
  kind: z.enum(["banner", "skin"]),
  title: z.string().trim().min(1).max(200),
  date: calendarDate,
  certainty: z.enum(["confirmed", "estimated"]),
  pulls: amount,
  primeCost: amount,
  operatorId: identifier.optional(),
}).strict();

export const arknightsAccountStateSchema: z.ZodType<ArknightsAccountState> = z.object({
  version: z.literal(1),
  server: z.literal("KR"),
  roster: boundedRecord(operatorProgressSchema, 600),
  inventory: boundedRecord(amount, 2000),
  goals: z.array(trainingGoalSchema).max(600),
  budget: z.object({
    orundum: amount,
    originium: amount,
    tickets: amount,
    dailyOrundum: amount,
    weeklyOrundum: amount,
    monthlyCard: z.boolean(),
  }).strict(),
  plans: z.array(futurePlanSchema).max(200),
  farm: z.object({ strategy: z.enum(["now", "wait"]), sanityBudget: amount }).strict(),
  dismissedLegacyRecords: z.array(identifier).max(600),
}).strict().superRefine((state, context) => {
  for (const key of ["goals", "plans"] as const) {
    if (new Set(state[key].map((entry) => entry.id)).size !== state[key].length) {
      context.addIssue({ code: "custom", path: [key], message: "중복된 항목 ID가 있습니다." });
    }
  }
});

/** Write limits keep projections and material arithmetic within useful, safe ranges.
 * Reads retain the versioned structural contract so catalog updates cannot hide saved data.
 */
export const arknightsAccountWriteStateSchema = arknightsAccountStateSchema.superRefine((state, context) => {
  function limit(value: number, maximum: number, path: (string | number)[]) {
    if (value > maximum) context.addIssue({ code: "custom", path, message: `최대 ${maximum.toLocaleString("ko-KR")}까지 입력하세요.` });
  }
  for (const [id, value] of Object.entries(state.inventory)) limit(value, 1_000_000_000, ["inventory", id]);
  for (const [key, value] of Object.entries(state.budget)) {
    if (typeof value === "number") limit(value, key === "orundum" ? 1_000_000_000 : 1_000_000, ["budget", key]);
  }
  state.plans.forEach((plan, index) => {
    limit(plan.pulls, 1_000_000, ["plans", index, "pulls"]);
    limit(plan.primeCost, 1_000_000, ["plans", index, "primeCost"]);
  });
  state.goals.forEach((goal, index) => limit(goal.priority, 1_000_000, ["goals", index, "priority"]));
  limit(state.farm.sanityBudget, 1_000_000, ["farm", "sanityBudget"]);
});

export const updateArknightsAccountSchema = z.object({
  state: arknightsAccountWriteStateSchema,
  expectedUpdatedAt: z.iso.datetime().nullable(),
}).strict();
