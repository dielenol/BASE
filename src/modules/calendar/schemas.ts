import { z } from "zod";

const eventTime = z.string().min(10).max(64);

const calendarEventObject = z.object({
    calendarId: z.string().uuid(),
    summary: z.string().trim().min(1).max(1_024),
    description: z.string().max(8_192).optional().nullable(),
    location: z.string().max(1_024).optional().nullable(),
    startsAt: eventTime,
    endsAt: eventTime,
    allDay: z.boolean().default(false),
    timeZone: z.string().default("Asia/Seoul"),
  });

function validateEventRange(
  value: { startsAt: string; endsAt: string },
  context: z.RefinementCtx,
) {
    const start = new Date(value.startsAt);
    const end = new Date(value.endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      context.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "종료 시각은 시작 시각보다 뒤여야 합니다.",
      });
    }
}

export const calendarEventSchema = calendarEventObject.superRefine(validateEventRange);

export const updateCalendarEventSchema = calendarEventObject
  .omit({ calendarId: true })
  .extend({ expectedEtag: z.string().min(1) })
  .superRefine(validateEventRange);

const timeBlockObject = z.object({
  taskId: z.string().uuid(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  timeZone: z.string().default("Asia/Seoul"),
  force: z.boolean().default(false),
});

const validTimeBlockRange = {
  path: ["endsAt"],
  message: "종료 시각은 시작 시각보다 뒤여야 합니다.",
};

export const timeBlockSchema = timeBlockObject.refine(
  (value) => value.endsAt > value.startsAt,
  validTimeBlockRange,
);

export const timeBlockUpdateSchema = timeBlockObject
  .omit({ taskId: true })
  .refine((value) => value.endsAt > value.startsAt, {
    path: ["endsAt"],
    message: "종료 시각은 시작 시각보다 뒤여야 합니다.",
  });

export const calendarSelectionSchema = z.object({
  isSelected: z.boolean().optional(),
  kind: z.enum(["family", "life_os", "visible"]).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
