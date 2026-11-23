/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({ default: (props: ComponentProps<"img">) => h("img", props) }));

import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";
import { createEmptyArknightsAccount, createEmptyOperatorProgress } from "@/modules/arknights/state";
import type { GameRecord } from "@/modules/game-hub/types";
import { selectOverviewOperators, selectPendingGoals, TodayPanel } from "./today";

afterEach(cleanup);

function record(id: string, targets: Array<{ target: string; state: string }>, status: GameRecord["status"] = "active"): GameRecord {
  return { id, gameKey: "arknights", title: `공략 ${id}`, status, fields: {}, tables: { goals: targets }, notes: "", updatedAt: "2026-10-01T00:00:00Z" };
}

describe("Arknights today overview", () => {
  it("orders owned operators by real elite, level, rarity and stable id without changing the catalog", () => {
    const base = ARKNIGHTS_CATALOG.operators[0];
    const operators = [
      { ...base, id: "z", rarity: 6 }, { ...base, id: "b", rarity: 5 },
      { ...base, id: "a", rarity: 5 }, { ...base, id: "c", rarity: 4 },
      { ...base, id: "elite", rarity: 3 }, { ...base, id: "level", rarity: 3 },
      { ...base, id: "unowned", rarity: 6 },
    ];
    const state = createEmptyArknightsAccount();
    for (const operator of operators.slice(0, -1)) state.roster[operator.id] = { ...createEmptyOperatorProgress(), elite: 1, level: 30 };
    state.roster.elite.elite = 2;
    state.roster.level.level = 40;
    const catalog = { ...ARKNIGHTS_CATALOG, operators };
    expect(selectOverviewOperators(catalog, state).map((item) => item.id)).toEqual(["elite", "level", "z", "a", "b", "c"]);
    expect(catalog.operators.map((item) => item.id)).toEqual(["z", "b", "a", "c", "elite", "level", "unowned"]);
  });

  it("counts actual checklist progress and excludes completed records, archived records and blank goals", () => {
    const records = [
      record("live", [{ target: "  2정예 준비  ", state: "필요" }, { target: "재료 확보", state: "완료" }, { target: "  ", state: "필요" }]),
      record("finished", [{ target: "과거 목표", state: "필요" }], "complete"),
      record("archived", [{ target: "보관 목표", state: "필요" }], "archived"),
    ];
    const result = selectPendingGoals(records);
    expect(result.total).toBe(2);
    expect(result.completed).toBe(1);
    expect(result.pending.map((row) => row.target)).toEqual(["2정예 준비"]);
    expect(records[0].tables.goals[0].target).toBe("  2정예 준비  ");
  });

  it("links a limited preview of remaining targets to the original record and leaves completed work out", () => {
    const records = [record("source", [
      { target: "완료한 육성", state: "완료" },
      ...Array.from({ length: 6 }, (_, index) => ({ target: `준비 ${index + 1}`, state: "필요" })),
    ])];
    render(h(TodayPanel, { catalog: ARKNIGHTS_CATALOG, state: createEmptyArknightsAccount(), records, onTab: vi.fn(), onRecruitment: vi.fn(), onGoal: vi.fn(), disabled: false }));
    const section = screen.getByRole("heading", { name: "이어서 할 준비" }).closest("section")!;
    expect(within(section).getByText("1 / 7개 완료")).toBeVisible();
    expect(Number(within(section).getByRole("progressbar", { name: "공략 준비 목표 완료율" }).getAttribute("aria-valuenow"))).toBeCloseTo(100 / 7);
    expect(within(section).getAllByRole("link")).toHaveLength(5);
    expect(within(section).getByRole("link", { name: "준비 1 공략 source" })).toHaveAttribute("href", "/games/workspaces/arknights?recordId=source");
    expect(within(section).queryByText("완료한 육성")).not.toBeInTheDocument();
    expect(within(section).queryByText("준비 6")).not.toBeInTheDocument();
  });

  it("uses catalog art for an explicitly labelled empty preview and preserves the target-add action", () => {
    const onGoal = vi.fn();
    render(h(TodayPanel, { catalog: ARKNIGHTS_CATALOG, state: createEmptyArknightsAccount(), records: [], onTab: vi.fn(), onRecruitment: vi.fn(), onGoal, disabled: false }));
    expect(screen.queryByRole("list", { name: "등록한 보유 오퍼레이터" })).not.toBeInTheDocument();
    const preview = screen.getByRole("list", { name: "도감 미리보기" });
    expect(within(preview).getAllByRole("listitem")).toHaveLength(6);
    expect(within(preview).queryByText(/E0/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "목표 추가" }));
    expect(onGoal).toHaveBeenCalledExactlyOnceWith(ARKNIGHTS_CATALOG.operators[0]);
  });

  it("does not infer plan portraits from free-form titles, and uses the explicit operator identifier", () => {
    const state = createEmptyArknightsAccount();
    const operator = ARKNIGHTS_CATALOG.operators[0];
    state.plans = [{ id: "future", kind: "banner", title: `${operator.name} 준비`, date: "9999-01-01", certainty: "estimated", pulls: 120, primeCost: 0 }];
    const props = { catalog: ARKNIGHTS_CATALOG, state, records: [], onTab: vi.fn(), onRecruitment: vi.fn(), onGoal: vi.fn(), disabled: false };
    const view = render(h(TodayPanel, props));
    const section = () => screen.getByRole("heading", { name: "다가오는 계획" }).closest("section")!;
    expect(section().querySelector("img")).toBeNull();
    view.rerender(h(TodayPanel, { ...props, state: { ...state, plans: [{ ...state.plans[0], operatorId: operator.id }] } }));
    expect(section().querySelector("img")).toHaveAttribute("src", operator.avatar);
  });

  it("identifies a mastery-only goal by its actual skill number, name and current-to-target mastery", () => {
    const state = createEmptyArknightsAccount();
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.id === "char_4133_logos")!;
    const current = { ...createEmptyOperatorProgress(), elite: 2, level: 60, skillLevel: 7 };
    state.roster[operator.id] = current;
    state.goals = [{ id: "mastery", operatorId: operator.id, priority: 1, target: { ...current, masteries: { skchr_logos_3: 3 } } }];
    render(h(TodayPanel, { catalog: ARKNIGHTS_CATALOG, state, records: [], onTab: vi.fn(), onRecruitment: vi.fn(), onGoal: vi.fn(), disabled: false }));
    const section = screen.getByRole("heading", { name: "육성 목표" }).closest("section")!;
    expect(within(section).getByText("S3 확장 시야 · M0 → M3")).toBeVisible();
    expect(within(section).getAllByText("E2 Lv.60")).toHaveLength(1);
    expect(within(section).getByText("필요 재료")).toBeVisible();
  });

  it("identifies a module-only goal by actual module type, name and current-to-target rank", () => {
    const state = createEmptyArknightsAccount();
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.id === "char_4133_logos")!;
    const current = { ...createEmptyOperatorProgress(), elite: 2, level: 60, skillLevel: 7, modules: { uniequip_002_logos: 1, uniequip_003_logos: 2 } };
    state.roster[operator.id] = current;
    state.goals = [{ id: "module", operatorId: operator.id, priority: 1, target: { ...current, modules: { ...current.modules, uniequip_002_logos: 3 } } }];
    render(h(TodayPanel, { catalog: ARKNIGHTS_CATALOG, state, records: [], onTab: vi.fn(), onRecruitment: vi.fn(), onGoal: vi.fn(), disabled: false }));
    const section = screen.getByRole("heading", { name: "육성 목표" }).closest("section")!;
    expect(within(section).getByText("모듈 CCR-D · 협곡에서 온 필통 · 1 → 3단계")).toBeVisible();
    expect(within(section).queryByText(/의미 범주 백과사전/)).not.toBeInTheDocument();
    expect(within(section).getAllByText("E2 Lv.60")).toHaveLength(1);
  });

  it("shows the current and target shared skill levels when they differ", () => {
    const state = createEmptyArknightsAccount();
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.id === "char_4133_logos")!;
    const current = { ...createEmptyOperatorProgress(), elite: 2, level: 60, skillLevel: 6 };
    state.roster[operator.id] = current;
    state.goals = [{ id: "skill", operatorId: operator.id, priority: 1, target: { ...current, skillLevel: 7 } }];
    render(h(TodayPanel, { catalog: ARKNIGHTS_CATALOG, state, records: [], onTab: vi.fn(), onRecruitment: vi.fn(), onGoal: vi.fn(), disabled: false }));
    const section = screen.getByRole("heading", { name: "육성 목표" }).closest("section")!;
    expect(within(section).getByText("· 스킬 6 → 7")).toBeVisible();
  });
});
