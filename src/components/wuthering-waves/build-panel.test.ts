/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog, WuwaCharacter } from "@/modules/wuthering-waves/catalog-types";
import { WuwaBuildPanel } from "./build-panel";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const character: WuwaCharacter = { id: "yangyang", name: "양양", icon: "/test/yangyang.png", description: "", rarity: 4, elementId: 4, weaponType: 2, ascensions: [], skills: [] };
const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-28", sourceUpdatedAt: "2026-10-28", sources: [], limitations: [], images: { count: 0, manifest: [] }, items: [], echoes: [], sonatas: [],
  characters: [character, { ...character, id: "sanhua", name: "산화", elementId: 1 }, { ...character, id: "chixia", name: "치샤", elementId: 2, weaponType: 3 }],
  weapons: [{ id: "sword", name: "야귀의 신념", icon: "/test/sword.png", description: "", rarity: 4, weaponType: 2, baseAttack: 27, ascensions: [{ phase: 6, maxLevel: 90, cost: {} }] }],
};
const weaponProgress = { weaponLevel: "90", weaponRank: "3", weaponPhase: "6", targetWeaponPhase: "6" };
const empty: GameRecordInput = { title: "기존 빌드", status: "active", fields: {}, tables: {}, notes: "보존할 메모" };

function setup(initial: GameRecordInput) {
  const change = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(initial);
    return h(WuwaBuildPanel, { catalog, draft, onChange: (next) => { change(next); setDraft(next); } });
  }
  render(h(Harness));
  return change;
}
async function chooseCharacter(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "공명자 선택" }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

describe("명조 빌드의 기존 기록 보존", () => {
  it("keeps an unlinked weapon memo and progress when linking the first catalog character", async () => {
    const memo = "가을의 무늬 · Lv90 · 공명3";
    const change = setup({ ...empty, fields: { weapon: memo, ...weaponProgress } });
    expect(screen.getByText(`기존 무기 기록: ${memo}`)).toBeVisible();
    expect(change).not.toHaveBeenCalled();
    await chooseCharacter("양양");
    expect(change.mock.lastCall?.[0].fields).toMatchObject({ resonatorId: "yangyang", weapon: memo, ...weaponProgress });
    expect(screen.getByText(`기존 무기 기록: ${memo}`)).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps a compatible linked weapon and its progress after a confirmed character change", async () => {
    const change = setup({ ...empty, fields: { resonatorId: "yangyang", weaponId: "sword", weapon: "야귀의 신념", ...weaponProgress } });
    await chooseCharacter("산화");
    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "공명자 변경" }));
    expect(change.mock.lastCall?.[0].fields).toMatchObject({ resonatorId: "sanhua", weaponId: "sword", weapon: "야귀의 신념", ...weaponProgress });
  });

  it("clears only a confirmed incompatible linked weapon and resets its progress", async () => {
    const change = setup({ ...empty, fields: { resonatorId: "yangyang", weaponId: "sword", weapon: "야귀의 신념", ...weaponProgress } });
    await chooseCharacter("치샤");
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(change).not.toHaveBeenCalled();
    await chooseCharacter("치샤");
    fireEvent.click(screen.getByRole("button", { name: "공명자 변경" }));
    expect(change.mock.lastCall?.[0].fields).toMatchObject({ resonatorId: "chixia", weaponId: "", weapon: "", weaponLevel: "1", weaponRank: "1", weaponPhase: "0", targetWeaponPhase: "0" });
  });

  it("displays raw legacy chain text without showing zero and converts it only on explicit selection", async () => {
    const change = setup({ ...empty, fields: { chain: "2돌" } });
    expect(screen.getByText("기존 공명 체인 기록: 2돌")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "공명 체인" })).toHaveTextContent("기존 기록 확인");
    expect(screen.getByRole("combobox", { name: "공명 체인" })).not.toHaveTextContent("0단계");
    expect(change).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("빌드 이름"), { target: { value: "이름만 변경" } });
    expect(change.mock.lastCall?.[0].fields.chain).toBe("2돌");
    fireEvent.click(screen.getByRole("combobox", { name: "공명 체인" }));
    fireEvent.click(await screen.findByRole("option", { name: "2단계" }));
    expect(change.mock.lastCall?.[0].fields.chain).toBe("2");
    expect(screen.getByRole("combobox", { name: "공명 체인" })).toHaveTextContent("2단계");
    expect(screen.queryByText("기존 공명 체인 기록: 2돌")).not.toBeInTheDocument();
  });

  it.each(["0", "6"])("keeps recognized chain %s selected without rewriting the draft", (chain) => {
    const change = setup({ ...empty, fields: { chain } });
    expect(screen.getByRole("combobox", { name: "공명 체인" })).toHaveTextContent(`${chain}단계`);
    expect(screen.queryByText(/기존 공명 체인 기록:/)).not.toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
  });
});
