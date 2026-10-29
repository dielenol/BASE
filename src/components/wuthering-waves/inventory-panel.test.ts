/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import type { WuwaInventoryState, WuwaOwnedEcho } from "@/modules/wuthering-waves/inventory-state";
import { WuwaInventoryPanel } from "./inventory-panel";
import type { useWuwaInventory } from "./use-inventory";

type Inventory = ReturnType<typeof useWuwaInventory>;
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
beforeAll(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);
const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-29", sourceUpdatedAt: "2026-10-29", sources: [], limitations: [], images: { count: 0, manifest: [] }, characters: [], weapons: [], items: [],
  echoes: [{ id: "echo_one", name: "도감 에코", icon: "/test/echo.png", description: "", cost: 4, sonataIds: ["sonata_one"] }],
  sonatas: ["one", "two"].map((id) => ({ id: `sonata_${id}`, name: `소나타 ${id}`, icon: `/test/${id}.png`, description: "", effects: [] })),
};
const echo = (patch: Partial<WuwaOwnedEcho> = {}): WuwaOwnedEcho => ({ id: "owned_one", echoId: "echo_one", setId: "sonata_one", name: "내 에코", main: "치명타 확률 22%", role: "주력", level: 10, tuned: 2, locked: false, stats: { critRate: 6.3, critDamage: 12.6 }, ...patch });
const build: GameRecordInput = { title: "현재 빌드", status: "active", fields: { custom: "유지" }, notes: "기존 빌드 메모", tables: { echoCandidates: [{ id: "old", name: "기존 후보" }], anotherTable: [{ value: "유지" }] } };
const legacy: GameRecord = { ...build, id: "record_one", title: "옛날 빌드", gameKey: "wuthering-waves", updatedAt: "2026-10-29T00:00:00.000Z", tables: { echoCandidates: [{ name: "예전 후보", echoId: "echo_one", setId: "sonata_one", main: "공격력 33%", critRate: "6.3", custom: "원본 유지" }] } };
function mockInventory(patch: Partial<Inventory> = {}): Inventory {
  return { draft: { version: 1, echoes: [] }, loaded: true, loading: false, saving: false, ready: true, dirty: false, blocked: false,
    error: "", notice: "", comparison: null, recovery: false, recoveryValid: false,
    change: vi.fn(), load: vi.fn(async () => {}), save: vi.fn(async () => {}), recover: vi.fn(), discardRecovery: vi.fn(), adoptServer: vi.fn(), retainLocal: vi.fn(), ...patch };
}
function setup(options: { inventory?: Partial<Inventory>; records?: GameRecord[]; initialBuild?: GameRecordInput | null; buildDisabled?: boolean } = {}) {
  const api = mockInventory(options.inventory);
  const onChangeBuild = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(api.draft);
    const [currentBuild, setBuild] = useState<GameRecordInput | null>(options.initialBuild === undefined ? build : options.initialBuild);
    return h(WuwaInventoryPanel, { catalog, records: options.records ?? [], build: currentBuild, buildDisabled: options.buildDisabled,
      onChangeBuild: (next) => { onChangeBuild(next); setBuild(next); }, inventory: { ...api, draft, dirty: api.dirty || draft !== api.draft, change: (next: WuwaInventoryState) => { api.change(next); setDraft(next); } } });
  }
  render(h(Harness));
  return { api, onChangeBuild };
}
async function pick(label: string, name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name }));
}
const change = (scope: ReturnType<typeof within>, label: string, value: string) => fireEvent.change(scope.getByLabelText(label), { target: { value } });

describe("보유 에코 공용 창고 패널", () => {
  it("does not load or save on mount and keeps edits unavailable until the manual load", () => {
    const { api } = setup({ inventory: { loaded: false } });
    expect(api.load).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.change).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "창고 저장" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "보유 에코 추가" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "가져올 빌드" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "창고 불러오기" }));
    expect(api.load).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("adds decimal substats only with sufficient levels and completed tunes, then saves explicitly", () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole("button", { name: "보유 에코 추가" }));
    const dialog = within(screen.getByRole("dialog", { name: "보유 에코 편집" }));
    change(dialog, "보유 에코 이름", "소중한 에코");
    change(dialog, "치명타 확률 (%)", "6.3");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    change(dialog, "창고 에코 레벨", "5");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    change(dialog, "완료한 튜닝 횟수", "1");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeEnabled();
    change(dialog, "치명타 피해 (%)", "12.6");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    change(dialog, "창고 에코 레벨", "10");
    change(dialog, "완료한 튜닝 횟수", "2");
    change(dialog, "치명타 확률 (%)", "-1");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    expect(dialog.getByText("부 옵션은 0 이상의 숫자로 입력하세요.")).toBeVisible();
    change(dialog, "치명타 확률 (%)", "6.3");
    fireEvent.click(dialog.getByRole("button", { name: "창고 초안에 적용" }));
    expect(api.change).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.change).mock.lastCall?.[0].echoes[0]).toMatchObject({ name: "소중한 에코", level: 10, tuned: 2, stats: { critRate: 6.3, critDamage: 12.6 } });
    expect(screen.getByRole("heading", { name: "소중한 에코" })).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "창고 저장" }));
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it("edits HP/DEF decimals while preserving identity and untouched stored properties", () => {
    const original = echo({ locked: true, stats: { hpPercent: 8.6, defPercent: 10.9 } });
    const { api } = setup({ inventory: { draft: { version: 1, echoes: [original] } } });
    fireEvent.click(screen.getByRole("button", { name: "내 에코 편집" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("HP (%)")).toHaveValue("8.6");
    change(dialog, "방어력 (%)", "12.3");
    change(dialog, "용도·역할 메모", "방어력 계수 지원");
    fireEvent.click(dialog.getByRole("button", { name: "창고 초안에 적용" }));
    expect(vi.mocked(api.change).mock.lastCall?.[0].echoes[0]).toEqual({ ...original, role: "방어력 계수 지원", stats: { hpPercent: 8.6, defPercent: 12.3 } });
    expect(original.stats.defPercent).toBe(10.9);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("protects locked echoes and requires confirmation before deleting an unlocked echo", () => {
    const { api } = setup({ inventory: { draft: { version: 1, echoes: [echo({ locked: true })] } } });
    expect(screen.getByRole("button", { name: "내 에코 삭제" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "내 에코 잠금 해제" }));
    expect(api.change).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "내 에코 삭제" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "보유 에코를 삭제할까요?" }));
    expect(api.change).toHaveBeenCalledTimes(1);
    fireEvent.click(dialog.getByRole("button", { name: "취소" }));
    expect(api.change).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "내 에코 삭제" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "창고에서 삭제" }));
    expect(vi.mocked(api.change).mock.lastCall?.[0]).toEqual({ version: 1, echoes: [] });
    expect(api.save).not.toHaveBeenCalled();
  });

  it("copies a local snapshot into the current build once while preserving notes and other tables", () => {
    const { api, onChangeBuild } = setup({ inventory: { loaded: false, draft: { version: 1, echoes: [echo()] }, dirty: true } });
    fireEvent.click(screen.getByRole("button", { name: "현재 빌드 후보로 복사" }));
    expect(onChangeBuild).toHaveBeenCalledTimes(1);
    const copied = onChangeBuild.mock.lastCall?.[0] as GameRecordInput;
    expect(copied.notes).toBe(build.notes);
    expect(copied.fields).toEqual(build.fields);
    expect(copied.tables.anotherTable).toEqual(build.tables.anotherTable);
    expect(copied.tables.echoCandidates[0]).toEqual(build.tables.echoCandidates[0]);
    expect(copied.tables.echoCandidates[1]).toMatchObject({ id: "warehouse_owned_one", critRate: "6.3", critDamage: "12.6" });
    expect(screen.getByRole("button", { name: "이 빌드에 사본 있음" })).toBeDisabled();
    expect(api.change).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.load).not.toHaveBeenCalled();
  });

  it("rejects a known but incompatible sonata when copying without changing the build", () => {
    const { onChangeBuild } = setup({ inventory: { draft: { version: 1, echoes: [echo({ setId: "sonata_two" })] } } });
    fireEvent.click(screen.getByRole("button", { name: "현재 빌드 후보로 복사" }));
    expect(onChangeBuild).not.toHaveBeenCalled();
    expect(screen.getByText("도감 에코와 소나타를 확인하세요.")).toBeVisible();
  });

  it("imports a legacy candidate only after level/tuning validation and explicit in-game confirmation", async () => {
    const original = structuredClone(legacy);
    const { api } = setup({ records: [legacy] });
    await pick("가져올 빌드", "옛날 빌드");
    fireEvent.click(screen.getByRole("button", { name: "레벨·옵션 확인 후 가져오기" }));
    const dialog = within(await screen.findByRole("dialog", { name: "기존 후보를 창고에 가져오기" }));
    expect(dialog.getByLabelText("창고 에코 레벨")).toHaveValue(0);
    expect(dialog.getByLabelText("완료한 튜닝 횟수")).toHaveValue(0);
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    change(dialog, "창고 에코 레벨", "5");
    change(dialog, "완료한 튜닝 횟수", "1");
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    fireEvent.click(dialog.getByRole("checkbox", { name: "게임에서 에코 레벨과 튜닝 횟수를 확인했습니다" }));
    fireEvent.click(dialog.getByRole("button", { name: "창고 초안에 적용" }));
    expect(vi.mocked(api.change).mock.lastCall?.[0].echoes[0]).toMatchObject({ id: expect.stringMatching(/^legacy_[a-f0-9]{64}$/), level: 5, tuned: 1, stats: { critRate: 6.3 } });
    expect(legacy).toEqual(original);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("requires explicit legacy confirmation even when the candidate has no recorded substats", async () => {
    const { api } = setup({ records: [{ ...legacy, tables: { echoCandidates: [{ name: "비어 있는 후보", echoId: "echo_one", setId: "sonata_one" }] } }] });
    await pick("가져올 빌드", "옛날 빌드");
    fireEvent.click(screen.getByRole("button", { name: "레벨·옵션 확인 후 가져오기" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeDisabled();
    fireEvent.click(dialog.getByRole("checkbox", { name: "게임에서 에코 레벨과 튜닝 횟수를 확인했습니다" }));
    expect(dialog.getByRole("button", { name: "창고 초안에 적용" })).toBeEnabled();
    expect(api.change).not.toHaveBeenCalled();
  });

  it.each([
    { trigger: "서버 창고 사용", title: "서버 창고로 바꿀까요?", method: "adoptServer" as const, other: "retainLocal" as const },
    { trigger: "내 창고 초안 유지", title: "내 초안으로 교체할 준비를 할까요?", method: "retainLocal" as const, other: "adoptServer" as const },
  ])("requires an AlertDialog confirmation for $trigger", ({ trigger, title, method, other }) => {
    const { api } = setup({ inventory: { draft: { version: 1, echoes: [echo()] }, dirty: true, blocked: true, comparison: { state: { version: 1, echoes: [] }, updatedAt: "2026-10-29T00:00:00.000Z" } } });
    expect(api[method]).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: trigger }));
    const dialog = within(screen.getByRole("alertdialog", { name: title }));
    expect(api[method]).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "취소" }));
    expect(api[method]).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: trigger }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "확인 후 적용" }));
    expect(api[method]).toHaveBeenCalledTimes(1);
    expect(api[other]).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
  });
});
