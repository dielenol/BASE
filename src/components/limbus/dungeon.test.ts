/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h, useState } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusDungeon } from "@/components/limbus/dungeon";
import type { LimbusCatalog, LimbusGift } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusWorkspace } from "@/modules/limbus/workspace";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
function gift(id: string, name: string, recipes: LimbusGift["recipes"] = []): LimbusGift {
  return { id, name, nameEn: id, localization: "ko", image: `/images/limbus/${id}.webp`, tier: 1, keywords: ["Burn"], description: `${name} 효과`, upgrades: [], recipes, themePackIds: [] };
}
const catalog: LimbusCatalog = {
  metadata: { version: "test", importedAt: "2026-10-23", updatedAt: "2026-10-23", sources: [] }, identities: [], egos: [],
  gifts: [gift("target", "최종 기프트", [[{ count: 1, options: ["middle"] }]]), gift("middle", "중간 재료", [["leaf"]]), gift("leaf", "기초 재료")],
  themePacks: [
    { id: "normal", name: "노말 전용 팩", difficulty: "노말", floors: [1], giftIds: ["target"] },
    { id: "hard", name: "하드 전용 팩", difficulty: "하드", floors: [1], giftIds: ["middle"] },
    { id: "common", name: "공통 팩", difficulty: "하드 / 노말", floors: [1, 2], giftIds: ["leaf"] },
    { id: "later", name: "다음 층 팩", difficulty: "하드 / 노말", floors: [2], giftIds: ["target"] },
  ], choiceEvents: [], growth: { levelCap: 65, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", { configurable: true, value: () => false });
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function setup(initial = createEmptyLimbusWorkspace()) {
  const changed = vi.fn();
  function Harness() {
    const [state, setState] = useState(initial);
    return h(LimbusDungeon, { catalog, state, disabled: false, onChange: (next: LimbusWorkspace) => { changed(next); setState(next); } });
  }
  render(h(Harness));
  return changed;
}
function withRun(): LimbusWorkspace {
  return { ...createEmptyLimbusWorkspace(), run: { id: "run", deckId: null, difficulty: "normal", floor: 1, targetGiftIds: ["target"], ownedGiftIds: [], floorPacks: { "1": "normal", "2": "common" }, notes: "유지할 탐색 메모" } };
}
function card(name: string) { return within(screen.getByRole("button", { name: `${name} 기프트 상세` }).closest("article")!); }

describe("Limbus mirror dungeon interactions", () => {
  it("implicitly creates a run when recording a target or acquisition, preserving the selected deck and resources", () => {
    const initial = createEmptyLimbusWorkspace();
    initial.decks = [{ id: "deck", name: "탐색 덱", keyword: "화상", notes: "", members: [] }];
    initial.selectedDeckId = "deck";
    initial.resources.modules = 20;
    const changed = setup(initial);
    fireEvent.click(card("최종 기프트").getByRole("button", { name: "목표" }));
    expect(changed.mock.lastCall?.[0].run).toMatchObject({ deckId: "deck", difficulty: "normal", floor: 1, targetGiftIds: ["target"], ownedGiftIds: [] });
    fireEvent.click(card("최종 기프트").getByRole("button", { name: "획득" }));
    const next: LimbusWorkspace = changed.mock.lastCall?.[0];
    expect(next.run?.ownedGiftIds).toEqual(["target"]);
    expect(next.run?.targetGiftIds).toEqual(["target"]);
    expect(next.decks).toEqual(initial.decks);
    expect(next.resources).toEqual(initial.resources);
    expect(card("최종 기프트").getByRole("button", { name: "목표" })).toHaveAttribute("aria-pressed", "true");
    expect(card("최종 기프트").getByRole("button", { name: "획득" })).toHaveAttribute("aria-pressed", "true");
  });

  it("filters pack choices by floor and difficulty while retaining existing floor plans on difficulty changes", async () => {
    const user = userEvent.setup();
    const initial = withRun();
    const changed = setup(initial);
    await user.click(screen.getByRole("combobox", { name: "현재 층 테마팩" }));
    expect(screen.getByRole("option", { name: /노말 전용 팩/ })).toBeVisible();
    expect(screen.getByRole("option", { name: /공통 팩/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /하드 전용 팩|다음 층 팩/ })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "난이도" }), { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: "하드" }), { key: "Enter" });
    expect(changed.mock.lastCall?.[0].run).toMatchObject({ difficulty: "hard", floorPacks: initial.run!.floorPacks, notes: initial.run!.notes, targetGiftIds: ["target"] });
    await user.click(screen.getByRole("combobox", { name: "현재 층 테마팩" }));
    expect(screen.getByRole("option", { name: /하드 전용 팩/ })).toBeVisible();
    expect(screen.getByRole("option", { name: /공통 팩/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /노말 전용 팩|다음 층 팩/ })).not.toBeInTheDocument();
  });

  it("keeps a run when reset is canceled and clears only the run after confirmation", () => {
    const initial = withRun();
    initial.ownedIdentities["10101"] = { level: 60, uptie: 4 };
    initial.resources.thread = 500;
    const changed = setup(initial);
    fireEvent.click(screen.getByRole("button", { name: "탐색 초기화" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "취소" }));
    expect(changed).not.toHaveBeenCalled();
    expect(screen.getByLabelText("탐색 메모")).toHaveValue(initial.run!.notes);
    fireEvent.click(screen.getByRole("button", { name: "탐색 초기화" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "탐색 초기화" }));
    expect(changed.mock.lastCall?.[0]).toEqual({ ...initial, run: null });
    expect(screen.getByRole("button", { name: "탐색 시작" })).toBeVisible();
  });

  it("navigates nested and alternative crafting ingredients in the detail dialog and records the viewed material", () => {
    const changed = setup();
    fireEvent.click(screen.getByRole("button", { name: "최종 기프트 기프트 상세" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("아래 중 1개")).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "중간 재료" }));
    expect(dialog.getByRole("heading", { name: "중간 재료" })).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "기초 재료" }));
    expect(dialog.getByRole("heading", { name: "기초 재료" })).toBeVisible();
    expect(dialog.getByText(/등록된 합성식이 없습니다/)).toBeVisible();
    fireEvent.click(dialog.getByRole("checkbox", { name: "획득 완료" }));
    expect(changed.mock.lastCall?.[0].run).toMatchObject({ difficulty: "normal", targetGiftIds: [], ownedGiftIds: ["leaf"] });
  });

  it("rejects additions at the 300-gift bounds while still allowing removal", () => {
    const initial = withRun();
    const full = ["target", ...Array.from({ length: 299 }, (_, index) => `stored-${index}`)];
    initial.run!.targetGiftIds = [...full];
    initial.run!.ownedGiftIds = [...full];
    const changed = setup(initial);
    fireEvent.click(card("중간 재료").getByRole("button", { name: "목표" }));
    fireEvent.click(card("중간 재료").getByRole("button", { name: "획득" }));
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(card("최종 기프트").getByRole("button", { name: "목표" }));
    fireEvent.click(card("최종 기프트").getByRole("button", { name: "획득" }));
    const next: LimbusWorkspace = changed.mock.lastCall?.[0];
    expect(next.run?.targetGiftIds).toHaveLength(299);
    expect(next.run?.ownedGiftIds).toHaveLength(299);
    expect(next.run?.targetGiftIds).not.toContain("target");
    expect(next.run?.ownedGiftIds).not.toContain("target");
  });
});
