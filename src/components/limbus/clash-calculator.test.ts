/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusClashCalculator } from "./clash-calculator";
import type { LimbusCatalog, LimbusIdentityStage, LimbusSkill } from "@/modules/limbus/types";

const skill: LimbusSkill = { id: "skill", name: "단계별 스킬", basePower: 4, coinPower: 3, coins: 2, description: "[적중 시] 조건에 따라 코인 재사용", attackType: "slash", defenseType: "attack", levelCorrection: 3, coinTypes: ["normal", "unbreakable"] };
const stage = (number: number, skills: LimbusSkill[]): LimbusIdentityStage => ({ stage: number, skills, passive: "", supportPassive: "", hp: { base: 100, level: 3 }, speed: [3, 6], resistances: {}, defenseCorrection: 0, staggerThresholds: [] });
const catalog: LimbusCatalog = {
  metadata: { version: "test", importedAt: "2026-10-23", updatedAt: "2026-10-23", sources: [] },
  identities: [{ id: "identity", name: "단계 인격", nameEn: "Identity", image: "", localization: "ko", sinnerId: 1, rarity: 3, season: "1", keywords: [], skills: [skill], passive: "", supportPassive: "", stages: [stage(3, [{ ...skill, basePower: 7, uptie: 3 }]), stage(4, [{ ...skill, basePower: 9, uptie: 4 }])] }],
  egos: [{ id: "ego", name: "시험 E.G.O", nameEn: "EGO", image: "", localization: "ko", sinnerId: 2, rank: "HE", keywords: [], resourceCost: {}, sanityCost: 20, awakening: skill, passive: "", stages: [{ stage: 4, awakeningSkills: [{ ...skill, id: "awakening", name: "각성 스킬", basePower: 12, uptie: 4 }], corrosionSkills: [{ ...skill, id: "corrosion", name: "침식 스킬", basePower: 30, coinPower: -10, uptie: 4 }], resourceCost: {}, sanityCost: 20, passive: "" }] }],
  gifts: [], themePacks: [], choiceEvents: [], growth: { levelCap: 65, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", { configurable: true, value: () => false });
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function change(label: string, value: string) { fireEvent.change(screen.getByLabelText(label), { target: { value } }); }
function result(name: string) { return screen.getByText(name, { selector: "dt" }).parentElement!; }

describe("Limbus precise clash calculator", () => {
  it("preserves negative drafts, consumes paralysis, and explains both unverified rule assumptions", () => {
    render(h(LimbusClashCalculator, { catalog }));
    change("아군 코인 위력", "-3");
    change("아군 정신력", "-45");
    expect(screen.getByLabelText("아군 코인 위력")).toHaveValue(-3);
    expect(screen.getByLabelText("아군 정신력")).toHaveValue(-45);
    change("아군 마비 횟수", "-1");
    expect(screen.getByLabelText("아군 마비 횟수")).toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(screen.getByLabelText("아군 마비 횟수"));
    expect(screen.getByLabelText("아군 마비 횟수")).toHaveValue(0);
    for (const label of ["아군 코인 위력", "상대 코인 위력"]) change(label, "0");
    expect(within(result("99회 무효")).getByText("100.00%")).toBeVisible();
    expect(screen.getByText(/최신 공식 설명만으로 세부 처리를 확정하지 못했습니다/)).toBeVisible();
    expect(screen.getByTestId("limbus-clash-model-comparison")).toHaveTextContent("마지막 코인부터 소실 · 균열 ±1 재굴림");
    expect(document.body).not.toHaveTextContent(/NaN|Infinity/);
  });

  it("imports the selected real stage, signed coin power, red coins and attack-level correction", () => {
    render(h(LimbusClashCalculator, { catalog }));
    fireEvent.click(screen.getByRole("combobox", { name: "아군 가져올 스킬" }));
    fireEvent.click(screen.getByRole("option", { name: /단계 인격.*동기화 3단계/ }));
    fireEvent.click(screen.getByRole("button", { name: "아군 스킬 불러오기" }));
    expect(screen.getByLabelText("아군 기본 위력")).toHaveValue("7");
    expect(screen.getByLabelText("아군 코인 수")).toHaveValue(2);
    expect(screen.getByLabelText("아군 공격 레벨")).toHaveValue(68);
    fireEvent.click(screen.getByRole("button", { name: "아군 보정 · 코인별 설정" }));
    expect(screen.getByRole("combobox", { name: "아군 코인 2 종류" })).toHaveTextContent("파괴 불가 (붉은) 코인");
    expect(screen.getByLabelText("아군 코인 2 공격 재사용 횟수")).toHaveValue(0);
    fireEvent.click(screen.getByRole("button", { name: "아군 불러온 스킬 효과 확인" }));
    expect(screen.getByText("[적중 시] 조건에 따라 코인 재사용")).toBeVisible();
    expect(screen.getByText(/조건부 효과와 E.G.O 정신력 비용은 자동 적용하지 않습니다/)).toBeVisible();
  });

  it("imports E.G.O corrosion variants without subtracting a guessed sanity cost", () => {
    render(h(LimbusClashCalculator, { catalog }));
    change("상대 정신력", "-20");
    fireEvent.click(screen.getByRole("combobox", { name: "상대 가져올 스킬" }));
    fireEvent.click(screen.getByRole("option", { name: /침식 스킬.*해석 4단계 · 침식/ }));
    fireEvent.click(screen.getByRole("button", { name: "상대 스킬 불러오기" }));
    expect(screen.getByLabelText("상대 기본 위력")).toHaveValue("30");
    expect(screen.getByLabelText("상대 코인 위력")).toHaveValue(-10);
    expect(screen.getByLabelText("상대 정신력")).toHaveValue(-20);
  });

  it("supports fixed and opening-only head odds and retains attack reuse outside the clash", () => {
    render(h(LimbusClashCalculator, { catalog }));
    fireEvent.click(screen.getByRole("button", { name: "아군 보정 · 코인별 설정" }));
    const before = result("아군 승리").textContent;
    change("아군 코인 1 공격 재사용 횟수", "10");
    expect(result("아군 승리").textContent).toBe(before);
    expect(screen.getByText(/공격 재사용 설정 합계 10회/)).toBeVisible();
    fireEvent.click(screen.getByRole("switch", { name: "아군 앞면 확률 직접 지정" }));
    change("아군 앞면 확률 (%)", "100");
    fireEvent.click(screen.getByRole("switch", { name: "아군 첫 합만 앞면 확률 변경" }));
    change("아군 첫 합 앞면 확률 (%)", "0");
    expect(screen.getByLabelText("아군 첫 합 앞면 확률 (%)")).toHaveValue(0);
    expect(screen.getByText(/앞면 100.00% · 코인 위력 일괄 입력/)).toBeVisible();
    change("아군 코인 2 합 위력", "-7");
    expect(screen.getByLabelText("아군 코인 1 합 위력")).toHaveValue(3);
    expect(screen.getByLabelText("아군 코인 2 합 위력")).toHaveValue(-7);
    change("아군 코인 위력", "5");
    expect(screen.getByLabelText("아군 코인 1 합 위력")).toHaveValue(5);
    expect(screen.getByLabelText("아군 코인 2 합 위력")).toHaveValue(5);
  });

  it("changes the rule assumptions through shared accessible selects", async () => {
    render(h(LimbusClashCalculator, { catalog }));
    await userEvent.click(screen.getByRole("combobox", { name: "합 패배 시 코인 소실 순서" }));
    await userEvent.click(screen.getByRole("option", { name: "마지막 코인부터" }));
    expect(screen.getByRole("combobox", { name: "합 패배 시 코인 소실 순서" })).toHaveTextContent("마지막 코인부터");
    await userEvent.click(screen.getByRole("combobox", { name: "균열 코인의 다음 합 처리" }));
    await userEvent.click(screen.getByRole("option", { name: "합에서 ±1로 다시 굴림" }));
    expect(screen.getByTestId("limbus-clash-model-comparison")).toHaveTextContent("첫 코인부터 소실 · 균열 합 제외");
  });

  it("does not offer nonclashable and unsupported special-coin skills as ordinary attacks", () => {
    const unsupported: LimbusCatalog = { ...catalog, egos: [], identities: [{ ...catalog.identities[0], stages: undefined, skills: [{ ...skill, name: "절제", coinTypes: ["excision"] }, { ...skill, name: "합 불가", noClash: true }, { ...skill, name: "회피", defenseType: "evade" }] }] };
    render(h(LimbusClashCalculator, { catalog: unsupported }));
    fireEvent.click(screen.getByRole("combobox", { name: "아군 가져올 스킬" }));
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("일치하는 항목이 없습니다.")).toBeVisible();
  });
});
