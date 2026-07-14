import { rrulestr } from "rrule";
import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";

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

export const createTaskSchema = taskObject.superRefine((value, context) => {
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

export const taskListQuerySchema = z.object({
  view: z.enum(["inbox", "today", "upcoming", "waiting", "someday", "trash", "all"]).default("all"),
  projectId: z.string().uuid().optional(),
  query: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const projectSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(10_000).optional().nullable(),
  areaId: z.string().uuid().optional().nullable(),
  dueOn: dateKeySchema.optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  reviewIntervalDays: z.number().int().min(1).max(365).default(7),
});

export const updateProjectSchema = projectSchema.partial().extend({
  status: z.enum(["active", "on_hold", "completed", "archived"]).optional(),
  reviewed: z.boolean().optional(),
  restore: z.boolean().optional(),
});

export const taskBulkUpdateSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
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

const taskSeriesTemplate = taskObject
  .omit({ title: true, tagIds: true, plannedOn: true, dueOn: true, parentTaskId: true })
  .partial()
  .extend({ status: z.enum(["inbox", "active", "waiting", "someday"]).optional() })
  .superRefine((value, context) => {
    if (value.status === "waiting" && !value.waitingFor?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["waitingFor"],
        message: "대기 반복 작업에는 기다리는 대상이나 조건이 필요합니다.",
      });
    }
  });

export const taskSeriesSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    rrule: z.string().trim().min(1).max(1_000),
    startsAt: z.coerce.date(),
    timeZone: z.string().default("Asia/Seoul"),
    generationHorizonDays: z.number().int().min(7).max(365).default(45),
    taskTemplate: taskSeriesTemplate.default({}),
  })
  .superRefine((value, context) => {
    try {
      rrulestr(value.rrule, { dtstart: value.startsAt });
    } catch {
      context.addIssue({ code: "custom", path: ["rrule"], message: "유효한 RRULE이 아닙니다." });
    }
  });

export const updateTaskSeriesSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  rrule: z.string().trim().min(1).max(1_000).optional(),
  timeZone: z.string().optional(),
  generationHorizonDays: z.number().int().min(7).max(365).optional(),
  taskTemplate: taskSeriesTemplate.optional(),
  isActive: z.boolean().optional(),
}).superRefine((value, context) => {
  if (!value.rrule) return;
  try {
    rrulestr(value.rrule);
  } catch {
    context.addIssue({ code: "custom", path: ["rrule"], message: "유효한 RRULE이 아닙니다." });
  }
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type UpdateTaskSeriesInput = z.infer<typeof updateTaskSeriesSchema>;
