/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyFgoAccount, type FgoCatalog } from "@/modules/fgo/types";
import { FgoCatalogPanel } from "./catalog";
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.fill; delete attrs.unoptimized; return h("img", attrs); } }));
Element.prototype.scrollIntoView = vi.fn();
const catalog: FgoCatalog = { region: "KR", fetchedAt: "2026-10-24", servants: [
  { id: 1, collectionNo: 1, name: "세이버", kind: "servant", rarity: 5, className: "saber", face: "https://example.test/a.png", atkMax: 1, hpMax: 1 },
  { id: 2, collectionNo: 2, name: "캐스터", kind: "servant", rarity: 5, className: "caster", face: "https://example.test/b.png", atkMax: 1, hpMax: 1 },
], equips: [{ id: 3, collectionNo: 3, name: "예장", kind: "equip", rarity: 5, className: "", face: "https://example.test/c.png", atkMax: 1, hpMax: 1 }], items: [] };
const advanced = { region: "KR", notice: "변형의 효과도 포함", entries: [
  { id: 1, kind: "servant", attribute: "earth", traits: [{ id: 2002, name: "dragon" }], npCards: ["Buster"], effects: ["upAtk"], normalEffect: "", mlbEffect: "" },
  { id: 2, kind: "servant", attribute: "human", traits: [], npCards: ["Arts"], effects: ["gainNp"], normalEffect: "", mlbEffect: "" },
  { id: 3, kind: "equip", attribute: "", traits: [], npCards: [], effects: ["upDefence"], normalEffect: "방어 3%", mlbEffect: "방어 5%" },
] };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function setup() { render(h(FgoCatalogPanel, { catalog, data: emptyFgoAccount("KR").data, disabled: false, onAdd: vi.fn(), onDetail: vi.fn() })); }
describe("FGO advanced catalog", () => {
  it("loads large search data only when requested and filters NP cards", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(advanced)); vi.stubGlobal("fetch", fetcher); setup();
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "보구·특성·스킬 효과 고급 검색" }));
    const filter = await screen.findByRole("combobox", { name: "보구 카드" });
    fireEvent.click(filter); fireEvent.click(await screen.findByRole("option", { name: "Arts" }));
    expect(screen.getByRole("button", { name: "캐스터 상세 보기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "세이버 상세 보기" })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "개념예장" }), { button: 0, ctrlKey: false });
    await waitFor(() => expect(screen.getByText("일반: 방어 3%")).toBeVisible());
    expect(screen.getByText("최대해방: 방어 5%")).toBeVisible();
  });
  it("keeps the basic catalog usable when the optional index fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "FGO_DATA_UNAVAILABLE", message: "다시 시도" }, { status: 502 }))); setup();
    fireEvent.click(screen.getByRole("button", { name: "보구·특성·스킬 효과 고급 검색" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("button", { name: "세이버 상세 보기" })).toBeVisible();
    expect(screen.getByRole("button", { name: "보구·특성·스킬 효과 고급 검색" })).toBeEnabled();
  });
});
