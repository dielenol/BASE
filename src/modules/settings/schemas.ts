import { z } from "zod";

const dayTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const dayWindowSchema = z.object({
  dayStartTime: dayTimeSchema,
  dayEndTime: dayTimeSchema,
}).refine((input) => input.dayStartTime < input.dayEndTime, {
  message: "활동 종료 시각은 시작 시각보다 늦어야 합니다.", path: ["dayEndTime"],
});

export function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z.object({
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine(isValidTimeZone, "유효한 IANA 시간대를 선택해주세요."),
});
