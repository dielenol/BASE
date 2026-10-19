import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";
import { DEFAULT_PROJECT_ICON, PROJECT_ICON_NAMES } from "@/modules/tasks/project-icons";
import { recurrenceWeekdays } from "@/modules/tasks/recurrence-schedule";
import { isValidTimeZone } from "@/modules/settings/schemas";

export const taskStatuses = [
  "inbox",
  "active",
  "waiting",
  "someday",
  "done",
  "canceled",
] as const;

const taskObject = z.object({
    title: z.string().trim().min(1).max(240),
    notes: z.string().trim().max(20_000).optional().nullable(),
    status: z.enum(taskStatuses).default("inbox"),
    areaId: z.string().uuid().optional().nullable(),
    projectId: z.string().uuid().optional().nullable(),
    parentTaskId: z.string().uuid().optional().nullable(),
    plannedOn: dateKeySchema.optional().nullable(),
    dueOn: dateKeySchema.optional().nullable(),
    durationMinutes: z.number().int().min(5).max(24 * 60).optional().nullable(),
    waitingFor: z.string().trim().max(240).optional().nullable(),
    priority: z.number().int().min(0).max(4).default(0),
    tagIds: z.array(z.string().uuid()).max(20).default([]),
  });

export const createTaskSchema = taskObject.extend({
  clientRequestId: z.string().uuid().optional(),
}).superRefine((value, context) => {
    if (value.status === "waiting" && !value.waitingFor) {
      context.addIssue({
        code: "custom",
        path: ["waitingFor"],
        message: "대기 작업에는 기다리는 대상이나 조건이 필요합니다.",
      });
    }
  });

export const updateTaskSchema = taskObject.partial().extend({
  restore: z.boolean().optional(),
});

export const updateTaskRequestSchema = updateTaskSchema.extend({
  cascade: z.boolean().optional(),
});

export const taskListQuerySchema = z.object({
  view: z.enum(["inbox", "today", "upcoming", "waiting", "someday", "routines", "completed", "trash", "all"]).default("all"),
  projectId: z.string().uuid().optional(),
  tagId: z.string().uuid().optional(),
  upcomingBy: z.enum(["planned", "due", "either"]).default("either"),
  range: z.enum(["7", "30", "all"]).default("7"),
  sort: z.enum(["priority", "planned", "due", "created", "title", "completed"]).default("priority"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  query: z.string().trim().max(200).optional(),
  completedOn: dateKeySchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const projectBaseSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(10_000).optional().nullable(),
  areaId: z.string().uuid().optional().nullable(),
  dueOn: dateKeySchema.optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.enum(PROJECT_ICON_NAMES),
  reviewIntervalDays: z.number().int().min(1).max(365),
});

export const projectSchema = projectBaseSchema.extend({
  color: projectBaseSchema.shape.color.default("#2563eb"),
  icon: projectBaseSchema.shape.icon.default(DEFAULT_PROJECT_ICON),
  reviewIntervalDays: projectBaseSchema.shape.reviewIntervalDays.default(7),
});

export const updateProjectSchema = projectBaseSchema.partial().extend({
  status: z.enum(["active", "on_hold", "completed", "archived"]).optional(),
  reviewed: z.boolean().optional(),
  restore: z.boolean().optional(),
});

export const taskBulkUpdateSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  cascade: z.boolean().optional(),
  patch: z
    .object({
      status: z.enum(taskStatuses).optional(),
      projectId: z.string().uuid().optional().nullable(),
      areaId: z.string().uuid().optional().nullable(),
      plannedOn: dateKeySchema.optional().nullable(),
      dueOn: dateKeySchema.optional().nullable(),
    })
    .refine((value) => Object.keys(value).length > 0, "변경할 값을 선택해주세요."),
});

export const taskBulkDeleteSchema = taskBulkUpdateSchema.pick({ ids: true, cascade: true }).extend({
  stopRecurring: z.boolean().optional(),
});

export const taskReorderSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200).refine(
    (ids) => new Set(ids).size === ids.length,
    "중복되지 않은 작업 순서를 보내주세요.",
  ),
});

export const areaSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#7c3aed"),
});

export const tagSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#64748b"),
});

export const taskSeriesSchema = z
  .object({
    sourceTaskId: z.string().uuid(),
    frequency: z.enum(["daily", "weekly", "monthly"]),
    interval: z.number().int().min(1).max(52).optional(),
    weekdays: z.array(z.enum(recurrenceWeekdays)).max(7).refine(
      (weekdays) => new Set(weekdays).size === weekdays.length,
      "반복 요일은 중복해서 선택할 수 없습니다.",
    ).optional(),
    startsOn: dateKeySchema,
    endsOn: dateKeySchema.optional().nullable(),
    timeZone: z.string().trim().min(1).max(100).refine(isValidTimeZone).optional(),
  })
  .superRefine((value, context) => {
    if (value.frequency !== "weekly" && (value.weekdays?.length ?? 0) > 0) {
      context.addIssue({
        code: "custom",
        path: ["weekdays"],
        message: "요일 선택은 주간 반복에서만 사용할 수 있습니다.",
      });
    }
    if (value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "종료일은 시작일보다 빠를 수 없습니다.",
      });
    }
  });

export const updateTaskSeriesSchema = z
  .object({
    frequency: z.enum(["daily", "weekly", "monthly"]).optional(),
    interval: z.number().int().min(1).max(52).optional(),
    weekdays: z.array(z.enum(recurrenceWeekdays)).max(7).refine(
      (weekdays) => new Set(weekdays).size === weekdays.length,
      "반복 요일은 중복해서 선택할 수 없습니다.",
    ).optional(),
    startsOn: dateKeySchema.optional(),
    endsOn: dateKeySchema.optional().nullable(),
    timeZone: z.string().trim().min(1).max(100).refine(isValidTimeZone).optional(),
    isActive: z.boolean().optional(),
    refreshTemplateFromTaskId: z.string().uuid().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "변경할 반복 설정이 없습니다.")
  .superRefine((value, context) => {
    if (value.frequency && value.frequency !== "weekly" && (value.weekdays?.length ?? 0) > 0) {
      context.addIssue({
        code: "custom",
        path: ["weekdays"],
        message: "요일 선택은 주간 반복에서만 사용할 수 있습니다.",
      });
    }
    if (value.startsOn && value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "종료일은 시작일보다 빠를 수 없습니다.",
      });
    }
  });

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type CreateTaskSeriesInput = z.infer<typeof taskSeriesSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type UpdateTaskSeriesInput = z.infer<typeof updateTaskSeriesSchema>;
