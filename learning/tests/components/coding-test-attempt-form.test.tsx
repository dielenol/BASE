import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CodingTestAttemptForm } from "@learning/components/forms/coding-test-attempt-form";
import type { ActionState } from "@learning/lib/actions/action-state";
import { saveCodingTestAttemptAction } from "@learning/lib/actions/coding-tests";

vi.mock("@learning/lib/actions/coding-tests", () => ({
  saveCodingTestAttemptAction: vi.fn(),
}));

const props = {
  problemId: "coding-problem-two-sum",
  idempotencyKey: "9eae4b3f-c311-440e-83fc-a552f7635bbe",
};
const draft = {
  result: "review_needed" as const,
  language: "python" as const,
  durationMinutes: 72,
  solutionUrl: "https://example.com/solutions/two-sum",
  approach:
    "해시 맵에 앞서 본 값을 저장하고 목표와의 차이를 확인하는 전략을 사용했습니다.",
  timeComplexity: "O(n)",
  spaceComplexity: "O(n)",
  testEvidence:
    "빈 배열과 중복된 값, 음수 입력에 대해 실제 결과를 검증했습니다.",
  reflection:
    "같은 원소를 두 번 사용하는 실수를 막기 위해 조회한 뒤 값을 저장했습니다.",
};

const selectLabels = {
  result: {
    attempted: "시도함",
    review_needed: "복습 필요",
    solved: "해결함",
  },
  language: {
    typescript: "TypeScript",
    javascript: "JavaScript",
    python: "Python",
    java: "Java",
    kotlin: "Kotlin",
    other: "기타",
  },
} satisfies Record<string, Record<string, string>>;

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  name: "result",
  value: keyof (typeof selectLabels)["result"],
): Promise<void>;
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  name: "language",
  value: keyof (typeof selectLabels)["language"],
): Promise<void>;
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  name: "result" | "language",
  value: string,
) {
  const label = name === "result" ? "풀이 결과" : "언어";
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(
    await screen.findByRole("option", {
      name:
        name === "result"
          ? selectLabels.result[value as keyof typeof selectLabels.result]
          : selectLabels.language[value as keyof typeof selectLabels.language],
    }),
  );
}

async function fillDraft(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
) {
  await choose(user, "result", draft.result);
  await choose(user, "language", draft.language);
  for (const [name, value] of Object.entries(draft)) {
    if (name === "result" || name === "language") continue;
    fireEvent.change(container.querySelector(`[name="${name}"]`)!, {
      target: { value: String(value) },
    });
  }
}

function expectDraft(
  container: HTMLElement,
  expected: Record<string, string | number> = draft,
) {
  const formData = new FormData(container.querySelector("form")!);
  for (const [name, value] of Object.entries(expected)) {
    if (name === "result" || name === "language") {
      const label = name === "result" ? "풀이 결과" : "언어";
      expect(screen.getByRole("combobox", { name: label })).toHaveTextContent(
        name === "result"
          ? selectLabels.result[
              String(value) as keyof typeof selectLabels.result
            ]
          : selectLabels.language[
              String(value) as keyof typeof selectLabels.language
            ],
      );
    } else {
      expect(container.querySelector(`[name="${name}"]`)).toHaveValue(value);
    }
    expect(formData.get(name)).toBe(String(value));
  }
}

beforeEach(() => {
  vi.mocked(saveCodingTestAttemptAction).mockReset();
});
afterEach(cleanup);

describe("CodingTestAttemptForm", () => {
  it("preserves every field after a server error and submits the corrected draft on retry", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCodingTestAttemptAction)
      .mockResolvedValueOnce({
        status: "error",
        message: "테스트 증거를 확인하세요.",
        fieldErrors: { testEvidence: ["실행한 테스트 명령을 추가하세요."] },
      })
      .mockResolvedValueOnce({
        status: "success",
        message: "풀이 증거를 저장했습니다.",
      });
    const { container } = render(<CodingTestAttemptForm {...props} />);
    await fillDraft(user, container);
    await user.click(screen.getByRole("button", { name: "풀이 증거 저장" }));
    await screen.findByText("테스트 증거를 확인하세요.");
    expectDraft(container);
    expect(screen.getByLabelText("테스트 증거")).toHaveAccessibleDescription(
      "실행한 테스트 명령을 추가하세요.",
    );
    expect(screen.getByLabelText("테스트 증거")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    const corrected = {
      ...draft,
      testEvidence: `${draft.testEvidence} pytest tests/test_two_sum.py를 실행했습니다.`,
    };
    fireEvent.change(screen.getByLabelText("테스트 증거"), {
      target: { value: corrected.testEvidence },
    });
    await user.click(screen.getByRole("button", { name: "풀이 증거 저장" }));
    await screen.findByText("풀이 증거를 저장했습니다.");
    const submitted = vi.mocked(saveCodingTestAttemptAction).mock.calls[1][1];
    for (const [name, value] of Object.entries({ ...corrected, ...props }))
      expect(submitted.get(name)).toBe(String(value));
    expectDraft(container, corrected);
    expect(screen.getByLabelText("테스트 증거")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  it("retains edits on equivalent server props and uses refreshed saved values and request keys", async () => {
    const user = userEvent.setup();
    vi.mocked(saveCodingTestAttemptAction).mockResolvedValue({
      status: "success",
      message: "저장했습니다.",
    });
    const { container, rerender } = render(
      <CodingTestAttemptForm {...props} previousAttempt={draft} />,
    );
    const unsaved = `${draft.approach} 추가 반례도 확인하겠습니다.`;
    fireEvent.change(screen.getByLabelText("풀이 전략"), {
      target: { value: unsaved },
    });
    const nextKey = "3076a4be-bd2a-4ca1-b014-5f690bf69f27";
    rerender(
      <CodingTestAttemptForm {...props} previousAttempt={{ ...draft }} />,
    );
    expect(screen.getByLabelText("풀이 전략")).toHaveValue(unsaved);
    await user.click(screen.getByRole("button", { name: "풀이 증거 저장" }));
    await screen.findByText("저장했습니다.");
    expect(
      vi
        .mocked(saveCodingTestAttemptAction)
        .mock.calls[0][1].get("idempotencyKey"),
    ).toBe(props.idempotencyKey);

    const refreshed = {
      ...draft,
      approach: unsaved.trim(),
      durationMinutes: 90,
      language: "typescript",
    };
    rerender(
      <CodingTestAttemptForm
        {...props}
        idempotencyKey={nextKey}
        previousAttempt={refreshed}
      />,
    );
    expectDraft(container, refreshed);
    expect(screen.getByText("저장했습니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "풀이 증거 저장" }));
    await screen.findByText("저장했습니다.");
    expect(
      vi
        .mocked(saveCodingTestAttemptAction)
        .mock.calls[1][1].get("idempotencyKey"),
    ).toBe(nextKey);
    expectDraft(container, refreshed);

    rerender(
      <CodingTestAttemptForm
        problemId="coding-problem-other"
        idempotencyKey={nextKey}
      />,
    );
    expect(screen.getByLabelText("풀이 전략")).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "언어" })).toHaveTextContent(
      "TypeScript",
    );
    expect(
      new FormData(container.querySelector("form")!).get("problemId"),
    ).toBe("coding-problem-other");
  });

  it("locks draft editing and duplicate submission while the action is pending", async () => {
    const user = userEvent.setup();
    let resolveAction!: (state: ActionState) => void;
    vi.mocked(saveCodingTestAttemptAction).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAction = resolve;
        }),
    );
    const { container } = render(
      <CodingTestAttemptForm
        {...props}
        practiceEvidence={{
          language: "javascript",
          testEvidence: "브라우저 전체 테스트 3/3 통과 결과를 확인했습니다.",
        }}
      />,
    );
    await fillDraft(user, container);
    await user.click(screen.getByRole("button", { name: "풀이 증거 저장" }));
    expect(screen.getByRole("button", { name: "풀이 저장 중" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
    for (const field of screen.getAllByRole("textbox"))
      expect(field).toHaveAttribute("readonly");
    expect(screen.getByRole("spinbutton")).toHaveAttribute("readonly");
    for (const field of screen.getAllByRole("combobox"))
      expect(field).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "풀이 저장 중" }));
    expect(saveCodingTestAttemptAction).toHaveBeenCalledTimes(1);
    const submitted = vi.mocked(saveCodingTestAttemptAction).mock.calls[0][1];
    expect(submitted.get("result")).toBe(draft.result);
    expect(submitted.get("language")).toBe(draft.language);

    await act(async () =>
      resolveAction({ status: "error", message: "다시 시도하세요." }),
    );
    await screen.findByText("다시 시도하세요.");
    expectDraft(container);
    expect(
      screen.getByRole("button", { name: "풀이 증거 저장" }),
    ).toBeEnabled();
    for (const field of screen.getAllByRole("textbox"))
      expect(field).not.toHaveAttribute("readonly");
    for (const field of screen.getAllByRole("combobox"))
      expect(field).toBeEnabled();
  });
  it("imports only language and test evidence on an explicit click and disables stale evidence", async () => {
    const user = userEvent.setup();
    const practiceEvidence = {
      language: "javascript" as const,
      testEvidence:
        "전체 테스트 3/3 통과: 정상 입력과 경계값의 실제 결과를 확인했습니다.",
    };
    const { container, rerender } = render(
      <CodingTestAttemptForm
        {...props}
        previousAttempt={draft}
        practiceEvidence={practiceEvidence}
      />,
    );
    expectDraft(container);
    await user.click(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    );
    expectDraft(container, { ...draft, ...practiceEvidence });
    rerender(<CodingTestAttemptForm {...props} previousAttempt={draft} />);
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
    expectDraft(container, { ...draft, ...practiceEvidence });
  });
});
