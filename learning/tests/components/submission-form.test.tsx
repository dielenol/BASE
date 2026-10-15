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

import { SubmissionForm } from "@learning/components/assignments/submission-form";
import { saveSubmissionAction } from "@learning/lib/actions/learning";
import type { ActionState } from "@learning/lib/actions/action-state";

vi.mock("@learning/lib/actions/learning", () => ({ saveSubmissionAction: vi.fn() }));

const evidence = {
  repositoryUrl: "https://example.com/learner/repo",
  commitUrl: "https://github.com/learner/repo/commit/abc123",
  pullRequestUrl: "https://github.com/learner/repo/pull/1",
  implementationSummary:
    "요구사항을 확인한 후 입력과 저장 흐름을 구현했습니다.",
  codeExcerpt: "const result = await saveEvidence(input);",
  testEvidence: "pnpm test 실행 결과 모든 테스트 통과",
  reflection: "서버 오류가 발생해도 작성한 증거를 보존하는 것이 중요했습니다.",
};

function fillEvidence(container: HTMLElement) {
  for (const [name, value] of Object.entries(evidence)) {
    fireEvent.change(container.querySelector(`[name="${name}"]`)!, {
      target: { value },
    });
  }
}

beforeEach(() => {
  vi.mocked(saveSubmissionAction).mockReset();
  // jsdom has no layout observer; keep the real Radix checkbox and form input.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SubmissionForm", () => {
  // This checks two sequential React action/reset cycles, not response time.
  // Allow headroom for jsdom scheduling during the full repository suite.
  it("preserves evidence and checked criteria after server validation, then resubmits and clears on success", async () => {
    const user = userEvent.setup();
    vi.mocked(saveSubmissionAction)
      .mockResolvedValueOnce({
        status: "error",
        message: "입력을 확인하세요.",
        fieldErrors: {
          repositoryUrl: ["GitHub 저장소 주소를 입력하세요."],
          testEvidence: ["테스트 결과를 더 구체적으로 적으세요."],
          criteriaChecks: ["합격 기준을 다시 확인하세요."],
        },
      })
      .mockResolvedValueOnce({ status: "success", message: "저장했습니다." });
    const { container } = render(
      <SubmissionForm
        assignmentId="assignment-1"
        idempotencyKey="request-1"
        criteria={["테스트가 통과한다", "키보드로 사용할 수 있다"]}
      />,
    );
    fillEvidence(container);
    await user.click(screen.getByRole("checkbox", { name: "합격 기준 1" }));
    await user.click(screen.getByRole("button", { name: "제출 증거 저장" }));

    await screen.findByText("입력을 확인하세요.");
    for (const [name, value] of Object.entries(evidence)) {
      expect(container.querySelector(`[name="${name}"]`)).toHaveValue(value);
    }
    expect(screen.getByRole("checkbox", { name: "합격 기준 1" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "합격 기준 2" }),
    ).not.toBeChecked();
    expect(
      new FormData(container.querySelector("form")!).getAll("criteria"),
    ).toEqual(["테스트가 통과한다"]);
    expect(screen.getByLabelText("GitHub 저장소 URL")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      screen.getByLabelText("GitHub 저장소 URL"),
    ).toHaveAccessibleDescription("GitHub 저장소 주소를 입력하세요.");
    expect(screen.getByLabelText("테스트 증거")).toHaveAccessibleDescription(
      "테스트 결과를 더 구체적으로 적으세요.",
    );
    expect(
      screen.getByRole("checkbox", { name: "합격 기준 1" }),
    ).toHaveAccessibleDescription("합격 기준을 다시 확인하세요.");

    fireEvent.change(screen.getByLabelText("GitHub 저장소 URL"), {
      target: { value: "https://github.com/learner/repo" },
    });
    await user.click(screen.getByRole("button", { name: "제출 증거 저장" }));
    await screen.findByText("저장했습니다.");

    const retriedForm = vi.mocked(saveSubmissionAction).mock.calls[1][1];
    expect(retriedForm.get("implementationSummary")).toBe(
      evidence.implementationSummary,
    );
    expect(retriedForm.get("testEvidence")).toBe(evidence.testEvidence);
    expect(retriedForm.get("reflection")).toBe(evidence.reflection);
    expect(retriedForm.getAll("criteria")).toEqual(["테스트가 통과한다"]);
    expect(retriedForm.get("idempotencyKey")).toBe("request-1");
    for (const name of Object.keys(evidence)) {
      expect(container.querySelector(`[name="${name}"]`)).toHaveValue("");
    }
    expect(
      screen.getByRole("checkbox", { name: "합격 기준 1" }),
    ).not.toBeChecked();
    expect(screen.getByLabelText("GitHub 저장소 URL")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  }, 30_000);

  it("prevents duplicate clicks while saving and preserves the draft after a server failure", async () => {
    const user = userEvent.setup();
    let resolveAction!: (state: ActionState) => void;
    vi.mocked(saveSubmissionAction).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAction = resolve;
        }),
    );
    const { container } = render(
      <SubmissionForm
        assignmentId="assignment-1"
        idempotencyKey="request-1"
        criteria={["테스트가 통과한다"]}
      />,
    );
    fillEvidence(container);
    await user.click(screen.getByRole("button", { name: "제출 증거 저장" }));
    const pendingButton = screen.getByRole("button", { name: "증거 저장 중" });
    expect(pendingButton).toBeDisabled();
    expect(screen.getByLabelText("회고")).toHaveAttribute("readonly");
    expect(
      screen.getByRole("checkbox", { name: "합격 기준 1" }),
    ).toBeDisabled();
    await user.click(pendingButton);
    expect(saveSubmissionAction).toHaveBeenCalledTimes(1);

    await act(async () =>
      resolveAction({ status: "error", message: "잠시 후 다시 시도하세요." }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "제출 증거 저장" }),
      ).toBeEnabled(),
    );
    expect(screen.getByLabelText("회고")).toHaveValue(evidence.reflection);
  });
});
