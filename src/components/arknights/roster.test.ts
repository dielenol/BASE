/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProgressEditor, RosterPanel } from "./roster";
import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";
import { createEmptyOperatorProgress, createEmptyArknightsAccount } from "@/modules/arknights/state";

afterEach(cleanup);

describe("roster progress constraints", () => {
  it("clears modules when lowering the operator below their unlock level", () => {
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.id === "char_179_cgbird")!;
    const onChange = vi.fn();
    render(h(ProgressEditor, { operator, value: { ...createEmptyOperatorProgress(), elite: 2, level: 90, skillLevel: 7, modules: { [operator.modules[0].id]: 3 } }, onChange }));
    fireEvent.change(screen.getByLabelText("현재 레벨"), { target: { value: "50" } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ level: 50, modules: {} }));
  });
  it("uses the catalog skill limit for robots without levelable skills", () => {
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.rarity === 1 && item.skillCosts.length === 0)!;
    const onChange = vi.fn();
    render(h(ProgressEditor, { operator, value: createEmptyOperatorProgress(), onChange }));
    expect(screen.getByLabelText("현재 스킬 레벨")).toHaveAttribute("max", "1");
    fireEvent.change(screen.getByLabelText("현재 스킬 레벨"), { target: { value: "4" } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ skillLevel: 1 }));
  });
});


describe("roster release ordering", () => {
  it("defaults to newest CN releases and shows the date basis", () => {
    render(h(RosterPanel, { catalog: ARKNIGHTS_CATALOG, state: createEmptyArknightsAccount(), onChange: vi.fn(), onGoal: vi.fn(), disabled: false }));
    expect(screen.getByRole("combobox", { name: "정렬" })).toHaveTextContent("출시 최신순");
    expect(screen.getByText(/출시순은 원작 중국 서버/)).toBeInTheDocument();
    const details = screen.getAllByRole("button", { name: / 상세/ });
    expect(details).toHaveLength(36);
    expect(details[0]).toHaveTextContent("CN 2026-");
  });
});
