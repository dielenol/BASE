/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { WuwaEchoPanel } from "./echo-panel";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-28", sourceUpdatedAt: "2026-10-28", sources: [], limitations: [], images: { count: 0, manifest: [] }, characters: [], weapons: [], items: [],
  echoes: Array.from({ length: 6 }, (_, index) => ({ id: `echo${index}`, name: `에코 ${index + 1}`, icon: `/test/echo${index}.png`, description: "", cost: index === 0 ? 4 : 1, sonataIds: ["sonata"] })),
  sonatas: [{ id: "sonata", name: "스쳐가는 바람", icon: "/test/sonata.png", description: "", effects: [{ pieces: 2, description: "기류 피해 증가" }, { pieces: 5, description: "강공격 강화" }] }],
};
const candidate = (index: number, extra: Record<string, string> = {}) => ({ id: `candidate${index}`, echoId: `echo${index}`, setId: "sonata", name: `후보 ${index + 1}`, slot: index === 0 ? "4" : "1", set: "스쳐가는 바람", main: "치명타 확률 22%", role: "주력", critRate: "6.3", critDamage: "12.6", ...extra });
const empty: GameRecordInput = { title: "테스트 빌드", status: "active", fields: {}, tables: {}, notes: "유지할 메모" };

function setup(initial: GameRecordInput = empty, disabled = false) {
  const change = vi.fn();
  function Harness() { const [draft, setDraft] = useState(initial); return h(WuwaEchoPanel, { catalog, draft, disabled, onChange: (next) => { change(next); setDraft(next); } }); }
  render(h(Harness));
  return change;
}
async function pick(label: string, name: RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name }));
}

describe("명조 에코 빌더", () => {
  it("creates a catalog-linked candidate with decimal substats and preserves other draft data", () => {
    const change = setup();
    fireEvent.click(screen.getByRole("button", { name: "후보 추가" }));
    const dialog = screen.getByRole("dialog", { name: "에코 후보 추가" });
    fireEvent.change(within(dialog).getByLabelText("후보 이름"), { target: { value: "나의 메인 에코" } });
    fireEvent.change(within(dialog).getByLabelText("치명타 확률 (%)"), { target: { value: "-1" } });
    expect(within(dialog).getByLabelText("치명타 확률 (%)")).toHaveValue("-1");
    expect(within(dialog).getByRole("button", { name: "후보 추가" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("치명타 확률 (%)"), { target: { value: "6.3" } });
    fireEvent.change(within(dialog).getByLabelText("치명타 피해 (%)"), { target: { value: "12.6" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "후보 추가" }));
    const saved = change.mock.lastCall?.[0] as GameRecordInput;
    expect(saved.tables.echoCandidates[0]).toMatchObject({ name: "나의 메인 에코", echoId: "echo0", setId: "sonata", slot: "4", critRate: "6.3", critDamage: "12.6" });
    expect(saved.tables.echoCandidates[0].id).toMatch(/^[\da-f-]{36}$/i);
    expect(saved.notes).toBe("유지할 메모");
    expect(screen.getByRole("img", { name: "에코 1" })).toHaveAttribute("src", "/test/echo0.png");
    expect(screen.getByText("가중합 25.2")).toBeVisible();
  });

  it("preserves legacy rows and custom fields, assigning an ID only when that row is edited", async () => {
    const legacy = { name: "예전 후보", main: "공격력", critRate: "8.1", custom: "유지할 기존 필드" };
    const untouched = { name: "미연결 후보", role: "보존" };
    const change = setup({ ...empty, tables: { echoCandidates: [legacy, untouched], anotherTable: [{ value: "유지" }] } });
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "예전 후보 편집" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("치명타 확률 (%)")).toHaveValue("8.1");
    expect(within(dialog).getByLabelText("주 옵션 (수치 포함)")).toHaveValue("공격력");
    expect(within(dialog).getByRole("button", { name: "후보 변경 적용" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("combobox", { name: "도감 에코" }));
    fireEvent.click(await screen.findByRole("option", { name: /에코 1.*COST 4/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "후보 변경 적용" }));
    const saved = change.mock.lastCall?.[0] as GameRecordInput;
    expect(saved.tables.echoCandidates[0]).toMatchObject({ name: "예전 후보", critRate: "8.1", custom: "유지할 기존 필드", echoId: "echo0" });
    expect(saved.tables.echoCandidates[0].id).toBeTruthy();
    expect(saved.tables.echoCandidates[1]).toEqual(untouched);
    expect(saved.tables.anotherTable).toEqual([{ value: "유지" }]);
  });

  it("equips a candidate and clears its slot when that candidate is deleted", async () => {
    const change = setup({ ...empty, tables: { echoCandidates: [candidate(0), candidate(1)] } });
    await pick("장착 슬롯 1", /후보 1.*COST 4 · 가중합 25.2/);
    expect(change.mock.lastCall?.[0].tables.equippedEchoes).toEqual([{ slot: "1", candidateId: "candidate0" }]);
    expect(screen.getByText("총 COST 4 / 12")).toBeVisible();
    expect(screen.getByText("장착 중")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "후보 1 삭제" }));
    expect(change.mock.lastCall?.[0].tables.equippedEchoes).toEqual([]);
    expect(change.mock.lastCall?.[0].tables.echoCandidates).toHaveLength(1);
  });

  it("compares real weighted scores with condition warnings and applies a valid five-echo suggestion", () => {
    const rows = Array.from({ length: 6 }, (_, index) => candidate(index, { critRate: String(index + 1), critDamage: "10", ...(index === 1 ? { main: "공격력 33%" } : {}) }));
    const change = setup({ ...empty, tables: { echoCandidates: rows } });
    expect(screen.getByText(/A 12 · B 14 · B − A/)).toBeVisible();
    expect(screen.getByText("주 옵션 불일치: 직접적인 우열 비교에 주의하세요.")).toBeVisible();
    expect(screen.getByText("부옵션 가중합은 입력한 수치와 가중치의 합입니다. 실제 피해량이나 캐릭터별 티어를 뜻하지 않습니다.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "가중합 최적 후보 장착" }));
    const equipped = change.mock.lastCall?.[0].tables.equippedEchoes as Record<string, string>[];
    expect(equipped).toHaveLength(5);
    expect(new Set(equipped.map((row) => row.candidateId)).size).toBe(5);
    expect(equipped.some((row) => row.candidateId === "candidate0")).toBe(false);
    expect(screen.getByText("5세트 활성 · 강공격 강화")).toBeVisible();
    expect(screen.getByText("총 COST 5 / 12")).toBeVisible();
  });

  it("disables mutations and keeps invalid equipped data visible", () => {
    const change = setup({ ...empty, tables: { echoCandidates: [candidate(0)], equippedEchoes: [{ slot: "1", candidateId: "missing" }] } }, true);
    expect(screen.getByRole("button", { name: "후보 추가" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "후보 1 편집" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "후보 1 삭제" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "장착 슬롯 1" })).toBeDisabled();
    expect(screen.getByText("장착한 에코의 도감 정보 또는 보관 기록이 없습니다.")).toBeVisible();
    expect(change).not.toHaveBeenCalled();
  });
});
