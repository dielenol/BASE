/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoCalendarPanel } from "./calendar";
import { emptyFgoSummonPlanning, type FgoSummonPlanning } from "@/modules/fgo/summon-types";
import type { FgoScheduleEntry } from "@/modules/fgo/calendar-types";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.fill; delete attrs.unoptimized; return h("img", attrs); } }));
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
const entry: FgoScheduleEntry = { id: "KR:pickup:1", kind: "pickup", title: "서버 픽업", startAt: "2026-10-25T00:00:00+09:00", endAt: null, confidence: "confirmed", source: "atlas", sourceUrl: "https://example.test/source", image: "https://example.test/banner.png", servantIds: [1], summonType: "stone" };
const calendar = (region: string, month: string, entries: FgoScheduleEntry[] = []) => ({ region, month, fetchedAt: "2026-10-23", entries, notice: "종료 시각이 확인되지 않았어요." });
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("FgoCalendarPanel", () => {
  it("ignores old month and region responses and reloads after Activity visibility returns", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-23T00:00:00Z"));
    const pending: Array<{ url: string; init?: RequestInit; finish: (value: Response) => void }> = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => new Promise<Response>((finish) => pending.push({ url, init, finish }))));
    const props = { planning: emptyFgoSummonPlanning(), catalog: null, disabled: false, onChange: vi.fn(), onAddTarget: vi.fn() };
    const view = render(h(FgoCalendarPanel, { ...props, region: "KR" }));
    await waitFor(() => expect(pending).toHaveLength(1));
    await userEvent.click(screen.getByRole("button", { name: "일정 다음 달" }));
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].init?.signal?.aborted).toBe(true);
    pending[1].finish(json(calendar("KR", "2026-11", [{ ...entry, title: "11월 최신", startAt: "2026-11-02T00:00:00+09:00" }])));
    expect(await screen.findByText("11월 최신")).toBeVisible();
    pending[0].finish(json(calendar("KR", "2026-10", [entry])));
    await waitFor(() => expect(screen.queryByText("서버 픽업")).not.toBeInTheDocument());
    view.rerender(h(FgoCalendarPanel, { ...props, region: "JP" }));
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(screen.queryByText("11월 최신")).not.toBeInTheDocument();
    expect(pending[2].url).toContain("region=JP&month=2026-11");
    view.rerender(h(FgoCalendarPanel, { ...props, region: "JP", active: false }));
    expect(pending[2].init?.signal?.aborted).toBe(true);
    pending[2].finish(json(calendar("JP", "2026-11", [{ ...entry, title: "숨기기 전 응답", startAt: "2026-11-01T00:00:00+09:00" }])));
    view.rerender(h(FgoCalendarPanel, { ...props, region: "JP", active: true }));
    await waitFor(() => expect(pending).toHaveLength(4));
    pending[3].finish(json(calendar("JP", "2026-11", [{ ...entry, title: "복귀 후 최신", startAt: "2026-11-01T00:00:00+09:00" }])));
    expect(await screen.findByText("복귀 후 최신")).toBeVisible();
    expect(screen.queryByText("숨기기 전 응답")).not.toBeInTheDocument();
  });

  it("retries server failure while manual estimated schedules remain editable and linkable", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-01T00:00:00Z"));
    let attempt = 0;
    vi.stubGlobal("fetch", vi.fn(async () => ++attempt === 1 ? json({ message: "일정 연결 오류" }, 503) : json(calendar("KR", "2026-10", [entry]))));
    const onAddTarget = vi.fn();
    function Harness() {
      const [planning, setPlanning] = useState<FgoSummonPlanning>(emptyFgoSummonPlanning);
      return h(FgoCalendarPanel, { region: "KR", planning, catalog: null, disabled: false, onChange: setPlanning, onAddTarget });
    }
    render(h(Harness));
    expect(await screen.findByText(/서버 일정을 불러오지 못했어요/)).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "일정 직접 등록" }));
    await user.type(screen.getByRole("textbox", { name: "일정 제목" }), "예상 픽업");
    screen.getByRole("combobox", { name: "직접 일정 종류" }).focus();
    await user.keyboard("{ArrowDown}{End}{Enter}");
    await user.click(screen.getByRole("button", { name: "일정 반영" }));
    expect(screen.getByText("직접 등록 · 예상")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "소환 목표로 추가" }));
    expect(onAddTarget).toHaveBeenCalledWith(expect.objectContaining({ source: "manual", confidence: "estimated", summonType: "stone", id: expect.stringMatching(/^manual:/) }));
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("서버 픽업")).toBeVisible();
    expect(screen.getByRole("img", { name: "서버 픽업 배너" })).toHaveAttribute("src", entry.image);
    expect(screen.getByText(/2026-10-25 ~ 종료 미확인/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "일정 삭제" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "계속" }));
    expect(screen.queryByText("예상 픽업")).not.toBeInTheDocument();
  });

  it("rejects invalid manual source links and excludes paid and ended banners from new goals", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-23T00:00:00Z"));
    vi.stubGlobal("fetch", vi.fn(async () => json(calendar("KR", "2026-10", [
      { ...entry, id: "paid", title: "유료 픽업", summonType: "chargeStone" },
      { ...entry, id: "ended", title: "종료 픽업", startAt: "2026-10-01T00:00:00+09:00", endAt: "2026-10-02T00:00:00+09:00" },
    ]))));
    render(h(FgoCalendarPanel, { region: "KR", planning: emptyFgoSummonPlanning(), catalog: null, disabled: false, onChange: vi.fn(), onAddTarget: vi.fn() }));
    expect(await screen.findByText("유료 픽업")).toBeVisible();
    expect(screen.getByRole("button", { name: "소환 목표로 추가" })).toBeDisabled();
    expect(screen.getByText(/유료 성정석 전용/)).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "일정 직접 등록" }));
    await user.type(screen.getByRole("textbox", { name: "일정 제목" }), "잘못된 출처");
    await user.type(screen.getByRole("textbox", { name: "일정 출처 URL" }), "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: "일정 반영" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(screen.getByText("출처는 사용자 정보가 없는 HTTPS 링크를 입력하세요.")).toBeVisible();
  });
});
