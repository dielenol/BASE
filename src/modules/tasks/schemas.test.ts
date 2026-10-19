import { describe, expect, it } from "vitest";

import {
  projectSchema,
  taskBulkDeleteSchema,
  taskBulkUpdateSchema,
  taskListQuerySchema,
  taskSeriesSchema,
  updateProjectSchema,
  updateTaskRequestSchema,
  updateTaskSeriesSchema,
} from "@/modules/tasks/schemas";

const sourceTaskId = "00000000-0000-4000-8000-000000000001";

describe("project schemas", () => {
  it("applies defaults only when creating a project", () => {
    expect(projectSchema.parse({ name: "테스트 프로젝트" })).toEqual({
      name: "테스트 프로젝트",
      color: "#2563eb",
      icon: "folder",
      reviewIntervalDays: 7,
    });
    expect(updateProjectSchema.parse({ reviewed: true })).toEqual({ reviewed: true });
    expect(updateProjectSchema.parse({ status: "on_hold" })).toEqual({ status: "on_hold" });
    expect(updateProjectSchema.safeParse({ icon: "unknown" }).success).toBe(false);
  });
});

describe("task recurrence schemas", () => {
  it("accepts a biweekly schedule with selected weekdays", () => {
    expect(taskSeriesSchema.parse({
      sourceTaskId,
      frequency: "weekly",
      interval: 2,
      weekdays: ["MO", "WE"],
      startsOn: "2026-07-22",
      timeZone: "Asia/Seoul",
    })).toMatchObject({
      interval: 2,
      weekdays: ["MO", "WE"],
    });
  });

  it("rejects weekday selection outside weekly schedules", () => {
    expect(() => taskSeriesSchema.parse({
      sourceTaskId,
      frequency: "daily",
      weekdays: ["MO"],
      startsOn: "2026-07-22",
    })).toThrow("요일 선택은 주간 반복에서만 사용할 수 있습니다.");
  });

  it("rejects duplicate weekdays and intervals outside the supported range", () => {
    expect(updateTaskSeriesSchema.safeParse({
      interval: 53,
      weekdays: ["MO", "MO"],
    }).success).toBe(false);
  });
});

describe("task list query schema", () => {
  it("accepts completed history with an optional completion date", () => {
    expect(taskListQuerySchema.parse({
      view: "completed",
      completedOn: "2026-07-23",
    })).toMatchObject({
      view: "completed",
      completedOn: "2026-07-23",
    });
  });
});

describe("task bulk delete schema", () => {
  it("accepts one or more task ids and rejects an empty selection", () => {
    expect(taskBulkDeleteSchema.parse({ ids: [sourceTaskId] }))
      .toEqual({ ids: [sourceTaskId] });
    expect(taskBulkDeleteSchema.safeParse({ ids: [] }).success).toBe(false);
  });

  it("accepts explicit cascade confirmation for single and bulk mutations", () => {
    expect(updateTaskRequestSchema.parse({ status: "done", cascade: true }))
      .toMatchObject({ status: "done", cascade: true });
    expect(updateTaskRequestSchema.parse({ status: "active", cascade: false }))
      .toMatchObject({ status: "active", cascade: false });
    expect(taskBulkUpdateSchema.parse({
      ids: [sourceTaskId],
      cascade: true,
      patch: { status: "done" },
    })).toMatchObject({ cascade: true });
    expect(taskBulkDeleteSchema.parse({ ids: [sourceTaskId], cascade: true }))
      .toEqual({ ids: [sourceTaskId], cascade: true });
  });

  it("only stops recurrence when bulk deletion explicitly requests it", () => {
    expect(taskBulkDeleteSchema.parse({ ids: [sourceTaskId], stopRecurring: true }))
      .toEqual({ ids: [sourceTaskId], stopRecurring: true });
    expect(taskBulkDeleteSchema.parse({ ids: [sourceTaskId], stopRecurring: false }))
      .toEqual({ ids: [sourceTaskId], stopRecurring: false });
    expect(taskBulkDeleteSchema.safeParse({ ids: [sourceTaskId], stopRecurring: "true" }).success)
      .toBe(false);
  });
});
