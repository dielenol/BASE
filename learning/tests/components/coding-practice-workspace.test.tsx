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
import { CodingPracticeWorkspace } from "@learning/components/coding-tests/coding-practice-workspace";
import type { PracticeProblem } from "@learning/lib/coding-tests/practice-catalog";
import {
  runPractice,
  type PracticeRunResult,
} from "@learning/lib/coding-tests/practice-runner";
import {
  readPracticeDraft,
  savePracticeDraft,
  savePracticeSnapshot,
} from "@learning/lib/coding-tests/practice-storage";
vi.mock("@learning/lib/coding-tests/practice-runner", () => ({
  runPractice: vi.fn(),
}));
vi.mock("@learning/lib/actions/coding-tests", () => ({
  saveCodingTestAttemptAction: vi.fn(),
}));
const problem: PracticeProblem = {
  id: "practice-one",
  functionName: "solve",
  starterCode: {
    javascript: "function solve(x) { return x; }",
    typescript: "function solve(x: number): number { return x; }",
  },
  cases: [
    { id: "example", label: "예제", args: [1], expected: 1, example: true },
    { id: "edge", label: "경계값", args: [0], expected: 0 },
  ],
};
const props = { problem, userId: "person-a", idempotencyKey: "key" };
const passed: PracticeRunResult = {
  status: "completed",
  durationMs: 4,
  logs: ["실행됨"],
  cases: problem.cases.map((entry) => ({
    id: entry.id,
    label: entry.label,
    status: "passed",
    input: JSON.stringify(entry.args),
    expected: JSON.stringify(entry.expected),
    actual: JSON.stringify(entry.expected),
    durationMs: 1,
  })),
};
beforeEach(() => {
  localStorage.clear();
  vi.mocked(runPractice).mockReset().mockResolvedValue(passed);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
async function ready() {
  await waitFor(() => expect(screen.getByLabelText("풀이 코드")).toBeEnabled());
}
describe("CodingPracticeWorkspace", () => {
  it("loads account-owned drafts, keeps edits during quota failures and separates the next account", async () => {
    savePracticeDraft(
      localStorage,
      "person-a",
      problem.id,
      "typescript",
      "my saved draft",
    );
    const { rerender } = render(<CodingPracticeWorkspace {...props} />);
    await ready();
    expect(screen.getByLabelText("풀이 코드")).toHaveValue("my saved draft");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "my unsaved draft" },
    });
    expect(screen.getByLabelText("풀이 코드")).toHaveValue("my unsaved draft");
    expect(screen.getByRole("alert")).toHaveTextContent("코드는 화면에 유지");
    rerender(<CodingPracticeWorkspace {...props} userId="person-b" />);
    await ready();
    expect(screen.getByLabelText("풀이 코드")).toHaveValue(
      problem.starterCode.typescript,
    );
  });
  it("rejects malformed saved drafts without overwriting existing storage after editing", async () => {
    savePracticeDraft(
      localStorage,
      props.userId,
      problem.id,
      "typescript",
      "safe",
    );
    const key = localStorage.key(0)!;
    localStorage.setItem(key, "bad json");
    render(<CodingPracticeWorkspace {...props} />);
    await ready();
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "new local draft" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("자동 저장을 중지");
    expect(localStorage.getItem(key)).toBe("bad json");
    expect(screen.getByLabelText("풀이 코드")).toHaveValue("new local draft");
  });
  it("distinguishes examples, full grading and custom output and invalidates imported evidence after editing", async () => {
    const user = userEvent.setup();
    render(<CodingPracticeWorkspace {...props} />);
    await ready();
    await user.click(screen.getByRole("button", { name: "예제 실행" }));
    await waitFor(() => expect(runPractice).toHaveBeenCalledTimes(1));
    expect(vi.mocked(runPractice).mock.calls[0][0].cases).toEqual([
      problem.cases[0],
    ]);
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "전체 테스트 채점" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
      ).toBeEnabled(),
    );
    expect(vi.mocked(runPractice).mock.calls[1][0].cases).toBeUndefined();
    fireEvent.change(screen.getByLabelText("풀이 전략"), {
      target: { value: "직접 작성한 전략" },
    });
    await user.click(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    );
    expect(
      (screen.getByLabelText("테스트 증거") as HTMLTextAreaElement).value,
    ).toContain("전체 테스트: 2/2 통과");
    expect(screen.getByLabelText("풀이 전략")).toHaveValue("직접 작성한 전략");
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "changed" },
    });
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
    expect(screen.queryByText("실행됨")).not.toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText("직접 입력할 함수 인수 (JSON 배열)"),
      { target: { value: '{"value":1}' } },
    );
    await user.click(screen.getByRole("button", { name: "직접 입력 실행" }));
    expect(screen.getByRole("alert")).toHaveTextContent("JSON 배열");
    fireEvent.change(
      screen.getByLabelText("직접 입력할 함수 인수 (JSON 배열)"),
      { target: { value: "[[2,3],4]" } },
    );
    await user.click(screen.getByRole("button", { name: "직접 입력 실행" }));
    await waitFor(() => expect(runPractice).toHaveBeenCalledTimes(3));
    expect(vi.mocked(runPractice).mock.calls[2][0].cases).toEqual([
      { id: "custom", label: "직접 입력", args: [[2, 3], 4] },
    ]);
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
  });
  it("keeps language drafts independent and never imports failed grading as completed evidence", async () => {
    const user = userEvent.setup();
    vi.mocked(runPractice).mockResolvedValue({
      ...passed,
      cases: [
        { ...passed.cases[0], status: "failed", actual: "wrong" },
        passed.cases[1],
      ],
    });
    render(<CodingPracticeWorkspace {...props} />);
    await ready();
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "my TypeScript draft" },
    });
    await user.click(screen.getByRole("button", { name: "전체 테스트 채점" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "전체 테스트 채점" }),
      ).toBeEnabled(),
    );
    expect(
      screen.getByRole("button", { name: "최근 채점 결과 가져오기" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("combobox", { name: "실행 언어" }));
    await user.click(await screen.findByRole("option", { name: "JavaScript" }));
    expect(screen.getByLabelText("풀이 코드")).toHaveValue(
      problem.starterCode.javascript,
    );
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "my JavaScript draft" },
    });
    await user.click(screen.getByRole("combobox", { name: "실행 언어" }));
    await user.click(await screen.findByRole("option", { name: "TypeScript" }));
    expect(screen.getByLabelText("풀이 코드")).toHaveValue(
      "my TypeScript draft",
    );
    expect(
      readPracticeDraft(localStorage, props.userId, problem.id, "javascript"),
    ).toBe("my JavaScript draft");
    expect(
      readPracticeDraft(localStorage, props.userId, problem.id, "typescript"),
    ).toBe("my TypeScript draft");
  });

  it("aborts running work on stop and unmount and ignores late results", async () => {
    const user = userEvent.setup();
    let complete!: (result: PracticeRunResult) => void;
    vi.mocked(runPractice).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const { unmount } = render(<CodingPracticeWorkspace {...props} />);
    await ready();
    await user.click(screen.getByRole("button", { name: "전체 테스트 채점" }));
    await waitFor(() => expect(runPractice).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("풀이 코드")).toBeDisabled();
    const first = vi.mocked(runPractice).mock.calls[0][0].signal!;
    await user.click(screen.getByRole("button", { name: "실행 중단" }));
    expect(first.aborted).toBe(true);
    fireEvent.change(screen.getByLabelText("풀이 코드"), {
      target: { value: "newer draft" },
    });
    await act(async () => complete(passed));
    expect(screen.getByLabelText("풀이 코드")).toHaveValue("newer draft");
    expect(screen.queryByText("실행됨")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "예제 실행" }));
    await waitFor(() => expect(runPractice).toHaveBeenCalledTimes(2));
    const second = vi.mocked(runPractice).mock.calls[1][0].signal!;
    unmount();
    expect(second.aborted).toBe(true);
  });
  it("restores a submitted snapshot only after confirming replacement of the current language draft", async () => {
    const user = userEvent.setup();
    savePracticeSnapshot(localStorage, props.userId, problem.id, {
      id: "old",
      code: "old submitted code",
      language: "javascript",
      date: "2026-10-19T00:00:00Z",
      result: passed,
    });
    render(<CodingPracticeWorkspace {...props} />);
    await ready();
    await user.click(screen.getByRole("button", { name: /제출 코드 복원/ }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(screen.getByLabelText("풀이 코드")).toHaveValue(
      problem.starterCode.typescript,
    );
    await user.click(screen.getByRole("button", { name: "초안 교체" }));
    expect(screen.getByLabelText("풀이 코드")).toHaveValue(
      "old submitted code",
    );
    expect(
      screen.getByRole("combobox", { name: "실행 언어" }),
    ).toHaveTextContent("JavaScript");
    expect(
      readPracticeDraft(localStorage, props.userId, problem.id, "javascript"),
    ).toBe("old submitted code");
  });
});
