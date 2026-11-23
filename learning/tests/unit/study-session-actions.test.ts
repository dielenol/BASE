import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireOwnerResource } from "@learning/lib/auth/owner";
import { deleteStudySessionAction, updateStudySessionAction } from "@learning/lib/actions/study-sessions";
import { deleteStudySession, getLearningCalendar, updateStudySession } from "@learning/lib/db/history";
import { initialActionState } from "@learning/lib/actions/action-state";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@learning/lib/auth/owner", () => ({ requireOwnerResource: vi.fn(), OwnerAccessError: class OwnerAccessError extends Error {} }));
vi.mock("@learning/lib/db/history", () => ({ getLearningCalendar: vi.fn(), updateStudySession: vi.fn(), deleteStudySession: vi.fn() }));

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ sessionId: "76e8c74b-2b61-4e08-bc3f-3f0e0a1a2576", baseUpdatedAt: "2026-09-20T00:00:00.000Z", studiedOn: "2026-09-20", durationMinutes: "25", activityType: "practice", note: "실제 공부한 시간", userId: "foreign-owner", source: "manual", ...overrides })) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireOwnerResource).mockResolvedValue("authenticated-owner");
  vi.mocked(getLearningCalendar).mockResolvedValue({ today: "2026-09-20", weekStart: "2026-09-14", timeZone: "America/Los_Angeles" });
});

describe("study session actions", () => {
  it("takes ownership from the session and never lets input rewrite automatic source", async () => {
    const result = await updateStudySessionAction(initialActionState, form());
    expect(result.status).toBe("success");
    expect(updateStudySession).toHaveBeenCalledWith("authenticated-owner", expect.objectContaining({ sessionId: expect.any(String) }), { studiedOn: "2026-09-20", durationMinutes: 25, activityType: "practice", note: "실제 공부한 시간" });
  });

  it("never forwards a lesson id when correcting a record", async () => {
    const result = await updateStudySessionAction(initialActionState, form({ lessonId: "language-english-week-2" }));
    expect(result.status).toBe("success");
    expect(updateStudySession).toHaveBeenCalledWith("authenticated-owner", expect.anything(), { studiedOn: "2026-09-20", durationMinutes: 25, activityType: "practice", note: "실제 공부한 시간" });
    expect(vi.mocked(updateStudySession).mock.calls[0][2]).not.toHaveProperty("lessonId");
  });

  it("rejects a future owner-local date before writing", async () => {
    const result = await updateStudySessionAction(initialActionState, form({ studiedOn: "2026-09-21" }));
    expect(result).toMatchObject({ status: "error", message: "학습 날짜는 오늘 이전으로 선택하세요." });
    expect(updateStudySession).not.toHaveBeenCalled();
  });

  it("requires a valid identity and revision for deletion", async () => {
    expect((await deleteStudySessionAction(initialActionState, form({ baseUpdatedAt: "" }))).status).toBe("error");
    expect(deleteStudySession).not.toHaveBeenCalled();
    expect((await deleteStudySessionAction(initialActionState, form())).status).toBe("success");
    expect(deleteStudySession).toHaveBeenCalledWith("authenticated-owner", expect.objectContaining({ baseUpdatedAt: "2026-09-20T00:00:00.000Z" }));
  });
});
