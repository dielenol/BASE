/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoSummonPlanner } from "./summon-planner";
import { emptyFgoSummonPlanning, newFgoSummonTarget, type FgoSummonPlanning } from "@/modules/fgo/summon-types";

Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function mount(initial: FgoSummonPlanning) {
  const validity = vi.fn();
  let current = initial;
  function Harness() {
    const [planning, setPlanning] = useState(initial);
    current = planning;
    return h(FgoSummonPlanner, { planning, disabled: false, onChange: setPlanning, onInputValidityChange: validity });
  }
  render(h(Harness));
  return { validity, current: () => current };
}

describe("FgoSummonPlanner", () => {
  it("defers projections without a baseline and lets income and target budgets be edited without a catalog", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-23T00:00:00Z"));
    const state = mount(emptyFgoSummonPlanning());
    expect(screen.getByText(/재화 기준일을 선택하면/)).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "수급 추가" }));
    await user.click(screen.getByRole("button", { name: "목표 추가" }));
    fireEvent.change(screen.getByLabelText("현재 성정석"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("수급 1 성정석"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("수급 1 성정편"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("목표 1 성정석 예산"), { target: { value: "300" } });
    fireEvent.change(screen.getByLabelText("목표 1 호부 예산"), { target: { value: "10" } });
    expect(state.current().wallet.quartz).toBe(30);
    expect(state.current().income[0]).toMatchObject({ quartz: 12, fragments: 7 });
    expect(state.current().targets[0]).toMatchObject({ quartz: 300, tickets: 10, guarantee: false, ratePercent: 0.8 });
    expect(screen.queryByLabelText("목표 픽업 예상 결과")).not.toBeInTheDocument();
    screen.getByRole("combobox", { name: "수급 1 반복" }).focus();
    await user.keyboard("{ArrowDown}{End}{Enter}");
    expect(state.current().income[0].frequency).toBe("monthly");
  });

  it("renders actual available pulls, shortages, probability and guarantee details", async () => {
    const plan = emptyFgoSummonPlanning();
    plan.wallet = { asOfDate: "2026-10-23", quartz: 30, tickets: 0, fragments: 7 };
    plan.targets = [{ ...newFgoSummonTarget(crypto.randomUUID(), "2026-10-25", "준비 중 픽업"), quartz: 300, tickets: 2 }];
    mount(plan);
    const result = screen.getByLabelText("준비 중 픽업 예상 결과");
    expect(within(result).getByText("11회 (기본 10 + 보너스 1)")).toBeVisible();
    expect(within(result).getByText("112회")).toBeVisible();
    expect(within(result).getByText(/예산 부족 · 성정석 269개 \/ 호부 2장/)).toBeVisible();
    expect(within(result).getByText("적용하지 않음")).toBeVisible();
    await userEvent.click(screen.getByRole("checkbox", { name: "목표 1 확정 보장 적용" }));
    expect(within(result).getByText(/계획 내 미도달 · 330회 필요/)).toBeVisible();
  });

  it("retains an unfinished probability when another field is edited and blocks saving until corrected", async () => {
    const plan = emptyFgoSummonPlanning();
    plan.wallet.asOfDate = "2026-10-23";
    plan.targets = [newFgoSummonTarget(crypto.randomUUID(), "2026-10-25")];
    const state = mount(plan);
    const rate = screen.getByRole("textbox", { name: "목표 1 픽업 확률 (%)" });
    fireEvent.change(rate, { target: { value: "0.12345" } });
    expect(rate).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(state.validity).toHaveBeenLastCalledWith(false));
    const user = userEvent.setup();
    await user.clear(screen.getByRole("textbox", { name: "목표 1 이름" }));
    await user.type(screen.getByRole("textbox", { name: "목표 1 이름" }), "다른 이름");
    expect(rate).toHaveValue("0.12345");
    expect(screen.queryByLabelText("다른 이름 예상 결과")).not.toBeInTheDocument();
    fireEvent.change(rate, { target: { value: "0.1234" } });
    expect(state.current().targets[0].ratePercent).toBe(0.1234);
    await waitFor(() => expect(state.validity).toHaveBeenLastCalledWith(true));
    expect(screen.getByLabelText("다른 이름 예상 결과")).toBeVisible();
  });

  it("refreshes the displayed rate when the same target receives its saved server value", () => {
    const plan = emptyFgoSummonPlanning();
    plan.targets = [newFgoSummonTarget(crypto.randomUUID(), "2026-10-25")];
    const onChange = vi.fn();
    const props = { disabled: false, onChange, onInputValidityChange: vi.fn() };
    const view = render(h(FgoSummonPlanner, { ...props, planning: plan }));
    const rate = screen.getByRole("textbox", { name: "목표 1 픽업 확률 (%)" });
    fireEvent.change(rate, { target: { value: "1.2" } });
    const edited = onChange.mock.lastCall![0] as FgoSummonPlanning;
    view.rerender(h(FgoSummonPlanner, { ...props, planning: edited }));
    expect(rate).toHaveValue("1.2");
    // Reload can remount the previous account before the server GET finishes.
    // The server then updates the same target ID without another remount.
    view.rerender(h(FgoSummonPlanner, { ...props, planning: plan }));
    expect(rate).toHaveValue("0.8");
    fireEvent.change(rate, { target: { value: "0.12345" } });
    view.rerender(h(FgoSummonPlanner, { ...props, planning: { ...plan, wallet: { ...plan.wallet, quartz: 10 } } }));
    expect(rate).toHaveValue("0.12345");
  });

  it("clears the hidden recurrence end when switching to once so a later date stays valid", async () => {
    const plan = emptyFgoSummonPlanning();
    plan.income = [{ id: crypto.randomUUID(), title: "주간 보상", date: "2026-10-24", frequency: "weekly", until: "2026-10-31", quartz: 3, tickets: 0, fragments: 0 }];
    const state = mount(plan);
    const user = userEvent.setup();
    const frequency = screen.getByRole("combobox", { name: "수급 1 반복" });
    frequency.focus();
    await user.keyboard("{ArrowDown}{End}{Enter}");
    expect(state.current().income[0]).toMatchObject({ frequency: "monthly", until: "2026-10-31" });
    frequency.focus();
    await user.keyboard("{ArrowDown}{Home}{Enter}");
    expect(state.current().income[0]).toMatchObject({ frequency: "once", until: null });
    expect(screen.getByRole("button", { name: "수급 1 종료일" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "수급 1 시작일" }));
    await user.click(screen.getByRole("button", { name: "다음 달" }));
    await user.click(screen.getByRole("button", { name: "2026년 11월 1일 선택" }));
    expect(state.current().income[0]).toMatchObject({ date: "2026-11-01", until: null });
    await waitFor(() => expect(state.validity).toHaveBeenLastCalledWith(true));
    expect(screen.queryByText("입력 내용을 확인해 주세요")).not.toBeInTheDocument();
  });

  it("shows invalid titles and date bounds and confirms target deletion", async () => {
    const plan = emptyFgoSummonPlanning();
    plan.targets = [newFgoSummonTarget(crypto.randomUUID(), "2026-10-25")];
    const state = mount(plan);
    const user = userEvent.setup();
    await user.clear(screen.getByRole("textbox", { name: "목표 1 이름" }));
    await waitFor(() => expect(state.validity).toHaveBeenLastCalledWith(false));
    expect(screen.getByText("입력 내용을 확인해 주세요")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "삭제" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "계속" }));
    expect(state.current().targets).toHaveLength(0);
    await waitFor(() => expect(state.validity).toHaveBeenLastCalledWith(true));
  });
});
