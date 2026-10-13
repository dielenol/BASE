import { describe, expect, it } from "vitest";
import { createGoalSchema, updateGoalSchema } from "./schemas";
import { createHabitSchema, updateHabitSchema } from "@/modules/habits/schemas";
const id = "850ea21c-7460-41c7-8442-aa6b80797dc0";
describe("growth input contracts", () => {
  it("does not implicitly complete a goal at 100%", () => {
    expect(createGoalSchema.parse({ title: "목표", progressPercent: 100 }).status).toBe("active");
    expect(updateGoalSchema.parse({ progressPercent: 100 })).toEqual({ progressPercent: 100 });
  });
  it("deduplicates project relations and rejects invalid dates and progress", () => {
    expect(createGoalSchema.parse({ title: "목표", projectIds: [id, id] }).projectIds).toEqual([id]);
    expect(createGoalSchema.safeParse({ title: "목표", dueOn: "2026-02-30" }).success).toBe(false);
    expect(updateGoalSchema.safeParse({ progressPercent: 101 }).success).toBe(false);
    expect(updateGoalSchema.safeParse({}).success).toBe(false);
  });
  it("only accepts 1–7 days and metadata fields for habit mutations", () => {
    expect(createHabitSchema.safeParse({ seriesId: id, targetDays: 8 }).success).toBe(false);
    expect(updateHabitSchema.safeParse({ targetDays: 0 }).success).toBe(false);
    expect(updateHabitSchema.safeParse({ status: "done" }).success).toBe(false);
    expect(updateHabitSchema.safeParse({ archived: true }).success).toBe(true);
  });
});
