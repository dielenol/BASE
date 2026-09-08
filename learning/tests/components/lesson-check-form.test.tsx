import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@learning/lib/actions/learning", () => ({
  submitLessonCheckAction: vi.fn(async () => ({
    status: "error",
    message: "해설을 읽고 다시 설명해 보세요.",
    lessonCheck: {
      score: 0,
      passed: false,
      feedback: [
        {
          questionId: "check-1",
          correct: false,
          correctOptionId: "a",
          explanation: "버튼은 키보드 동작을 제공합니다.",
        },
      ],
    },
  })),
}));

import { LessonCheckForm } from "@learning/components/forms/lesson-check-form";

afterEach(cleanup);

it("identifies the correct answer by its text after choices are reordered", async () => {
  const user = userEvent.setup();
  render(
    <LessonCheckForm
      lessonId="lesson-test"
      questions={[
        {
          id: "check-1",
          prompt: "버튼의 의미는?",
          options: [
            { id: "c", label: "색상이 있는 요소" },
            { id: "a", label: "키보드로 실행할 수 있는 컨트롤" },
            { id: "b", label: "텍스트를 감싸는 요소" },
          ],
        },
      ]}
    />,
  );
  await user.click(screen.getByRole("radio", { name: "색상이 있는 요소" }));
  await user.click(screen.getByRole("button", { name: "확인 문제 제출" }));
  expect(
    await screen.findByText(/정답: 키보드로 실행할 수 있는 컨트롤/),
  ).toBeVisible();
  expect(screen.queryByText(/정답은 A입니다/)).not.toBeInTheDocument();
});
