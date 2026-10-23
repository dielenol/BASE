/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { limbusCatalog } from "@/modules/limbus/catalog";
import { LimbusStageComparison } from "./collection";

beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterEach(cleanup);

async function choose(label: string, stage: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "ArrowDown" });
  fireEvent.keyDown(await screen.findByRole("option", { name: `${stage}단계` }), { key: "Enter" });
}

describe("Limbus collection stage comparison", () => {
  it("compares actual powers and switches stages without editing ownership", async () => {
    render(createElement(LimbusStageComparison, { entry: limbusCatalog.identities.find(entry => entry.id === "10101")! }));
    expect(screen.getByText("동기화 3단계 → 4단계")).toBeVisible();
    expect(screen.getByRole("heading", { name: "기본 능력치" })).toBeVisible();
    expect(screen.getByText(/기본 3 \/ 코인 \+7/)).toBeVisible();
    expect(screen.getByText(/기본 4 \/ 코인 \+7/)).toBeVisible();
    await choose("비교 전 단계", "2");
    expect(screen.getByText("동기화 2단계 → 4단계")).toBeVisible();
    expect(screen.getByText("해금")).toBeVisible();
    expect(screen.getAllByText("이 단계에서는 해금되지 않음").length).toBeGreaterThan(0);
    await choose("비교 후 단계", "2");
    expect(screen.getByText("동기화 2단계 → 2단계 · 같은 단계 비교")).toBeVisible();
    expect(screen.queryByText("변경")).not.toBeInTheDocument();
    expect(screen.getAllByText("변경 없음").length).toBeGreaterThan(0);
  });

  it("offers a real fifth stage only when supported and shows its changed effects and costs", () => {
    render(createElement(LimbusStageComparison, { entry: limbusCatalog.egos.find(entry => entry.id === "20102")! }));
    expect(screen.getByText("해석 4단계 → 5단계")).toBeVisible();
    expect(screen.getByText(/기본 14 \/ 코인 \+12/)).toBeVisible();
    expect(screen.getAllByText(/최종 위력 \+1/)[0]).toBeVisible();
    expect(screen.getAllByText(/정신력 비용: 20/)).toHaveLength(2);
    expect(screen.getByText(/파괴 불가 코인 포함/)).toBeVisible();

  });

  it("reports unavailable source data explicitly", () => {
    render(createElement(LimbusStageComparison, { entry: { ...limbusCatalog.identities[0], stages: [] } }));
    expect(screen.getByRole("alert")).toHaveTextContent("선택한 단계의 원본 데이터가 없습니다");
    expect(screen.queryByRole("heading", { name: "동기화 스킬" })).not.toBeInTheDocument();
  });

  it("labels unmatched translations and retains the current fifth-stage source effect", () => {
    render(createElement(LimbusStageComparison, { entry: limbusCatalog.egos.find(entry => entry.id === "20205")! }));
    expect(screen.getAllByText("효과 영문 원문").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Required Gluttony E.G.O resource to use this Skill is reduced by 1/)).toHaveLength(2);
    expect(screen.getAllByText(/죄악 기본 비용:/)).toHaveLength(2);
  });
});
