import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { PracticeAnswer } from "@learning/components/languages/practice-answer";

afterEach(cleanup);

describe("PracticeAnswer", () => {
  it("keeps the answer out of the DOM until opened and removes it again when hidden", async () => {
    render(<PracticeAnswer answer={"① She works late.\n② Does she work late?"} />);
    expect(screen.queryByText(/She works late/)).toBeNull();
    const trigger = screen.getByRole("button", { name: "정답·이유 보기" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    expect(screen.getByText(/She works late/)).toBeVisible();
    const hide = screen.getByRole("button", { name: "정답 숨기기" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(hide);
    expect(screen.queryByText(/She works late/)).toBeNull();
    expect(screen.getByRole("button", { name: "정답·이유 보기" })).toBeInTheDocument();
  });

  it("describes the shared button label with its own prompt", () => {
    render(<><p id="card-prompt">① M의 소문자 ② b의 대문자를 쓴다.</p><PracticeAnswer answer="m / B" describedBy="card-prompt" /></>);
    expect(screen.getByRole("button", { name: "정답·이유 보기" })).toHaveAccessibleDescription("① M의 소문자 ② b의 대문자를 쓴다.");
  });
});
