/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LimbusCollection } from "./collection";
import { LimbusDecks } from "./decks";
import type { LimbusCatalog } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusWorkspace } from "@/modules/limbus/workspace";

const catalog: LimbusCatalog = {
  metadata: { version: "test", importedAt: "2026-10-23", updatedAt: "2026-10-23", sources: [] },
  identities: [{ id: "10101", sinnerId: 1, name: "LCB 수감자 이상", nameEn: "LCB Sinner Yi Sang", localization: "ko", image: "/images/limbus/identity.webp", rarity: 1, season: "0", keywords: ["Rupture"], skills: [], passive: "전투 효과", supportPassive: "지원 효과", maxUptie: 4 }],
  egos: [], gifts: [], themePacks: [], choiceEvents: [], growth: { levelCap: 60, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
afterEach(cleanup);
function Editor({ kind, onChange = () => {} }: { kind: "collection" | "decks"; onChange?: (next: LimbusWorkspace) => void }) {
  const [state, setState] = useState(createEmptyLimbusWorkspace);
  return createElement(kind === "collection" ? LimbusCollection : LimbusDecks, { catalog, state, disabled: false, onChange: (next) => { setState(next); onChange(next); } });
}

describe("Limbus collection and deck editing", () => {
  it("records ownership explicitly and bounds identity training without changing other state", () => {
    const onChange = vi.fn();
    render(createElement(Editor, { kind: "collection", onChange }));
    const article = screen.getByRole("heading", { name: "LCB 수감자 이상" }).closest("article")!;
    fireEvent.click(within(article).getByRole("checkbox", { name: "보유" }));
    expect(onChange.mock.lastCall?.[0].ownedIdentities).toEqual({ "10101": { level: 1, uptie: 1 } });
    fireEvent.change(within(article).getByLabelText("레벨"), { target: { value: "61" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.change(within(article).getByLabelText("레벨"), { target: { value: "60" } });
    expect(onChange.mock.lastCall?.[0].ownedIdentities["10101"].level).toBe(60);
    expect(onChange.mock.lastCall?.[0].decks).toEqual([]);
    fireEvent.click(within(article).getByRole("checkbox", { name: "보유" }));
    expect(onChange.mock.lastCall?.[0].ownedIdentities).toEqual({});
  });

  it("opens sourced skill/passive details and searches English names", () => {
    render(createElement(Editor, { kind: "collection" }));
    fireEvent.change(screen.getByLabelText("이름 검색"), { target: { value: "Yi Sang" } });
    fireEvent.click(screen.getByRole("button", { name: "상세 보기" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("전투 효과");
    expect(screen.getByRole("dialog")).toHaveTextContent("지원 효과");
    expect(screen.getByRole("dialog")).toHaveTextContent("기준 단계");
  });

  it("creates twelve members without claiming ownership and preserves failed code input", async () => {
    const onChange = vi.fn();
    // Assert the controlled component's requested state without mounting twelve unrelated member forms.
    // Import lifecycle and preserving an existing workspace are covered by decks.test.ts.
    render(createElement(LimbusDecks, { catalog, state: createEmptyLimbusWorkspace(), disabled: false, onChange }));
    fireEvent.click(screen.getByRole("button", { name: "덱 만들기" }));
    const created: LimbusWorkspace = onChange.mock.lastCall?.[0];
    expect(created.decks[0].members).toHaveLength(12);
    expect(created.decks[0].members[0].identityId).toBe("10101");
    expect(created.ownedIdentities).toEqual({});
    expect(created.ownedEgos).toEqual({});
    fireEvent.change(screen.getByLabelText("가져올 코드"), { target: { value: "bad-code" } });
    fireEvent.click(screen.getByRole("button", { name: "새 덱으로 가져오기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Base64");
    expect(screen.getByLabelText("가져올 코드")).toHaveValue("bad-code");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("previews keyword candidates before saving a new deck", () => {
    const onChange = vi.fn();
    render(createElement(Editor, { kind: "decks", onChange }));
    fireEvent.change(screen.getByLabelText("첫 키워드 최소 인원"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("출전 인원"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "보유 인격만 사용" }));
    fireEvent.click(screen.getByRole("button", { name: "키워드 편성 찾기" }));
    expect(screen.getByText("조건 충족 후보 · 1명")).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "새 덱으로 저장" }));
    const saved: LimbusWorkspace = onChange.mock.lastCall?.[0];
    expect(saved.decks[0].members.filter((member) => member.active).map((member) => member.identityId)).toEqual(["10101"]);
    expect(saved.decks[0].members).toHaveLength(12);
    expect(saved.ownedIdentities).toEqual({});
  });

  it("requires confirmation before deleting a deck", () => {
    const onChange = vi.fn();
    render(createElement(Editor, { kind: "decks", onChange }));
    fireEvent.click(screen.getByRole("button", { name: "덱 만들기" }));
    fireEvent.click(screen.getByRole("button", { name: /^삭제$/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^삭제$/ }));
    expect(onChange.mock.lastCall?.[0].decks).toEqual([]);
    expect(onChange.mock.lastCall?.[0].selectedDeckId).toBeNull();
  });
});
