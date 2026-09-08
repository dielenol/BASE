import { z } from "zod";
export const lessonMetadata = [
  { id: "http", title: "HTTP 요청" },
  { id: "html", title: "HTML 구조" },
] as const;
const schema = z.strictObject({
  lessonId: z.enum(["http", "html"], { error: "등록된 수업을 선택하세요." }),
  minutes: z
    .string()
    .regex(/^\d+$/, "1~600 사이 정수를 입력하세요.")
    .transform(Number)
    .pipe(
      z
        .number()
        .int()
        .min(1, "1분 이상 입력하세요.")
        .max(600, "600분 이하로 입력하세요."),
    ),
});
export function validateProgress(raw: unknown) {
  const result = schema.safeParse(raw);
  if (!result.success)
    return {
      success: false as const,
      fieldErrors: result.error.flatten().fieldErrors,
      data: undefined,
    };
  return { success: true as const, fieldErrors: {}, data: result.data };
}
export type LessonRow = {
  id: string;
  title: string;
  status: string;
  minutes: number;
  version: number;
};
export type SaveState = {
  ok: boolean;
  message: string;
  fieldErrors: { minutes?: string[]; lessonId?: string[] };
  values: { minutes: string };
};
