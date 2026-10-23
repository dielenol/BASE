import { z } from "zod";

import type { FgoSummonPlanning } from "./summon-types";

export const fgoPlanDateSchema = z.string().regex(/^(20\d{2}|2100)-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "올바른 날짜를 선택하세요.");
const amount = z.number().int().nonnegative().max(1_000_000);
const id = z.string().uuid();
const title = z.string().trim().min(1).max(160);
const currency = { quartz: amount, tickets: amount, fragments: amount };
const income = z.object({
  id, title, date: fgoPlanDateSchema, frequency: z.enum(["once", "weekly", "monthly"]),
  until: fgoPlanDateSchema.nullable(), ...currency,
}).strict().refine((entry) => entry.until === null || entry.until >= entry.date, { message: "반복 종료일은 시작일 이후여야 합니다.", path: ["until"] });
const target = z.object({
  id, title, date: fgoPlanDateSchema, sourceId: z.string().max(100).nullable(), quartz: amount, tickets: amount,
  bonusProgress: z.number().int().min(0).max(9), pityProgress: z.number().int().min(0).max(329),
  ratePercent: z.number().finite().min(0).max(100), guarantee: z.boolean(),
}).strict();
const sourceUrl = z.union([z.literal(""), z.string().max(2000).url().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}, "출처는 HTTPS 링크를 입력하세요.")]);
const schedule = z.object({
  id, title, kind: z.enum(["event", "pickup"]), startDate: fgoPlanDateSchema, endDate: fgoPlanDateSchema,
  confidence: z.enum(["confirmed", "estimated"]), sourceUrl, note: z.string().max(1000),
}).strict().refine((entry) => entry.endDate >= entry.startDate, { message: "종료일은 시작일 이후여야 합니다.", path: ["endDate"] });

export const fgoSummonPlanningSchema: z.ZodType<FgoSummonPlanning> = z.object({
  wallet: z.object({ asOfDate: z.union([z.literal(""), fgoPlanDateSchema]), ...currency }).strict(),
  income: z.array(income).max(64), targets: z.array(target).max(64), schedules: z.array(schedule).max(128),
}).strict().superRefine((plan, context) => {
  for (const key of ["income", "targets", "schedules"] as const) {
    const seen = new Set<string>();
    plan[key].forEach((entry, index) => {
      if (seen.has(entry.id)) context.addIssue({ code: "custom", path: [key, index, "id"], message: "중복된 항목 ID입니다." });
      seen.add(entry.id);
    });
  }
});
