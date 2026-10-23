/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FgoSummonProbability } from "./summon-probability";
import type { FgoCatalog } from "@/modules/fgo/types";
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const catalog: FgoCatalog = { region: "KR", fetchedAt: "", servants: [], equips: [], items: [] };
async function mode(index: number) {
  const user = userEvent.setup();
  screen.getByRole("combobox", { name: "소환 방식" }).focus();
  await user.keyboard(`{ArrowDown}{Home}${"{ArrowDown}".repeat(index)}{Enter}`);
}
describe("FgoSummonProbability", () => {
  it("starts KR in manual mode, retains invalid raw fields and withholds stale results", () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    render(h(FgoSummonProbability, { region: "KR", catalog }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "확률 자료" })).toHaveTextContent("KR 직접 입력");
    expect(screen.getByLabelText("복수 획득 확률 결과")).toHaveTextContent("110회");
    fireEvent.change(screen.getByLabelText("대상 개별 확률 (%)"), { target: { value: "0.1234567" } });
    fireEvent.change(screen.getByLabelText("호부 예산"), { target: { value: "2" } });
    expect(screen.getByLabelText("대상 개별 확률 (%)")).toHaveValue("0.1234567");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("대상 개별 확률 (%)"), { target: { value: "0.8" } });
    fireEvent.change(screen.getByLabelText("호부 예산"), { target: { value: "-1" } });
    expect(screen.getByLabelText("호부 예산")).toHaveValue("-1");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
  });
  it("clears discarded numeric validity when switching modes but preserves the visible probability draft", async () => {
    render(h(FgoSummonProbability, { region: "KR", catalog }));
    fireEvent.change(screen.getByLabelText("일반 성정석 예산"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("대상 개별 확률 (%)"), { target: { value: "0.1234567" } });
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    await mode(1);
    expect(screen.getByLabelText("대상 개별 확률 (%)")).toHaveValue("0.1234567");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("대상 개별 확률 (%)"), { target: { value: "0.8" } });
    expect(screen.getByLabelText("복수 획득 확률 결과")).toBeVisible();
    await mode(0);
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("300");
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByLabelText("복수 획득 확률 결과")).toHaveTextContent("110회");
  });
  it("clears a discarded pity draft when toggled without clearing another visible invalid input", async () => {
    render(h(FgoSummonProbability, { region: "KR", catalog }));
    const user = userEvent.setup();
    const toggle = screen.getByRole("checkbox", { name: "반복 330회 확정 소환 적용" });
    await user.click(toggle);
    fireEvent.change(screen.getByLabelText("현재 픽업 미획득 천장 진행 (0~329)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("일반 성정석 예산"), { target: { value: "" } });
    await user.click(toggle);
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByLabelText("현재 픽업 미획득 천장 진행 (0~329)")).toHaveValue("0");
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("일반 성정석 예산"), { target: { value: "300" } });
    expect(screen.getByLabelText("복수 획득 확률 결과")).toHaveTextContent("110회");
  });
  it("caps daily paid pulls by days and quartz and gives no bonus", async () => {
    render(h(FgoSummonProbability, { region: "KR", catalog }));
    await mode(1);
    fireEvent.change(screen.getByLabelText("유료 성정석 예산"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("같은 배너의 이용 가능 일수"), { target: { value: "10" } });
    expect(screen.getByLabelText("복수 획득 확률 결과")).toHaveTextContent("10회 · 유료 성정석 10개 사용 · 보너스 없음");
  });
  it("calculates a guaranteed pool separately and blocks insufficient paid budget", async () => {
    render(h(FgoSummonProbability, { region: "KR", catalog }));
    await mode(2);
    expect(screen.getByLabelText("복수 획득 확률 결과")).toHaveTextContent("20%");
    fireEvent.change(screen.getByLabelText("유료 성정석 예산"), { target: { value: "14" } });
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    expect(screen.getByText("유료 성정석 예산이 확정 소환 비용보다 부족합니다.")).toBeVisible();
  });
  it("loads JP data explicitly and shows real CE portraits without claiming KR mapping", async () => {
    const ce = { id: 900100, collectionNo: 2599, name: "일본 픽업 예장", kind: "equip", rarity: 5, face: "https://static.atlasacademy.io/JP/Equip/900100.png" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sourceRegion: "JP", sourceUrl: "https://example.com", banners: [{ id: "b", name: "일본 참고 배너", start: 1778058000, sourceUrl: null, servants: [], equips: [ce], missingServants: [], missingEquips: [], variants: [{ title: "예장 픽업", groups: [{ isSvt: false, rarity: 5, weight: 2.8, ids: [2599] }] }] }] }) }));
    render(h(FgoSummonProbability, { region: "JP", catalog: { ...catalog, region: "JP" } }));
    await waitFor(() => expect(screen.queryByText("일본 배너를 불러오는 중…")).not.toBeInTheDocument());
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "일본 참고 배너" }));
    await user.click(screen.getByRole("option", { name: /일본 참고 배너/ }));
    expect(screen.getByAltText("일본 픽업 예장")).toHaveAttribute("src", ce.face);
    await user.click(screen.getByRole("combobox", { name: "확률 계산 대상" }));
    await user.click(screen.getByRole("option", { name: /일본 픽업 예장/ }));
    expect(screen.getByRole("checkbox", { name: "반복 330회 확정 소환 적용" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "참고 확률 적용" }));
    expect(screen.getByLabelText("대상 개별 확률 (%)")).toHaveValue("2.8");
    expect(within(screen.getByLabelText("복수 획득 확률 결과")).getByText("최소 5장 추가 획득")).toBeVisible();
  });
});
