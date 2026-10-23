/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusLunacyPlanner } from "@/components/limbus/lunacy-planner";
import { createLunacyPlan } from "@/modules/limbus/lunacy";
import { createEmptyLimbusWorkspace, type LimbusWorkspace } from "@/modules/limbus/workspace";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(disabled = false, empty = false) {
  const state = createEmptyLimbusWorkspace();
  state.resources.lunacy = 1300;
  if (!empty) state.lunacyPlan = { ...createLunacyPlan("2026-10-23", 0), targetDate: "2026-10-29", targetDraws: 10 };
  const changed = vi.fn();
  function Harness() {
    const [value, setValue] = useState(state);
    return h(LimbusLunacyPlanner, { state: value, disabled, onChange: (next: LimbusWorkspace) => { changed(next); setValue(next); } });
  }
  render(h(Harness));
  return changed;
}

describe("Limbus lunacy schedule interactions", () => {
  it("creates an explicit balance snapshot and leaves current resources untouched", () => {
    const changed = setup(false, true);
    fireEvent.click(screen.getByRole("button", { name: "광기 계획 만들기" }));
    expect(changed.mock.lastCall?.[0].lunacyPlan.startingBalance).toBe(1300);
    expect(changed.mock.lastCall?.[0].resources.lunacy).toBe(1300);
  });

  it("adds, edits and removes an assumed weekly payment and updates the forecast", () => {
    const changed = setup();
    fireEvent.click(screen.getByRole("button", { name: "주간 보너스 예시" }));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "일정 추가" }));
    expect(changed.mock.lastCall?.[0].lunacyPlan.entries).toHaveLength(1);
    const forecast = screen.getByRole("region", { name: "광기 예상 잔액" });
    expect(within(forecast).getByText("+750")).toBeVisible();
    expect(within(forecast).getByText("550")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "주간 보너스 (750 가정) 수정" }));
    fireEvent.change(screen.getByLabelText("일정 광기 금액"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "일정 수정 적용" }));
    expect(changed.mock.lastCall?.[0].lunacyPlan.entries).toHaveLength(1);
    expect(within(forecast).getByText("+500")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "주간 보너스 (750 가정) 삭제" }));
    expect(changed.mock.lastCall?.[0].lunacyPlan.entries).toHaveLength(0);
    expect(screen.getByText("등록된 일정이 없습니다.")).toBeVisible();
  });

  it("loads owned lunacy only on demand and exposes date-by-date balances", () => {
    const changed = setup();
    fireEvent.click(screen.getByRole("button", { name: "보유 광기 불러오기" }));
    expect(changed.mock.lastCall?.[0].lunacyPlan.startingBalance).toBe(1300);
    fireEvent.click(screen.getByRole("button", { name: /날짜별 잔액 보기/ }));
    expect(screen.getByText("2026-10-23")).toBeVisible();
    expect(screen.getAllByText("잔액 1,300")).toHaveLength(7);
  });

  it("does not submit invalid or disabled edits", () => {
    const changed = setup();
    fireEvent.click(screen.getByRole("button", { name: "일정 추가" }));
    expect(changed).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "주간 보너스 예시" }));
    fireEvent.change(screen.getByLabelText("일정 광기 금액"), { target: { value: "10000000000" } });
    fireEvent.click(screen.getByRole("button", { name: "일정 추가" }));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "입력 초기화" }));
    expect(screen.getByLabelText("일정 광기 금액")).toHaveValue("0");
    cleanup();
    const locked = setup(true);
    expect(screen.getByRole("button", { name: "일정 추가" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "계획 시작일" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "보유 광기 불러오기" }));
    expect(locked).not.toHaveBeenCalled();
  });
});
