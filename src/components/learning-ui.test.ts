/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  pathname: "/learning/workshops/week-03",
}));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@/components/intent-prefetch-link", () => ({
  IntentPrefetchLink: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => h("a", { href, ...props }, children),
}));
vi.mock("@/components/pending-link-indicator", () => ({
  PendingLinkIndicator: ({ fallback }: { fallback: React.ReactNode }) =>
    fallback,
}));
vi.mock("@learning/lib/actions/coding-tests", () => ({
  saveCodingTestAttemptAction: vi.fn(async () => ({
    status: "error",
    message: "연습용 검증 오류",
  })),
}));
vi.mock("@learning/lib/actions/learning", () => ({
  submitLessonCheckAction: vi.fn(),
  completeOnboardingAction: vi.fn(),
  saveWeeklyReviewAction: vi.fn(),
}));

import { LearningNavigation } from "@/components/learning-navigation";
import { CodingTestAttemptForm } from "@learning/components/forms/coding-test-attempt-form";
import { LessonCheckForm } from "@learning/components/forms/lesson-check-form";
import { OnboardingChecklistForm } from "@learning/components/forms/onboarding-checklist-form";
import { saveCodingTestAttemptAction } from "@learning/lib/actions/coding-tests";
import { WeeklyReviewForm } from "@learning/components/forms/weekly-review-form";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(cleanup);

describe("Life OS learning UI integration", () => {
  it("keeps all section destinations including languages and expands the mobile menu", () => {
    const { container } = render(h(LearningNavigation));
    const toggle = screen.getByRole("button", { name: "학습 메뉴" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("link")).toHaveLength(11);
    expect(screen.getByRole("link", { name: "언어 학습" })).toHaveAttribute("href", "/learning/languages");
    expect(screen.getByRole("link", { name: "커리큘럼" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const homework = screen.getByRole("link", { name: "과제" });
    expect(homework).toHaveAttribute("href", "/learning/assignments");
    homework.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(homework);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector("main")).toBeNull();
  });

  it("shared Select changes the named result and preserves the controlled draft on form reset", async () => {
    const { container } = render(
      h(CodingTestAttemptForm, {
        problemId: "p1",
        idempotencyKey: "attempt-key",
      }),
    );
    const form = container.querySelector("form")!;
    expect(new FormData(form).get("result")).toBe("attempted");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "풀이 결과" }), {
      key: "ArrowDown",
    });
    const solved = await screen.findByRole("option", { name: "해결함" });
    fireEvent.keyDown(solved, { key: "Enter" });
    await waitFor(() =>
      expect(new FormData(form).get("result")).toBe("solved"),
    );
    fireEvent.change(screen.getByLabelText("풀이 전략"), {
      target: { value: "실패 뒤에도 남아야 하는 풀이 초안입니다." },
    });
    const reset = new Event("reset", { bubbles: true, cancelable: true });
    form.dispatchEvent(reset);
    expect(reset.defaultPrevented).toBe(true);
    const data = new FormData(form);
    expect(data.get("problemId")).toBe("p1");
    expect(data.get("idempotencyKey")).toBe("attempt-key");
    expect(data.get("result")).toBe("solved");
    expect(data.get("approach")).toContain("실패 뒤에도");
  });

  it("submits both controlled selects after refreshed saved props and retains them after an action error", async () => {
    const saved = {
      result: "review_needed" as const,
      language: "python",
      durationMinutes: 72,
      solutionUrl: "https://example.com/solution",
      approach:
        "해시 맵에서 이전 입력을 조회하고 중복 원소를 검증하는 전략입니다.",
      timeComplexity: "O(n)",
      spaceComplexity: "O(n)",
      testEvidence:
        "빈 배열과 음수와 중복된 입력을 실제로 실행해 결과를 확인했습니다.",
      reflection:
        "같은 원소를 두 번 사용하는 실수를 막도록 조회 뒤 값을 저장했습니다.",
    };
    const { container, rerender } = render(
      h(CodingTestAttemptForm, {
        problemId: "p1",
        idempotencyKey: "key1",
        previousAttempt: saved,
      }),
    );
    const refreshed = { ...saved, language: "typescript", durationMinutes: 90 };
    rerender(
      h(CodingTestAttemptForm, {
        problemId: "p1",
        idempotencyKey: "key2",
        previousAttempt: refreshed,
      }),
    );
    const form = container.querySelector("form")!;
    expect(new FormData(form).getAll("result")).toEqual(["review_needed"]);
    expect(new FormData(form).getAll("language")).toEqual(["typescript"]);
    vi.mocked(saveCodingTestAttemptAction).mockClear();
    fireEvent.submit(form);
    await screen.findByText("연습용 검증 오류");
    const sent = vi.mocked(saveCodingTestAttemptAction).mock.calls[0][1];
    expect(sent.get("result")).toBe("review_needed");
    expect(sent.get("language")).toBe("typescript");
    expect(sent.get("idempotencyKey")).toBe("key2");
    expect(new FormData(form).getAll("result")).toEqual(["review_needed"]);
    expect(new FormData(form).getAll("language")).toEqual(["typescript"]);
  });

  it("lesson radio groups submit one answer per question with the original field names", () => {
    const { container } = render(
      h(LessonCheckForm, {
        lessonId: "lesson1",
        questions: [
          {
            id: "q1",
            prompt: "어떤 응답인가요?",
            options: [
              { id: "a", label: "인증 실패" },
              { id: "b", label: "정상 응답" },
            ],
          },
        ],
      }),
    );
    const form = container.querySelector("form")!;
    fireEvent.click(screen.getByRole("radio", { name: "정상 응답" }));
    expect(new FormData(form).getAll("answer:q1")).toEqual(["b"]);
    fireEvent.click(screen.getByRole("radio", { name: "인증 실패" }));
    expect(new FormData(form).getAll("answer:q1")).toEqual(["a"]);
    expect(new FormData(form).get("lessonId")).toBe("lesson1");
  });

  it("onboarding shared checkboxes keep native on values and weekly radio changes keep numeric form values", () => {
    const checklist = render(h(OnboardingChecklistForm, { completed: false }));
    const form = checklist.container.querySelector("form")!;
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.length).toBeGreaterThan(0);
    for (const checkbox of boxes) fireEvent.click(checkbox);
    const values = [...new FormData(form).values()];
    expect(values).toHaveLength(boxes.length);
    expect(values.every((value) => value === "on")).toBe(true);
    checklist.unmount();
    const review = render(
      h(WeeklyReviewForm, {
        defaults: {
          wins: "진행한 학습",
          blockers: "막힌 부분",
          nextPlan: "다음 계획",
          energyScore: 3,
        },
      }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "5점" }));
    expect(
      new FormData(review.container.querySelector("form")!).get("energyScore"),
    ).toBe("5");
  });
});
