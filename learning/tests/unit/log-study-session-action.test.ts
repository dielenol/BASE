import { beforeEach, describe, expect, it, vi } from "vitest";

import { revalidatePath } from "next/cache";

import { logStudySessionAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";
import { requireOwnerResource } from "@learning/lib/auth/owner";
import { getDb } from "@learning/lib/db/client";
import { getLearningCalendar } from "@learning/lib/db/history";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@learning/lib/auth/owner", () => ({ requireOwnerResource: vi.fn(), OwnerAccessError: class OwnerAccessError extends Error {} }));
vi.mock("@learning/lib/db/history", () => ({ getLearningCalendar: vi.fn(), saveLearningWeeklyReview: vi.fn() }));
vi.mock("@learning/lib/db/client", () => ({ getDb: vi.fn(), DatabaseConfigurationError: class DatabaseConfigurationError extends Error {} }));
// The lesson registry imports MDX content that vitest cannot parse; this action never reads it.
vi.mock("@learning/lib/content/registry", () => ({ getLessonById: vi.fn(), getAssignmentTemplate: vi.fn() }));
vi.mock("@learning/lib/content/check-questions", () => ({ getLessonCheckQuestions: vi.fn() }));

const values = vi.fn();
const lessonIdMessage = "학습 기록을 연결할 언어 주차를 찾을 수 없습니다.";

function form(overrides: Record<string, string | File> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ studiedOn: "2026-11-02", durationMinutes: "35", activityType: "theory", note: "영어 1주차", ...overrides })) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  values.mockResolvedValue(undefined);
  vi.mocked(getDb).mockReturnValue({ insert: () => ({ values }) } as unknown as ReturnType<typeof getDb>);
  vi.mocked(requireOwnerResource).mockResolvedValue("authenticated-owner");
  vi.mocked(getLearningCalendar).mockResolvedValue({ today: "2026-11-03", weekStart: "2026-11-02", timeZone: "Asia/Seoul" });
});

describe("logStudySessionAction", () => {
  it("stores a valid language week lesson id and refreshes the language pages", async () => {
    const result = await logStudySessionAction(initialActionState, form({ lessonId: "language-english-week-1" }));
    expect(result.status).toBe("success");
    expect(values).toHaveBeenCalledWith({ userId: "authenticated-owner", studiedOn: "2026-11-02", durationMinutes: 35, activityType: "theory", note: "영어 1주차", lessonId: "language-english-week-1", source: "manual" });
    // Layout revalidation keys on the route file path, so the `(app)` group must be part of it.
    expect(revalidatePath).toHaveBeenCalledWith("/(app)/learning/languages", "layout");
    expect(revalidatePath).not.toHaveBeenCalledWith("/learning/languages", "layout");
  });

  it.each<[string, string | File]>([
    ["empty", ""],
    ["week out of range", "language-english-week-25"],
    ["unknown language", "language-french-week-1"],
    ["other lesson id", "history-problem"],
    ["leading space", " language-english-week-1"],
    ["capitalised language", "language-English-week-1"],
    ["week zero", "language-english-week-0"],
    ["zero-padded week", "language-english-week-01"],
    ["file value", new File(["language-english-week-1"], "lesson.txt", { type: "text/plain" })],
  ])("rejects lesson id (%s) with the fixed Korean message without inserting", async (_label, lessonId) => {
    const result = await logStudySessionAction(initialActionState, form({ lessonId }));
    expect(result).toMatchObject({ status: "error", message: lessonIdMessage });
    expect(values).not.toHaveBeenCalled();
  });

  it("uses the last value when the lesson id field is repeated", async () => {
    // Object.fromEntries keeps the last entry of a repeated key, so the trailing value decides.
    const invalidLast = form({ lessonId: "language-english-week-1" });
    invalidLast.append("lessonId", "history-problem");
    expect(await logStudySessionAction(initialActionState, invalidLast)).toMatchObject({ status: "error", message: lessonIdMessage });
    expect(values).not.toHaveBeenCalled();

    const validLast = form({ lessonId: "history-problem" });
    validLast.append("lessonId", "language-japanese-week-3");
    expect((await logStudySessionAction(initialActionState, validLast)).status).toBe("success");
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ lessonId: "language-japanese-week-3" }));
  });

  it("keeps the generic validation message for other invalid fields", async () => {
    const result = await logStudySessionAction(initialActionState, form({ durationMinutes: "0", lessonId: "language-english-week-1" }));
    expect(result).toMatchObject({ status: "error", message: "입력한 내용을 다시 확인해 주세요." });
    expect(values).not.toHaveBeenCalled();
  });

  it("keeps the existing behaviour when no lesson id is sent", async () => {
    const result = await logStudySessionAction(initialActionState, form());
    expect(result.status).toBe("success");
    expect(values).toHaveBeenCalledTimes(1);
    const inserted = values.mock.calls[0][0];
    expect(inserted).toMatchObject({ userId: "authenticated-owner", durationMinutes: 35, activityType: "theory", source: "manual" });
    expect(inserted.lessonId).toBeUndefined();
  });

  it("still rejects a future date before writing", async () => {
    const result = await logStudySessionAction(initialActionState, form({ studiedOn: "2026-11-04", lessonId: "language-japanese-week-2" }));
    expect(result).toMatchObject({ status: "error", message: "학습 날짜는 오늘 이전으로 선택하세요." });
    expect(values).not.toHaveBeenCalled();
  });
});
