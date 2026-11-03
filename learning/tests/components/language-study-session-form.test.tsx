import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StudySessionForm, type StudySessionDefaults } from "@learning/components/forms/study-session-form";
import { logStudySessionAction } from "@learning/lib/actions/learning";
import { updateStudySessionAction } from "@learning/lib/actions/study-sessions";

vi.mock("@learning/lib/actions/learning", () => ({ logStudySessionAction: vi.fn() }));
vi.mock("@learning/lib/actions/study-sessions", () => ({ updateStudySessionAction: vi.fn() }));

const defaults: StudySessionDefaults = {
  id: "76e8c74b-2b61-4e08-bc3f-3f0e0a1a2576",
  studiedOn: "2026-11-02",
  durationMinutes: 35,
  activityType: "practice",
  note: "내가 남긴 기록",
  updatedAt: "2026-11-02T05:00:00.000Z",
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("language study session note", () => {
  it("prefills a new log with the lesson and saves the learner's edited note", async () => {
    vi.mocked(logStudySessionAction).mockResolvedValue({ status: "success", message: "기록했습니다." });
    render(<StudySessionForm today="2026-11-03" initialNote="영어 1주차 · 첫 문장" />);
    const note = screen.getByLabelText("한 줄 기록");
    expect(note).toHaveValue("영어 1주차 · 첫 문장");
    await userEvent.type(note, " · 내 소개를 읽고 녹음했다");
    await userEvent.click(screen.getByRole("button", { name: "학습 시간 기록" }));
    await screen.findByText("기록했습니다.");
    const data = vi.mocked(logStudySessionAction).mock.calls[0][1];
    expect(data.get("note")).toBe("영어 1주차 · 첫 문장 · 내 소개를 읽고 녹음했다");
    expect(data.has("sessionId")).toBe(false);
    expect(updateStudySessionAction).not.toHaveBeenCalled();
  });

  it.each(["내가 남긴 기록", "", null])("keeps an existing note (%s) ahead of a lesson prefill", (note) => {
    render(<StudySessionForm today="2026-11-03" defaults={{ ...defaults, note }} initialNote="영어 1주차" />);
    expect(screen.getByLabelText("한 줄 기록")).toHaveValue(note ?? "");
  });
});
