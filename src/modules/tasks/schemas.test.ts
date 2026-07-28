import { describe, expect, it } from "vitest";

import {
  taskBulkDeleteSchema,
  taskListQuerySchema,
  taskSeriesSchema,
  updateTaskSeriesSchema,
} from "@/modules/tasks/schemas";

const sourceTaskId = "00000000-0000-4000-8000-000000000001";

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
});
