/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WuwaCatalog, WuwaCharacter } from "@/modules/wuthering-waves/catalog-types";
import { WuwaCatalogPanel } from "./catalog-panel";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
Element.prototype.scrollIntoView = vi.fn();

const character: WuwaCharacter = { id: "c1", name: "양양", englishName: "Yangyang", icon: "/test/yangyang.png", description: "기류의 공명자", rarity: 4, elementId: 4, weaponType: 2, ascensions: [{ phase: 1, maxLevel: 40, cost: { shell: 5000 } }], skills: [{ id: "skill", name: "바람의 노래", description: "기류 피해를 준다.", levelCosts: [{ shell: 1000 }] }] };
const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-28", sourceUpdatedAt: "2026-10-28", sources: [], limitations: [], images: { count: 0, manifest: [] },
  characters: [character, { ...character, id: "c2", name: "치샤", englishName: "Chixia", icon: "/test/chixia.png", elementId: 2, weaponType: 3 }],
  weapons: [{ id: "w1", name: "행진 서곡", englishName: "Overture", icon: "/test/weapon.png", description: "공명 에너지를 회복한다.", rarity: 4, weaponType: 2, baseAttack: 27, ascensions: [] }],
  echoes: [{ id: "e1", name: "바람의 에코", icon: "/test/echo.png", description: "기류 피해를 준다.", cost: 3, sonataIds: ["s1"] }, { id: "e2", name: "작은 에코", icon: "/test/echo2.png", description: "", cost: 1, sonataIds: ["s1"] }],
  sonatas: [{ id: "s1", name: "스쳐가는 바람", icon: "/test/sonata.png", description: "기류 소나타", effects: [{ pieces: 2, description: "기류 피해 10% 증가" }, { pieces: 5, description: "강공격 후 기류 피해 증가" }] }],
  items: [{ id: "shell", name: "클램 코인", icon: "/test/shell.png", description: "통용 화폐", rarity: 3 }],
};

afterEach(cleanup);
function setup(data = catalog, disabled = false) {
  const onCreateBuild = vi.fn();
  render(h(WuwaCatalogPanel, { catalog: data, onCreateBuild, disabled }));
  return onCreateBuild;
}
function changeTab(name: string) { fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false }); }
async function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

describe("명조 도감", () => {
  it("uses shared search and selectors to filter Korean and English character names", async () => {
    setup();
    expect(screen.getByRole("textbox", { name: "공명자 검색" })).toHaveAttribute("data-slot", "input");
    expect(screen.getByRole("combobox", { name: "속성" })).toHaveAttribute("data-slot", "select-trigger");
    fireEvent.change(screen.getByRole("textbox", { name: "공명자 검색" }), { target: { value: "yang" } });
    expect(screen.getByRole("button", { name: "양양 상세 보기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "치샤 상세 보기" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "공명자 검색" }), { target: { value: "" } });
    await choose("속성", "용융");
    expect(screen.getByRole("button", { name: "치샤 상세 보기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "양양 상세 보기" })).not.toBeInTheDocument();
    await choose("무기 유형", "직검");
    expect(screen.getByText(/조건에 맞는 공명자가 없습니다/)).toBeVisible();
  });

  it("shows character skills and named material icons, then creates the selected build", () => {
    const createBuild = setup();
    fireEvent.click(screen.getByRole("button", { name: "양양 상세 보기" }));
    const dialog = screen.getByRole("dialog", { name: "양양" });
    expect(within(dialog).getByText("바람의 노래")).toBeVisible();
    expect(within(dialog).getByText("클램 코인")).toBeVisible();
    expect(within(dialog).getByRole("img", { name: "클램 코인" })).toHaveAttribute("src", "/test/shell.png");
    expect(within(dialog).getByText("×5,000")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "스킬 강화 재료" }));
    expect(within(dialog).getByText("Lv.1 → Lv.2")).toBeVisible();
    expect(within(dialog).getByText("×1,000")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "이 공명자로 빌드 만들기" }));
    expect(createBuild).toHaveBeenCalledExactlyOnceWith(character);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps browsing available while build changes are disabled", () => {
    const createBuild = setup(catalog, true);
    fireEvent.click(screen.getByRole("button", { name: "양양 상세 보기" }));
    expect(screen.getByRole("button", { name: "이 공명자로 빌드 만들기" })).toBeDisabled();
    expect(createBuild).not.toHaveBeenCalled();
  });

  it("shows weapon effects, echo COST filters and named sonata set details", async () => {
    setup();
    changeTab("무기");
    fireEvent.click(screen.getByRole("button", { name: "행진 서곡 상세 보기" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("공명 에너지를 회복한다.");
    expect(screen.getByRole("dialog")).toHaveTextContent("기초 공격력 27");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    changeTab("에코");
    await choose("에코 COST", "COST 3");
    expect(screen.queryByRole("button", { name: "작은 에코 상세 보기" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "바람의 에코 상세 보기" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("스쳐가는 바람");
    expect(screen.getByRole("dialog")).toHaveTextContent("2세트");
    expect(screen.getByRole("dialog")).toHaveTextContent("기류 피해 10% 증가");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    changeTab("소나타");
    expect(screen.getByRole("img", { name: "스쳐가는 바람" })).toHaveAttribute("src", "/test/sonata.png");
    fireEvent.click(screen.getByRole("button", { name: "스쳐가는 바람 상세 보기" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("5세트");
  });

  it("bounds a catalog page and resets pagination when the search changes", () => {
    setup({ ...catalog, characters: Array.from({ length: 25 }, (_, index) => ({ ...character, id: String(index), name: `공명자 ${index + 1}` })) });
    expect(screen.getAllByRole("button", { name: /상세 보기$/ })).toHaveLength(24);
    fireEvent.click(screen.getByRole("button", { name: "공명자 다음 페이지" }));
    expect(screen.getAllByRole("button", { name: /상세 보기$/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "공명자 25 상세 보기" })).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "공명자 검색" }), { target: { value: "공명자 1" } });
    expect(screen.getByRole("button", { name: "공명자 1 상세 보기" })).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "공명자 페이지 탐색" })).not.toBeInTheDocument();
  });
});
