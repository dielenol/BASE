import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AssignmentPage from "@learning/app/app/assignments/[id]/page";
import { FeedbackPanel } from "@learning/components/assignments/feedback-panel";
import type { FeedbackReport } from "@learning/lib/content/schemas";
import { getAssignment, getLatestSubmission } from "@learning/lib/db/queries";
import { getOwnedSubmission } from "@learning/lib/db/history";

vi.mock("@learning/lib/auth/owner", () => ({
  requireOwnerPage: vi.fn().mockResolvedValue("owner"),
}));
vi.mock("@learning/lib/content/registry", () => ({
  getLessonById: vi.fn().mockReturnValue(null),
}));
vi.mock("@learning/lib/db/queries", () => ({
  getAssignment: vi.fn(),
  getLatestSubmission: vi.fn(),
}));
vi.mock("@learning/lib/db/history", () => ({
  getLearningCalendar: vi.fn().mockResolvedValue({ timeZone: "Asia/Seoul", today: "2026-09-22", weekStart: "2026-09-21" }),
  getSubmissionHistory: vi.fn().mockResolvedValue({ rows: [], total: 0, page: 1, pageCount: 1, offset: 0 }),
  getOwnedSubmission: vi.fn(),
}));
vi.mock("@learning/components/assignments/hint-panel", () => ({
  HintPanel: () => null,
}));
vi.mock("@learning/components/assignments/submission-form", () => ({
  SubmissionForm: () => null,
}));
vi.mock("@learning/components/assignments/verification-actions", () => ({
  VerificationActions: () => null,
}));

const fetchMock = vi.fn<typeof fetch>();
const initialFeedback: FeedbackReport = {
  summary: "이전 제출은 오류 처리에 보완이 필요합니다.",
  criteria: [
    {
      criterion: "오류 처리",
      score: 2,
      met: false,
      evidence: "정상 경로만 확인했습니다.",
      improvement: "실패 경로를 검증하세요.",
    },
  ],
  strengths: ["정상 경로가 동작합니다."],
  gaps: ["실패 경로가 누락됐습니다."],
  nextActions: ["서버 오류 테스트를 추가하세요."],
  recommendation: "revise",
};
const updatedFeedback: FeedbackReport = {
  ...initialFeedback,
  summary: "새 제출은 오류 경로까지 검증했습니다.",
  recommendation: "ready_for_human_verification",
};

const assignment: Awaited<ReturnType<typeof getAssignment>> = {
  id: "f6dc3c18-34c0-4d22-a6dc-1ff285a52142",
  userId: "owner",
  templateId: null,
  lessonId: "lesson-1",
  source: "template",
  difficulty: "standard",
  status: "submitted",
  spec: {
    title: "오류 복구 과제",
    brief: "제출 오류와 재시도를 확인하는 실습입니다.",
    objectives: ["오류 복구 확인", "입력 보존 확인"],
    constraints: ["작성한 입력을 보존한다"],
    acceptanceCriteria: ["실패 시 보존한다", "재시도가 성공한다"],
    testPlan: ["실패와 재시도를 확인한다"],
    reflectionQuestions: ["어떤 상태를 보존해야 하는가?"],
    estimatedMinutes: 30,
  },
  createdAt: new Date("2026-09-07"),
  updatedAt: new Date("2026-09-07"),
};

const submission: Awaited<ReturnType<typeof getLatestSubmission>> = {
  id: "submission-1",
  assignmentInstanceId: assignment.id,
  userId: "owner",
  idempotencyKey: "request-1",
  repositoryUrl: null,
  commitUrl: null,
  pullRequestUrl: null,
  implementationSummary: "입력 보존을 구현했습니다.",
  codeExcerpt: null,
  testEvidence: "오류 처리를 테스트했습니다.",
  reflection: "서버 응답과 화면 상태를 확인했습니다.",
  criteriaChecks: ["실패 시 보존한다"],
  aiFeedback: initialFeedback,
  createdAt: new Date("2026-09-07"),
  updatedAt: new Date("2026-09-07"),
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FeedbackPanel", () => {
  it("keeps previous feedback on failure and updates it after a successful retry", async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json(
          { error: "평가 서버에 연결하지 못했습니다." },
          { status: 503 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ feedback: updatedFeedback }));
    render(
      <FeedbackPanel
        assignmentId="assignment-1"
        initialFeedback={initialFeedback}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "피드백 다시 받기" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "평가 서버에 연결하지 못했습니다.",
    );
    expect(screen.getByText(initialFeedback.summary)).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "피드백 다시 받기" }),
    );
    expect(await screen.findByText(updatedFeedback.summary)).toBeVisible();
    expect(screen.queryByText(initialFeedback.summary)).not.toBeInTheDocument();
    expect(screen.getByText("사람 검증 준비")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string)).toEqual({
      assignmentId: "assignment-1",
    });
  });

  it("resets feedback on a new submission in the real assignment page and ignores the previous pending JSON response", async () => {
    vi.mocked(getAssignment).mockResolvedValue(assignment);
    vi.mocked(getLatestSubmission).mockResolvedValue(submission);
    let resolveOldJson!: (data: { feedback: FeedbackReport }) => void;
    const response = new Response();
    vi.spyOn(response, "json").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOldJson = resolve;
        }),
    );
    fetchMock.mockResolvedValueOnce(response);
    const { rerender } = render(
      await AssignmentPage({ params: Promise.resolve({ id: assignment.id }), searchParams: Promise.resolve({}) }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "피드백 다시 받기" }),
    );
    const oldSignal = fetchMock.mock.calls[0][1]!.signal!;
    expect(
      screen.getByRole("button", { name: "피드백 다시 받기" }),
    ).toBeDisabled();

    vi.mocked(getLatestSubmission).mockResolvedValue({
      ...submission,
      id: "submission-2",
      aiFeedback: null,
    });
    rerender(
      await AssignmentPage({ params: Promise.resolve({ id: assignment.id }), searchParams: Promise.resolve({}) }),
    );
    expect(oldSignal.aborted).toBe(true);
    expect(screen.queryByText(initialFeedback.summary)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "AI 피드백 요청" }),
    ).toBeEnabled();

    fetchMock.mockResolvedValueOnce(
      Response.json({ feedback: updatedFeedback }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "AI 피드백 요청" }),
    );
    expect(await screen.findByText(updatedFeedback.summary)).toBeVisible();
    await act(async () => {
      resolveOldJson({ feedback: initialFeedback });
    });
    expect(screen.getByText(updatedFeedback.summary)).toBeVisible();
    expect(screen.queryByText(initialFeedback.summary)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("aborts a pending request on unmount", async () => {
    let rejectRequest!: (error: Error) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject;
        }),
    );
    const { unmount } = render(
      <FeedbackPanel assignmentId="assignment-1" initialFeedback={null} />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "AI 피드백 요청" }),
    );
    const signal = fetchMock.mock.calls[0][1]!.signal!;
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      rejectRequest(new DOMException("Aborted", "AbortError"));
    });
  });

  it("shows historical evidence and saved feedback without allowing a request against the latest submission", async () => {
    const historicalId = "a1a397e5-bc71-40cb-a3b8-68c6a0fe8b9c";
    vi.mocked(getAssignment).mockResolvedValue(assignment);
    vi.mocked(getLatestSubmission).mockResolvedValue({ ...submission, aiFeedback: updatedFeedback });
    vi.mocked(getOwnedSubmission).mockResolvedValue({ ...submission, id: historicalId });
    render(await AssignmentPage({ params: Promise.resolve({ id: assignment.id }), searchParams: Promise.resolve({ submission: historicalId }) }));
    expect(screen.getByText(initialFeedback.summary)).toBeVisible();
    expect(screen.getByRole("link", { name: "최신 제출 보기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "피드백 다시 받기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI 피드백 요청" })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
