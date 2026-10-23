/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusGrowth } from "@/components/limbus/growth";
import data from "@/modules/limbus/data/catalog.json";
import type { LimbusCatalog } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusWorkspace } from "@/modules/limbus/workspace";

const full = data as LimbusCatalog;
const identity = full.identities.find((entry) => entry.rarity === 3)!;
const ego = full.egos.find((entry) => entry.sinnerId === identity.sinnerId && entry.rank === "ZAYIN")!;
const catalog: LimbusCatalog = { ...full, identities: [identity], egos: [ego] };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(initial = createEmptyLimbusWorkspace(), disabled = false) {
  const changed = vi.fn();
  function Harness() {
    const [state, setState] = useState(initial);
    return h(LimbusGrowth, { catalog, state, disabled, onChange: (next: LimbusWorkspace) => { changed(next); setState(next); } });
  }
  render(h(Harness));
  return changed;
}

describe("Limbus growth planning interactions", () => {
  it("adds the selected deck once and preserves owned records and resources on goal removal", () => {
    const state = createEmptyLimbusWorkspace();
    state.decks = [{ id: "deck", name: "선택한 덱", keyword: "", notes: "", members: [{ sinnerId: identity.sinnerId, identityId: identity.id, egoIds: [ego.id], active: true }] }];
    state.selectedDeckId = "deck";
    state.ownedIdentities[identity.id] = { level: 60, uptie: 3 };
    state.resources.thread = 100;
    const changed = setup(state);
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 육성 계획" }));
    expect(screen.getByRole("heading", { name: identity.name })).toBeVisible();
    expect(screen.getByRole("heading", { name: ego.name })).toBeVisible();
    expect(screen.getByLabelText("목표 레벨")).toHaveValue(65);
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 육성 계획" }));
    expect(changed.mock.lastCall?.[0].goals).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: `${identity.name} 목표 제거` }));
    const saved = changed.mock.lastCall?.[0] as LimbusWorkspace;
    expect(saved.goals).toHaveLength(1);
    expect(saved.ownedIdentities).toEqual(state.ownedIdentities);
    expect(saved.resources).toEqual(state.resources);
  });

  it("requires explicit crate allocation and never commits invalid resource drafts", () => {
    const state = createEmptyLimbusWorkspace();
    state.goals = [{ id: "goal", kind: "identity", targetId: identity.id, level: 65, uptie: 4 }];
    state.ownedIdentities[identity.id] = { level: 65, uptie: 3 };
    state.resources.crates = 10;
    state.resources.shards[String(identity.sinnerId)] = 10;
    const changed = setup(state);
    const totals = screen.getByRole("region", { name: "육성 비용 합계" });
    expect(within(totals).getByText("파편 부족 40 → 상자 추정 반영 후 40")).toBeVisible();
    fireEvent.change(within(totals).getByLabelText(/상자 배분$/), { target: { value: "5" } });
    expect(within(totals).getByText("파편 부족 40 → 상자 추정 반영 후 30")).toBeVisible();
    expect(changed).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("경험치 총량"), { target: { value: "10000000000" } });
    expect(changed).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("경험치 총량"), { target: { value: "120" } });
    expect(changed.mock.lastCall?.[0].resources.exp).toBe(120);
  });

  it("makes missing catalog targets visible and disables persisted changes while saving", () => {
    const state = createEmptyLimbusWorkspace();
    state.goals = [{ id: "missing", kind: "identity", targetId: "missing-source-id", level: 65, uptie: 4 }];
    const changed = setup(state, true);
    expect(screen.getAllByText(/原本|원본 자료에 없는 목표/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "missing-source-id 목표 제거" })).toBeDisabled();
    expect(screen.getByLabelText("경험치 총량")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "missing-source-id 목표 제거" }));
    expect(changed).not.toHaveBeenCalled();
  });

  it("uses shared searchable controls for target selection", async () => {
    const changed = setup();
    fireEvent.click(screen.getByRole("combobox", { name: "육성 목표 대상" }));
    fireEvent.click(screen.getByRole("option", { name: new RegExp(identity.name) }));
    fireEvent.click(screen.getByRole("button", { name: "목표 추가" }));
    expect(changed.mock.lastCall?.[0].goals[0]).toMatchObject({ targetId: identity.id, kind: "identity", level: 65, uptie: 4 });
    expect(screen.getByRole("button", { name: "목표 추가" })).toBeDisabled();
  });

  it("supports negative coin/sanity input drafts and shows certain ties separately", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "합 계산" }));
    fireEvent.change(screen.getByLabelText("아군 코인 위력"), { target: { value: "-3" } });
    expect(screen.getByLabelText("아군 코인 위력")).toHaveValue(-3);
    fireEvent.change(screen.getByLabelText("아군 정신력"), { target: { value: "-45" } });
    expect(screen.getByLabelText("아군 정신력")).toHaveValue(-45);
    for (const name of ["아군 코인 위력", "상대 코인 위력"]) fireEvent.change(screen.getByLabelText(name), { target: { value: "0" } });
    const result = screen.getByText("99회 무효").parentElement!;
    expect(within(result).getByText("100.00%")).toBeVisible();
    expect(screen.getByText(/파괴 불가/)).toBeVisible();
  });

  it("handles zero probability and invalid extraction drafts without displaying nonfinite output", async () => {
    setup();
    await userEvent.click(screen.getByRole("tab", { name: "추출 계획" }));
    fireEvent.change(screen.getByLabelText("1회 성공 확률 (%)"), { target: { value: "0" } });
    expect(screen.getByText("성공 불가")).toBeVisible();
    expect(screen.getByText("0.00%")).toBeVisible();
    fireEvent.change(screen.getByLabelText("추출 횟수"), { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent("확률은 0~100%");
    expect(document.body).not.toHaveTextContent("NaN");
    expect(document.body).not.toHaveTextContent("Infinity");
  });
});
