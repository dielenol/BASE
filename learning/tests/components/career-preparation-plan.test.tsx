import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { CareerPreparationPlan } from "@learning/components/career/career-preparation-plan";

afterEach(cleanup);

describe("career preparation plan", () => {
  it("opens the schedule by keyboard and exposes real learning destinations", async () => {
    const user = userEvent.setup();
    render(<CareerPreparationPlan now={new Date("2026-09-21T00:00:00Z")} />);
    expect(screen.getByText(/지금 계획할 구간: 2026.9~10/)).toBeVisible();
    const trigger = screen.getByRole("button", { name: /요일별 2시간 배분/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("heading", { name: "한 주 14시간 사용하기" })).toBeVisible();
    expect(screen.getByRole("link", { name: "낯선 코드 실기" })).toHaveAttribute("href", "/learning/workshops/guided-activity-frontend-codebase-interview");
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("asks for a new target after the deadline instead of showing automatic success", () => {
    render(<CareerPreparationPlan now={new Date("2028-04-01T00:00:00Z")} />);
    expect(screen.getByText(/계획 기간이 끝났습니다/)).toBeVisible();
    expect(screen.queryByText(/지금 계획할 구간:/)).toBeNull();
  });
});
