import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StudySessionHistory } from "@learning/components/learning/study-session-history";
import { StudySessionForm } from "@learning/components/forms/study-session-form";
import { logStudySessionAction } from "@learning/lib/actions/learning";
import { updateStudySessionAction, deleteStudySessionAction } from "@learning/lib/actions/study-sessions";

vi.mock("@learning/lib/actions/learning", () => ({ logStudySessionAction: vi.fn() }));
vi.mock("@learning/lib/actions/study-sessions", () => ({ updateStudySessionAction: vi.fn(), deleteStudySessionAction: vi.fn() }));

const record = { id: "76e8c74b-2b61-4e08-bc3f-3f0e0a1a2576", studiedOn: "2026-09-20", durationMinutes: 40, activityType: "practice", note: "코딩 풀이에서 기록", updatedAt: "2026-09-20T05:00:00.000Z", source: "coding_test" as const };

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("learning study history controls", () => {
  it("submits the chosen date and preserves values after a server validation error", async () => {
    vi.mocked(logStudySessionAction).mockResolvedValue({ status: "error", message: "날짜를 확인하세요." });
    render(<StudySessionForm today="2026-09-22" />);
    await userEvent.click(screen.getByRole("button", { name: "공부한 날짜" }));
    await userEvent.click(screen.getByRole("button", { name: /2026년 9월 20일/ }));
    fireEvent.change(screen.getByLabelText("학습 시간"), { target: { value: "37" } });
    await userEvent.type(screen.getByLabelText("한 줄 기록"), "어제 공부한 내용");
    await userEvent.click(screen.getByRole("button", { name: "학습 시간 기록" }));
    await screen.findByText("날짜를 확인하세요.");
    const data = vi.mocked(logStudySessionAction).mock.calls[0][1];
    expect(data.get("studiedOn")).toBe("2026-09-20");
    expect(data.get("durationMinutes")).toBe("37");
    expect(screen.getByLabelText("한 줄 기록")).toHaveValue("어제 공부한 내용");
  });

  it("labels automatic records, paginates, and sends an owned record revision when editing", async () => {
    vi.mocked(updateStudySessionAction).mockResolvedValue({ status: "success", message: "저장했습니다." });
    render(<StudySessionHistory rows={[record]} page={1} pageCount={2} total={11} today="2026-09-22" />);
    expect(screen.getByText("자동 · 코딩 풀이")).toBeVisible();
    expect(screen.getByRole("link", { name: "다음 페이지" })).toHaveAttribute("href", "/learning?sessionPage=2#study-history");
    await userEvent.click(screen.getByRole("button", { name: "2026-09-20 40분 기록 수정" }));
    fireEvent.change(screen.getByLabelText("학습 시간"), { target: { value: "25" } });
    await userEvent.click(screen.getByRole("button", { name: "학습 기록 수정" }));
    const data = vi.mocked(updateStudySessionAction).mock.calls[0][1];
    expect(data.get("sessionId")).toBe(record.id);
    expect(data.get("baseUpdatedAt")).toBe(record.updatedAt);
    expect(data.get("durationMinutes")).toBe("25");
  });

  it("links a language-week record to its week page and labels the activity in language terms", async () => {
    const languageRecord = { ...record, id: "9b1a2d3e-4f50-4a6b-8c7d-0e1f2a3b4c5d", durationMinutes: 35, activityType: "theory", note: "영어 1주차 · 첫 문장", source: "manual" as const, lessonId: "language-english-week-1" };
    render(<StudySessionHistory rows={[languageRecord, { ...record, lessonId: null }]} page={1} pageCount={1} total={2} today="2026-09-22" />);
    expect(screen.getByRole("link", { name: "영어 1주차" })).toHaveAttribute("href", "/learning/languages/english/1");
    expect(screen.getByText("개념·예문")).toBeVisible();
    expect(screen.getByText("독립 실습")).toBeVisible();
    expect(screen.queryByText("이론")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "2026-09-20 35분 기록 수정" }));
    expect(screen.getByRole("combobox", { name: "활동" })).toHaveTextContent("개념·예문");
  });

  it("falls back to the generic label for a language-week record whose activity has no language wording", async () => {
    const projectRecord = { ...record, id: "c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f", durationMinutes: 50, activityType: "project", note: "일본어 2주차 · 앱으로 연습", source: "manual" as const, lessonId: "language-japanese-week-2" };
    render(<StudySessionHistory rows={[projectRecord]} page={1} pageCount={1} total={1} today="2026-09-22" />);
    expect(screen.getByText("앱 구현")).toBeVisible();
    expect(screen.queryByText("project")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "2026-09-20 50분 기록 수정" }));
    expect(screen.getByRole("combobox", { name: "활동" })).toHaveTextContent("앱 구현");
  });

  it("requires the visible deletion confirmation and retains an action failure", async () => {
    vi.mocked(deleteStudySessionAction).mockResolvedValue({ status: "error", message: "기록이 변경되었습니다." });
    render(<StudySessionHistory rows={[record]} page={1} pageCount={1} total={1} today="2026-09-22" />);
    await userEvent.click(screen.getByRole("button", { name: "2026-09-20 40분 기록 삭제" }));
    expect(deleteStudySessionAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("풀이와 과제 증거는 유지됩니다");
    await userEvent.click(screen.getByRole("button", { name: "학습 기록 삭제" }));
    expect(await screen.findByText("기록이 변경되었습니다.")).toBeVisible();
    expect(vi.mocked(deleteStudySessionAction).mock.calls[0][1].get("sessionId")).toBe(record.id);
  });
});
