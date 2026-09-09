import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CompetencyEvidencePanel } from "@learning/components/curricula/competency-evidence-panel";
import { saveCompetencyEvidenceAction } from "@learning/lib/actions/curricula";
import { evaluateAssessment } from "@learning/lib/curricula/assessment";

vi.mock("@learning/lib/actions/curricula", () => ({
  saveCompetencyEvidenceAction: vi.fn(), deleteCompetencyEvidenceAction: vi.fn(),
}));
const props = {
  curriculumId: "frontend-career", competencyId: "competency-mock-interview", criteriaVersion: 2,
  targetDepth: 3 as const, rubric: "실행 결과를 직접 확인한다.", evidencePrompt: "실제 결과와 남은 위험을 기록합니다.",
  history: [], defaultOpen: true,
};
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("assessment evidence form", () => {
  it("preserves structured fields across server failure and collapse, then resets only on success", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCompetencyEvidenceAction)
      .mockResolvedValueOnce({ status: "error", message: "다시 시도해 주세요." })
      .mockResolvedValueOnce({ status: "success", message: "자기검증 증거를 저장했습니다." });
    render(<CompetencyEvidencePanel {...props} />);
    fill("비식별 증거 요약", "첫 실행에서 전달 기준의 반례 설명이 부족했고 재시도 계획을 기록했습니다.");
    fill("사전 기준 문서 링크", "https://example.com/protocol");
    fill("시도 식별자", "2026-09-09-first");
    fill("시험 종료까지 걸린 시간 (분)", "40");
    fill("정확성 최저점 (0~2)", "2");
    fill("근거 최저점 (0~2)", "2");
    fill("대안 최저점 (0~2)", "2");
    for (const label of ["기술", "행동", "설계", "라이브 코딩"]) await user.click(screen.getByRole("checkbox", { name: label }));
    expect(screen.getByText("연습 기준 미통과 (자기보고)")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "증거 시도 저장" }));
    await screen.findByText("다시 시도해 주세요.");
    const first = JSON.parse(vi.mocked(saveCompetencyEvidenceAction).mock.calls[0]![1].get("assessment") as string);
    expect(evaluateAssessment(props.competencyId, first).passed).toBe(false);
    await user.click(screen.getByText(/자기검증 증거 기록/));
    expect(screen.queryByLabelText("시도 식별자")).toBeNull();
    await user.click(screen.getByText(/자기검증 증거 기록/));
    expect(screen.getByLabelText("시도 식별자")).toHaveValue("2026-09-09-first");
    expect(screen.getByLabelText("정확성 최저점 (0~2)")).toHaveValue(2);
    expect(screen.getByRole("checkbox", { name: "설계" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "증거 시도 저장" }));
    await screen.findByText("자기검증 증거를 저장했습니다.");
    const second = JSON.parse(vi.mocked(saveCompetencyEvidenceAction).mock.calls[1]![1].get("assessment") as string);
    expect(second).toEqual(first);
    await waitFor(() => expect(screen.getByLabelText("시도 식별자")).toHaveValue(""));
  });

  it("uses typed coding inputs instead of accepting a user-selected pass flag", async () => {
    const user = userEvent.setup();
    render(<CompetencyEvidencePanel {...props} competencyId="competency-timed-coding-mock" />);
    fill("사전 기준 문서 링크", "https://example.com/protocol");
    fill("시도 식별자", "2026-09-09-coding");
    fill("시험 종료까지 걸린 시간 (분)", "60");
    fill("사전에 정한 필수 문제 ID", "problem-a, problem-b");
    fill("시간 종료 때 통과한 문제 ID", "problem-a, problem-b");
    await user.click(screen.getByRole("checkbox", { name: "각 필수 문제의 시간·공간 복잡도 설명" }));
    expect(screen.getByText("연습 기준 미통과 (자기보고)")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: "각 필수 문제의 경계 테스트 통과" }));
    expect(screen.getByText("연습 기준 통과 (자기보고)")).toBeVisible();
    fill("시험 종료까지 걸린 시간 (분)", "61");
    expect(screen.getByText("연습 기준 미통과 (자기보고)")).toBeVisible();
  });

  it("shows preserved legacy evidence without inventing a score", () => {
    render(<CompetencyEvidencePanel {...props} history={[{
      id: "legacy", criteriaVersion: 1, demonstratedDepth: 3, status: "self_verified",
      evidenceSummary: "기존 자기검증 기록은 삭제하지 않고 그대로 보존합니다.", evidenceUrl: null,
      completedAtLabel: "2026. 8. 24.", assessment: null,
    }]} />);
    expect(screen.getByText("기준 재검토 필요")).toBeVisible();
    expect(screen.getByText("구조화 평가 기록 없음 · 구기준 증거는 보존됩니다.")).toBeVisible();
  });
});
