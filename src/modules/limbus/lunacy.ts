import { z } from "zod";

const DAY = 86_400_000;
export const LIMBUS_EXTRACTION_COST = 130;
export const MAX_LUNACY_PLAN_DAYS = 365;
const dateSchema = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "유효한 날짜가 필요합니다.");
const amountSchema = z.number().int().min(0).max(1_000_000_000);

export const lunacyEntrySchema = z.object({
  id: z.string().min(1).max(160),
  name: z.string().trim().min(1, "일정 이름을 입력하세요.").max(120),
  kind: z.enum(["income", "expense"]),
  amount: amountSchema,
  frequency: z.enum(["once", "daily", "weekly"]),
  startDate: dateSchema,
  endDate: dateSchema.nullable(),
}).strict().refine((entry) => entry.endDate === null || entry.endDate >= entry.startDate, { path: ["endDate"], message: "반복 종료일은 시작일 이후여야 합니다." });

export const lunacyPlanSchema = z.object({
  startDate: dateSchema,
  targetDate: dateSchema,
  startingBalance: amountSchema,
  targetDraws: z.number().int().min(0).max(10_000),
  entries: z.array(lunacyEntrySchema).max(100),
}).strict().superRefine((plan, context) => {
  const days = (dateNumber(plan.targetDate) - dateNumber(plan.startDate)) / DAY + 1;
  if (!Number.isFinite(days) || days < 1 || days > MAX_LUNACY_PLAN_DAYS) context.addIssue({ code: "custom", path: ["targetDate"], message: "계획 기간은 시작일 포함 1~365일이어야 합니다." });
  if (new Set(plan.entries.map((entry) => entry.id)).size !== plan.entries.length) context.addIssue({ code: "custom", path: ["entries"], message: "중복된 수입·지출 항목이 있습니다." });
});

export type LunacyEntry = z.infer<typeof lunacyEntrySchema>;
export type LunacyPlan = z.infer<typeof lunacyPlanSchema>;
export type LunacyDay = { date: string; income: number; expense: number; balance: number; entryIds: string[] };

function dateNumber(date: string) { return Date.parse(`${date}T00:00:00Z`); }
export function addLunacyDays(date: string, days: number): string {
  return new Date(dateNumber(dateSchema.parse(date)) + days * DAY).toISOString().slice(0, 10);
}

export function createLunacyPlan(startDate: string, startingBalance = 0): LunacyPlan {
  return lunacyPlanSchema.parse({ startDate, targetDate: addLunacyDays(startDate, 29), startingBalance, targetDraws: 200, entries: [] });
}

/** Calendar days, inclusive at both ends; no browser time zone or DST arithmetic. */
export function forecastLunacy(input: LunacyPlan) {
  const plan = lunacyPlanSchema.parse(input);
  const days: LunacyDay[] = [];
  let balance = plan.startingBalance;
  let income = 0;
  let expense = 0;
  const entries = plan.entries.map((entry) => ({ ...entry, start: dateNumber(entry.startDate), end: entry.endDate ? dateNumber(entry.endDate) : Infinity }));
  for (let date = dateNumber(plan.startDate); date <= dateNumber(plan.targetDate); date += DAY) {
    const active = entries.filter((entry) => date >= entry.start && date <= entry.end && (entry.frequency === "daily" || (entry.frequency === "once" ? date === entry.start : (date - entry.start) % (7 * DAY) === 0)));
    const dailyIncome = active.filter((entry) => entry.kind === "income").reduce((total, entry) => total + entry.amount, 0);
    const dailyExpense = active.filter((entry) => entry.kind === "expense").reduce((total, entry) => total + entry.amount, 0);
    income += dailyIncome;
    expense += dailyExpense;
    balance += dailyIncome - dailyExpense;
    days.push({ date: new Date(date).toISOString().slice(0, 10), income: dailyIncome, expense: dailyExpense, balance, entryIds: active.map((entry) => entry.id) });
  }
  const targetCost = plan.targetDraws * LIMBUS_EXTRACTION_COST;
  return {
    days, income, expense, endingBalance: balance, targetCost,
    targetShortage: Math.max(0, targetCost - balance),
    afterTargetBalance: balance - targetCost,
    affordableDraws: Math.floor(Math.max(0, balance) / LIMBUS_EXTRACTION_COST),
    firstShortfall: days.find((day) => day.balance < 0)?.date ?? null,
  };
}
