import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CareerStoryForm,
  type CareerStoryValues,
} from "@learning/components/career/career-story-form";
import { CompetencyEvidencePanel } from "@learning/components/curricula/competency-evidence-panel";
import { WeeklyReviewForm } from "@learning/components/forms/weekly-review-form";
import type { ActionState } from "@learning/lib/actions/action-state";
import { saveCareerStoryAction } from "@learning/lib/actions/career";
import { saveCompetencyEvidenceAction } from "@learning/lib/actions/curricula";
import { saveWeeklyReviewAction } from "@learning/lib/actions/learning";

vi.mock("@learning/lib/actions/career", () => ({ saveCareerStoryAction: vi.fn() }));
vi.mock("@learning/lib/actions/curricula", () => ({
  saveCompetencyEvidenceAction: vi.fn(),
  deleteCompetencyEvidenceAction: vi.fn(),
}));
vi.mock("@learning/lib/actions/learning", () => ({ saveWeeklyReviewAction: vi.fn() }));

const careerDraft: CareerStoryValues = {
  situation: "저장 요청에 실패하면 작성하던 긴 학습 증거가 모두 사라졌습니다.",
  alternatives:
    "로컬 저장과 메모리 보존을 비교하고 현재 폼의 메모리 보존을 선택했습니다.",
  decision:
    "서버가 성공을 확인할 때까지 폼의 작성 내용을 유지하도록 변경했습니다.",
  evidence:
    "실패 후 재시도한 FormData에도 원래의 증거가 전달됨을 확인했습니다.",
  outcome:
    "학습자가 다시 긴 내용을 입력하지 않고 실패한 저장을 재시도할 수 있습니다.",
  remainingRisk: "탭 자체를 닫으면 작성 중인 내용은 복구할 수 없습니다.",
  sourceNote: "Week 11 테스트 회고",
};

const weeklyDraft = {
  wins: "저장 실패를 재현하고 작성 내용을 보존하는 회귀 테스트를 만들었습니다.",
  blockers: "서버 오류가 폼의 자동 초기화를 일으키는 점을 놓쳤습니다.",
  nextPlan:
    "다음 주에는 실제 서버와 연결한 저장 흐름도 브라우저에서 검증하겠습니다.",
  energyScore: 5,
};

const evidenceDraft = {
  evidenceSummary:
    "폼 저장 실패와 재시도를 재현해 증거와 체크 상태의 보존을 검증했습니다.",
  evidenceUrl: "https://example.com/evidence/form-retry",
};

const evidenceProps = {
  curriculumId: "curriculum-fullstack",
  competencyId: "competency-forms",
  criteriaVersion: 1,
  targetDepth: 2 as const,
  rubric: "실패와 재시도 과정을 검증한다.",
  evidencePrompt: "검증한 과정과 남은 위험을 적으세요.",
  history: [],
  defaultOpen: true,
};

const depthLabels = {
  "1": "D1 · 설명",
  "2": "D2 · 구현",
  "3": "D3 · 검증",
  "4": "D4 · 설계·운영",
} as const;

async function chooseDepth(
  user: ReturnType<typeof userEvent.setup>,
  depth: keyof typeof depthLabels,
) {
  await user.click(
    screen.getByRole("combobox", { name: "이번 증거가 보여 주는 깊이" }),
  );
  await user.click(await screen.findByRole("option", { name: depthLabels[depth] }));
}

function expectDepth(depth: keyof typeof depthLabels) {
  expect(
    screen.getByRole("combobox", { name: "이번 증거가 보여 주는 깊이" }),
  ).toHaveTextContent(depthLabels[depth]);
}

function fillFields(container: HTMLElement, values: Record<string, unknown>) {
  for (const [name, value] of Object.entries(values)) {
    if (typeof value !== "string") continue;
    fireEvent.change(container.querySelector(`[name="${name}"]`)!, {
      target: { value },
    });
  }
}

function expectFields(container: HTMLElement, values: Record<string, unknown>) {
  const formData = new FormData(container.querySelector("form")!);
  for (const [name, value] of Object.entries(values)) {
    if (typeof value !== "string") continue;
    expect(container.querySelector(`[name="${name}"]`)).toHaveValue(value);
    expect(formData.get(name)).toBe(value);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(saveCareerStoryAction).mockReset();
  vi.mocked(saveCompetencyEvidenceAction).mockReset();
  vi.mocked(saveWeeklyReviewAction).mockReset();
});
afterEach(cleanup);

describe("CareerStoryForm drafts", () => {
  it("preserves every field after validation errors and keeps saved content visible after retry", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCareerStoryAction)
      .mockResolvedValueOnce({
        status: "error",
        message: "증거를 다시 확인하세요.",
        fieldErrors: { evidence: ["재현할 수 있는 측정값을 추가하세요."] },
      })
      .mockResolvedValueOnce({
        status: "success",
        message: "카드를 저장했습니다.",
      });
    const { container } = render(
      <CareerStoryForm promptId="career-prompt-debug" />,
    );
    fillFields(container, careerDraft);
    await user.click(screen.getByRole("button", { name: "증거 카드 저장" }));

    await screen.findByText("증거를 다시 확인하세요.");
    expectFields(container, careerDraft);
    expect(screen.getByLabelText("4. 증거")).toHaveAccessibleDescription(
      "재현할 수 있는 측정값을 추가하세요.",
    );

    const revisedEvidence = `${careerDraft.evidence} 테스트 3개가 통과했습니다.`;
    fireEvent.change(screen.getByLabelText("4. 증거"), {
      target: { value: revisedEvidence },
    });
    await user.click(screen.getByRole("button", { name: "증거 카드 저장" }));
    await screen.findByText("카드를 저장했습니다.");

    const submitted = vi.mocked(saveCareerStoryAction).mock.calls[1][1];
    for (const [name, value] of Object.entries(careerDraft)) {
      expect(submitted.get(name)).toBe(
        name === "evidence" ? revisedEvidence : value,
      );
    }
    expect(submitted.get("promptId")).toBe("career-prompt-debug");
    expectFields(container, { ...careerDraft, evidence: revisedEvidence });
    expect(screen.getByLabelText("4. 증거")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  it("uses changed saved values and prompt identities without erasing a draft on equivalent props", () => {
    const { container, rerender } = render(
      <CareerStoryForm promptId="career-prompt-debug" values={careerDraft} />,
    );
    fireEvent.change(screen.getByLabelText("1. 상황"), {
      target: { value: "아직 저장하지 않은 새로운 상황 설명입니다." },
    });
    rerender(
      <CareerStoryForm
        promptId="career-prompt-debug"
        values={{ ...careerDraft }}
      />,
    );
    expect(screen.getByLabelText("1. 상황")).toHaveValue(
      "아직 저장하지 않은 새로운 상황 설명입니다.",
    );

    const refreshed = {
      ...careerDraft,
      situation: "다른 화면에서 저장한 최신 상황 설명과 재현 조건입니다.",
    };
    rerender(
      <CareerStoryForm promptId="career-prompt-debug" values={refreshed} />,
    );
    expectFields(container, refreshed);
    rerender(<CareerStoryForm promptId="career-prompt-other" />);
    expect(screen.getByLabelText("1. 상황")).toHaveValue("");
    expect(new FormData(container.querySelector("form")!).get("promptId")).toBe(
      "career-prompt-other",
    );
  });
});

describe("WeeklyReviewForm drafts", () => {
  it("preserves text and the energy radio through failure and retry, including after success", async () => {
    const user = userEvent.setup();
    vi.mocked(saveWeeklyReviewAction)
      .mockResolvedValueOnce({
        status: "error",
        message: "회고 내용을 확인하세요.",
        fieldErrors: { nextPlan: ["검증 가능한 계획을 적으세요."] },
      })
      .mockResolvedValueOnce({
        status: "success",
        message: "회고를 저장했습니다.",
      });
    const { container } = render(
      <WeeklyReviewForm defaults={{ ...weeklyDraft, energyScore: 3 }} />,
    );
    fillFields(container, weeklyDraft);
    await user.click(screen.getByRole("radio", { name: "5점" }));
    await user.click(screen.getByRole("button", { name: "이번 주 회고 저장" }));

    await screen.findByText("회고 내용을 확인하세요.");
    expectFields(container, weeklyDraft);
    expect(screen.getByRole("radio", { name: "5점" })).toBeChecked();
    expect(
      new FormData(container.querySelector("form")!).get("energyScore"),
    ).toBe("5");
    expect(
      screen.getByLabelText("다음 주의 가장 작은 계획"),
    ).toHaveAccessibleDescription("검증 가능한 계획을 적으세요.");

    await user.click(screen.getByRole("button", { name: "이번 주 회고 저장" }));
    await screen.findByText("회고를 저장했습니다.");
    const submitted = vi.mocked(saveWeeklyReviewAction).mock.calls[1][1];
    for (const [name, value] of Object.entries(weeklyDraft)) {
      expect(submitted.get(name)).toBe(String(value));
    }
    expectFields(container, weeklyDraft);
    expect(screen.getByRole("radio", { name: "5점" })).toBeChecked();
  });

  it("updates changed saved reviews while preserving edits across equivalent defaults", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <WeeklyReviewForm defaults={weeklyDraft} />,
    );
    const unsavedWins =
      "아직 저장하지 않은 추가 학습 증거와 테스트 결과입니다.";
    fireEvent.change(screen.getByLabelText("이번 주에 남긴 증거"), {
      target: { value: unsavedWins },
    });
    await user.click(screen.getByRole("radio", { name: "2점" }));
    rerender(<WeeklyReviewForm defaults={{ ...weeklyDraft }} />);
    expect(screen.getByLabelText("이번 주에 남긴 증거")).toHaveValue(
      unsavedWins,
    );
    expect(screen.getByRole("radio", { name: "2점" })).toBeChecked();

    const refreshed = {
      ...weeklyDraft,
      wins: "최신 서버 회고의 학습 증거와 테스트 결과를 불러왔습니다.",
      energyScore: 1,
    };
    rerender(<WeeklyReviewForm defaults={refreshed} />);
    expectFields(container, refreshed);
    expect(screen.getByRole("radio", { name: "1점" })).toBeChecked();
  });
});

describe("CompetencyEvidencePanel drafts", () => {
  it("preserves selected depth, criteria, rubric and text on failure, then clears only after successful retry", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCompetencyEvidenceAction)
      .mockResolvedValueOnce({
        status: "error",
        message: "깊이별 기준을 확인하세요.",
        fieldErrors: { depthCriteria: ["D3 기준도 확인하세요."] },
      })
      .mockResolvedValueOnce({
        status: "success",
        message: "증거를 저장했습니다.",
      });
    const { container } = render(
      <CompetencyEvidencePanel {...evidenceProps} />,
    );
    fillFields(container, evidenceDraft);
    await chooseDepth(user, "4");
    for (const depth of [1, 2, 4]) {
      await user.click(
        screen.getByRole("checkbox", { name: new RegExp(`^D${depth}`) }),
      );
    }
    await user.click(
      screen.getByRole("checkbox", { name: /자기검증 루브릭을 확인했습니다/ }),
    );
    await user.click(screen.getByRole("button", { name: "증거 시도 저장" }));

    await screen.findByText("깊이별 기준을 확인하세요.");
    expectFields(container, evidenceDraft);
    expectDepth("4");
    const failedForm = new FormData(container.querySelector("form")!);
    expect(failedForm.getAll("depthCriteria")).toEqual(["1", "2", "4"]);
    expect(failedForm.get("rubricConfirmed")).toBe("on");
    expect(
      screen.getByRole("checkbox", { name: /^D3/ }),
    ).toHaveAccessibleDescription("D3 기준도 확인하세요.");
    expect(screen.getByRole("checkbox", { name: /^D3/ })).not.toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: /^D3/ }));
    await user.click(screen.getByRole("button", { name: "증거 시도 저장" }));
    await screen.findByText("증거를 저장했습니다.");
    const submitted = vi.mocked(saveCompetencyEvidenceAction).mock.calls[1][1];
    expect(submitted.getAll("depthCriteria")).toEqual(["1", "2", "3", "4"]);
    expect(submitted.get("rubricConfirmed")).toBe("on");
    expect(submitted.get("demonstratedDepth")).toBe("4");
    expect(submitted.get("evidenceSummary")).toBe(
      evidenceDraft.evidenceSummary,
    );
    expect(submitted.get("evidenceUrl")).toBe(evidenceDraft.evidenceUrl);
    expect(submitted.get("competencyId")).toBe(evidenceProps.competencyId);
    expect(submitted.get("criteriaVersion")).toBe("1");
    expectFields(container, { evidenceSummary: "", evidenceUrl: "" });
    expectDepth("2");
    for (const checkbox of screen.getAllByRole("checkbox"))
      expect(checkbox).not.toBeChecked();
  });

  it("preserves a draft when a lazily opened panel is closed and reopened before a failed save", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCompetencyEvidenceAction).mockResolvedValue({
      status: "error",
      message: "나중에 다시 시도하세요.",
    });
    const { container } = render(
      <CompetencyEvidencePanel {...evidenceProps} defaultOpen={false} />,
    );
    expect(container.querySelector("form")).toBeNull();
    await user.click(container.querySelector("summary")!);
    await screen.findByLabelText("비식별 증거 요약");
    fillFields(container, evidenceDraft);
    await user.click(screen.getByRole("checkbox", { name: /^D1/ }));
    await user.click(container.querySelector("summary")!);
    await waitFor(() => expect(container.querySelector("form")).toBeNull());
    await user.click(container.querySelector("summary")!);
    await screen.findByLabelText("비식별 증거 요약");
    expectFields(container, evidenceDraft);
    expect(screen.getByRole("checkbox", { name: /^D1/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "증거 시도 저장" }));
    await screen.findByText("나중에 다시 시도하세요.");
    expectFields(container, evidenceDraft);
    expect(
      new FormData(container.querySelector("form")!).getAll("depthCriteria"),
    ).toEqual(["1"]);
  });

  it("keeps drafts across history refreshes and resets them for changed competency criteria", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <CompetencyEvidencePanel {...evidenceProps} />,
    );
    fillFields(container, evidenceDraft);
    await user.click(screen.getByRole("checkbox", { name: /^D1/ }));
    rerender(
      <CompetencyEvidencePanel
        {...evidenceProps}
        history={[
          {
            id: "evidence-1",
            criteriaVersion: 1,
            demonstratedDepth: 1,
            status: "submitted",
            evidenceSummary: "앞서 저장한 증거의 요약입니다.",
            evidenceUrl: null,
            completedAtLabel: "2026. 9. 7.",
          },
        ]}
      />,
    );
    expectFields(container, evidenceDraft);
    expect(screen.getByRole("checkbox", { name: /^D1/ })).toBeChecked();

    rerender(
      <CompetencyEvidencePanel
        {...evidenceProps}
        criteriaVersion={2}
        targetDepth={3}
      />,
    );
    expectFields(container, { evidenceSummary: "", evidenceUrl: "" });
    expectDepth("3");
    expect(screen.getByRole("checkbox", { name: /^D1/ })).not.toBeChecked();
    expect(
      new FormData(container.querySelector("form")!).get("criteriaVersion"),
    ).toBe("2");
  });
});

describe("pending learning drafts", () => {
  it.each(["career", "weekly", "competency"] as const)(
    "locks %s inputs and duplicate saves until a failed request settles",
    async (kind) => {
      const user = userEvent.setup();
      let resolveAction!: (state: ActionState) => void;
      const action =
        kind === "career"
          ? saveCareerStoryAction
          : kind === "weekly"
            ? saveWeeklyReviewAction
            : saveCompetencyEvidenceAction;
      vi.mocked(action).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveAction = resolve;
          }),
      );
      const { container } = render(
        kind === "career" ? (
          <CareerStoryForm promptId="career-prompt-debug" />
        ) : kind === "weekly" ? (
          <WeeklyReviewForm />
        ) : (
          <CompetencyEvidencePanel {...evidenceProps} />
        ),
      );
      const values =
        kind === "career"
          ? careerDraft
          : kind === "weekly"
            ? weeklyDraft
            : evidenceDraft;
      const submitName =
        kind === "career"
          ? "증거 카드 저장"
          : kind === "weekly"
            ? "이번 주 회고 저장"
            : "증거 시도 저장";
      fillFields(container, values);
      if (kind === "weekly")
        await user.click(screen.getByRole("radio", { name: "5점" }));
      if (kind === "competency")
        await user.click(screen.getByRole("checkbox", { name: /^D1/ }));
      await user.click(screen.getByRole("button", { name: submitName }));
      const submit = container.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      )!;
      await waitFor(() =>
        expect(submit).toBeDisabled(),
      );
      for (const field of screen.getAllByRole("textbox"))
        expect(field).toHaveAttribute("readonly");
      for (const field of container.querySelectorAll(
        'input[type="checkbox"], input[type="radio"], select',
      ))
        expect(field).toBeDisabled();
      for (const field of screen.queryAllByRole("combobox"))
        expect(field).toBeDisabled();
      for (const field of screen.queryAllByRole("radio"))
        expect(field).toBeDisabled();
      await user.click(submit);
      expect(action).toHaveBeenCalledTimes(1);
      if (kind === "weekly")
        expect(vi.mocked(action).mock.calls[0][1].get("energyScore")).toBe("5");
      if (kind === "competency")
        expect(
          vi.mocked(action).mock.calls[0][1].getAll("depthCriteria"),
        ).toEqual(["1"]);

      await act(async () =>
        resolveAction({ status: "error", message: "저장에 실패했습니다." }),
      );
      await screen.findByText("저장에 실패했습니다.");
      expect(submit).toBeEnabled();
      expectFields(container, values);
      for (const field of screen.getAllByRole("textbox"))
        expect(field).not.toHaveAttribute("readonly");
    },
  );
});
