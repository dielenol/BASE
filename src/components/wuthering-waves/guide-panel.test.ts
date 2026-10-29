/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { wuwaCatalog } from "@/modules/wuthering-waves/catalog";
import { GuidePanel } from "./guide-panel";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.setPointerCapture = vi.fn();
Element.prototype.releasePointerCapture = vi.fn();
afterEach(cleanup);

async function pickPreset(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "추천 세팅" }));
  fireEvent.click(await screen.findByRole("option", { name }));
}

describe("공명자별 에코 가이드 UI", () => {
  it("renders local character, set and main echo images with cost stats, priorities and dated attribution", () => {
    render(h(GuidePanel, { catalog: wuwaCatalog, characterId: "1409" }));
    const article = screen.getByRole("article", { name: "카르티시아 에코 가이드" });
    expect(within(article).getByRole("img", { name: "카르티시아" })).toHaveAttribute("src", "/images/wuthering-waves/characters/1409.webp");
    expect(within(article).getByRole("img", { name: "영광이 깃든 바람" })).toHaveAttribute("src", "/images/wuthering-waves/sonatas/17.webp");
    expect(within(article).getByRole("img", { name: "공명의 메아리 · 플뢰르 드 리스" })).toHaveAttribute("src", "/images/wuthering-waves/echoes/60001065.webp");
    expect(within(article).getByText(/주옵션 · 4 \/ 4 \/ 1 \/ 1 \/ 1 · 총 COST 11/)).toBeVisible();
    expect(within(article).getAllByText("HP %")).toHaveLength(4);
    expect(within(article).getByRole("link", { name: "카르티시아 가이드 원문" })).toHaveAttribute("href", "https://www.prydwen.gg/wuthering-waves/characters/cartethyia");
    expect(within(article).getByText(/확인 2026-10-29/)).toBeVisible();
  });

  it("switches role variants and displays split set thresholds without changing any saved build", async () => {
    const onChooseCharacter = vi.fn();
    render(h(GuidePanel, { catalog: wuwaCatalog, characterId: "1312", onChooseCharacter }));
    await pickPreset("합일 지원");
    expect(screen.getByText("절식백")).toBeVisible();
    expect(screen.getByText("COST 3 · 메인 슬롯")).toBeVisible();
    await pickPreset("낮은 투자 합일 지원");
    expect(screen.getByText("떠오르는 구름 · 5세트")).toBeVisible();
    expect(screen.getByText("음험한 백로")).toBeVisible();
    expect(onChooseCharacter).not.toHaveBeenCalled();
  });

  it("uses the shared searchable selector for English lookup and uncontrolled character selection", async () => {
    const onChooseCharacter = vi.fn();
    render(h(GuidePanel, { catalog: wuwaCatalog, onChooseCharacter }));
    fireEvent.click(screen.getByRole("combobox", { name: "가이드 공명자" }));
    fireEvent.change(screen.getByPlaceholderText("공명자 이름 검색 (한국어·영어)"), { target: { value: "Sigrika" } });
    fireEvent.click(await screen.findByRole("option", { name: /시그리카/ }));
    expect(screen.getByRole("article", { name: "시그리카 에코 가이드" })).toBeVisible();
    expect(onChooseCharacter).toHaveBeenCalledExactlyOnceWith("1412");
    expect(screen.getAllByText("공격력 %").length).toBeGreaterThan(0);
  });

  it("resets a role selection when the controlled character changes and shows missing guides explicitly", async () => {
    const view = render(h(GuidePanel, { catalog: wuwaCatalog, characterId: "1312" }));
    await pickPreset("낮은 투자 합일 지원");
    view.rerender(h(GuidePanel, { catalog: wuwaCatalog, characterId: "1505" }));
    expect(screen.getByRole("combobox", { name: "추천 세팅" })).toHaveTextContent("해방 버프·회절 피해");
    const future = { ...wuwaCatalog.characters[0], id: "future", name: "미확인 공명자" };
    view.rerender(h(GuidePanel, { catalog: { ...wuwaCatalog, characters: [future] }, characterId: "future" }));
    expect(screen.getByText(/미확인 공명자의 공명자별 추천은 아직 검증하지 않았습니다/)).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "추천 세팅" })).not.toBeInTheDocument();
  });

  it("handles an empty catalog and missing source references without remote image placeholders", () => {
    const view = render(h(GuidePanel, { catalog: { ...wuwaCatalog, characters: [] } }));
    expect(screen.getByText("선택한 공명자의 도감 정보가 없습니다.")).toBeVisible();
    view.rerender(h(GuidePanel, { catalog: { ...wuwaCatalog, sonatas: [], echoes: [] }, characterId: "1505" }));
    expect(screen.getByText("추천 소나타의 도감 정보가 없습니다.")).toBeVisible();
    expect(screen.getByText("추천 메인 에코의 도감 정보가 없습니다.")).toBeVisible();
    for (const image of screen.getAllByRole("img")) expect(image.getAttribute("src")).toMatch(/^\/images\/wuthering-waves\//);
  });
});
