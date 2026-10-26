/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h, useState, type ComponentProps } from "react";
import { createFgoEventDraft, createFgoEventPlanDraft, fgoEventDraftSchema, type FgoEventDraft } from "@/modules/fgo/event-draft";
import { emptyFgoCalculatorDrafts, type FgoCalculatorDrafts } from "@/modules/fgo/calculator-drafts";
import { FgoCalculatorDraftProvider } from "./calculator-drafts";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FgoEventData, FgoQuestData } from "@/modules/fgo/event-types";
import type { FgoCatalog } from "@/modules/fgo/types";
import { FgoEventPlanner } from "./event-planner";
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.fill; delete attrs.unoptimized; return h("img", attrs); } }));
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
const icon = "https://static.atlasacademy.io/KR/Items/100.png";
const catalog: FgoCatalog = { region: "KR", fetchedAt: "", servants: [], equips: [{ id: 9407560, collectionNo: 1966, name: "보너스 예장", kind: "equip", rarity: 5, className: "", face: icon, atkMax: 1000, hpMax: 1000 }], items: [{ id: 6501, name: "재료", icon }] };
const event: FgoEventData = { region: "KR", id: 1, name: "가을 행사", startAt: "2026-10-01T00:00:00Z", endAt: "2026-10-31T00:00:00Z", sourceUrl: "https://api.atlasacademy.io/nice/KR/event/1", notice: "공개 상점", currencies: [{ id: 100, name: "행사 화폐", icon, traits: [11016] }], shop: [{ id: 11, name: "재료", detail: "", currencyId: 100, unitCost: 44, quantity: 2, limit: 10, rewardType: "item", rewardIds: [6501], rewardIcon: null, conditions: [] }], quests: [{ id: 20, name: "행사 노드", location: "장소", ap: 40, recommendLevel: "90", phases: [1], openedAt: "2026-10-01", closedAt: "2026-10-31" }] };
const quest: FgoQuestData = { region: "KR", sourceRegion: "JP", id: 20, phase: 1, name: "행사 노드", ap: 40, recommendLevel: "90", waves: [], drops: [{ type: "item", itemId: 100, quantity: 3, expectedStacks: 11, samples: 100 }], sourceUrl: "https://api.atlasacademy.io/nice/JP/quest/20/1", notice: "일본 서버 표본입니다." };
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function SavedPlanner({ initial, onUpdate }: { initial: FgoEventDraft; onUpdate: (draft: FgoEventDraft) => void }) {
  const [drafts, setDrafts] = useState<FgoCalculatorDrafts>(() => ({ ...emptyFgoCalculatorDrafts(), event: initial }));
  const update: ComponentProps<typeof FgoCalculatorDraftProvider>["update"] = (tool, updater) => setDrafts((current) => {
    const next = { ...current, [tool]: updater(current[tool]) };
    if (next.event) onUpdate(next.event);
    return next;
  });
  return h(FgoCalculatorDraftProvider, { drafts, update, children: h(FgoEventPlanner, { region: "KR", catalog }) });
}

describe("FgoEventPlanner", () => {
  it("applies percentage point CE bonuses, combines all shop costs, discounts AP and restores the saved plan", async () => {
    const expanded: FgoEventData = { ...event, currencies: [...event.currencies, { id: 101, name: "두 번째 화폐", icon, traits: [] }, { id: 102, name: "명성 포인트", icon, traits: [10289], kind: "point" }], shop: [{ ...event.shop[0], costs: [{ currencyId: 100, unitCost: 44 }, { currencyId: 101, unitCost: 5 }] }] };
    const drops = { ...quest, drops: [...quest.drops, { type: "item", itemId: 101, quantity: 1, expectedStacks: 5, samples: 100 }] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : url.includes("equipId=") ? { bonuses: [{ equipId: 9407560, itemId: 102, name: "보너스 예장", face: icon, kind: "percent", normal: 30, maxLimitBreak: 60 }], notice: "확인한 포인트 증가율" } : url.includes("/quest?") ? drops : expanded)));
    let saved = { ...createFgoEventDraft(), eventId: 1, draftId: 1 };
    const onUpdate = (draft: FgoEventDraft) => { saved = draft; };
    const view = render(h(SavedPlanner, { initial: saved, onUpdate }));
    const user = userEvent.setup();
    await screen.findByText("가을 행사");
    expect(screen.getByText(/행사 화폐 44개 \+ 두 번째 화폐 5개/)).toBeVisible();
    screen.getByRole("combobox", { name: "이벤트 주회 퀘스트" }).focus(); await user.keyboard("{ArrowDown}{End}{Enter}");
    await screen.findByText(/통계 출처: JP/);
    const enter = async (label: string, value: string) => { await user.clear(screen.getByLabelText(label)); await user.type(screen.getByLabelText(label), value); };
    await enter("재료 교환 횟수 (11)", "3");
    await enter("명성 포인트 목표 누적량", "1000");
    expect(screen.getByText("필요 자료 부족회 · 자료 부족AP")).toBeVisible();
    await enter("명성 포인트 주회당 기본 기대량 (직접 확인)", "100");
    await enter("확인한 AP 할인율 (%)", "50");
    await user.type(screen.getByLabelText("보너스 예장 이름 또는 도감번호"), "1966"); await user.click(screen.getByRole("button", { name: /보너스 예장/ }));
    await screen.findByText(/최대해방 \+60%/);
    screen.getByRole("combobox", { name: "보너스 예장 해방 상태" }).focus(); await user.keyboard("{ArrowDown}{End}{Enter}");
    await user.click(screen.getByRole("button", { name: "이 예장 구성으로 보너스 설정" }));
    expect(screen.getByLabelText("명성 포인트 획득량 증가 (%)")).toHaveValue("60");
    expect(screen.getByText("필요 7회 · 140AP")).toBeVisible();
    const hydrated = fgoEventDraftSchema.parse(JSON.parse(JSON.stringify(saved)));
    expect(hydrated.plans["1"]).toMatchObject({ pointTargets: { "102": 1000 }, pointBase: { "102": 100 }, percentageBonuses: { "102": 60 }, apDiscount: 50 });
    view.unmount(); render(h(SavedPlanner, { initial: hydrated, onUpdate }));
    await screen.findByText("필요 7회 · 140AP");
    expect(screen.getByLabelText("확인한 AP 할인율 (%)")).toHaveValue("50");
    await enter("확인한 AP 할인율 (%)", "101");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
    screen.getByRole("combobox", { name: "AP 비용 적용 방식" }).focus(); await user.keyboard("{ArrowDown}{End}{Enter}");
    expect(screen.getByLabelText("게임에서 확인한 주회당 AP")).toHaveValue("");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("게임에서 확인한 주회당 AP"), "13");
    expect(screen.getByText("필요 7회 · 91AP")).toBeVisible();
    expect(fgoEventDraftSchema.parse(saved).plans["1"].effectiveAp).toBe(13);
  });

  it("adds compatible defaults to an old event snapshot without losing existing purchases or invalid raw text", () => {
    const plan: Record<string, unknown> = { ...createFgoEventPlanDraft(5), purchases: { "11": 3 }, rawInputs: { hours: { value: 5, text: "-5" } } };
    for (const key of ["percentageBonuses", "pointTargets", "pointBase", "apDiscount", "effectiveAp"]) delete plan[key];
    const result = fgoEventDraftSchema.parse({ ...createFgoEventDraft(), plans: { "1": plan } });
    expect(result.plans["1"]).toMatchObject({ purchases: { "11": 3 }, rawInputs: { hours: { value: 5, text: "-5" } }, percentageBonuses: {}, pointTargets: {}, pointBase: {}, apDiscount: 0, effectiveAp: null });
  });

  it("calculates real shop purchases, applies a verified MLB CE, and hides results for invalid raw inputs", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : url.includes("equipId=") ? { bonuses: [{ equipId: 9407560, itemId: 100, name: "보너스 예장", face: icon, normal: 1, maxLimitBreak: 2 }], notice: "개수 보너스만 제공" } : url.includes("/quest?") ? quest : event)));
    const user = userEvent.setup(); render(h(FgoEventPlanner, { region: "KR", catalog }));
    await user.clear(screen.getByLabelText("이벤트 ID 직접 입력")); await user.type(screen.getByLabelText("이벤트 ID 직접 입력"), "1"); await user.click(screen.getByRole("button", { name: "불러오기" }));
    expect(await screen.findByText("가을 행사")).toBeVisible(); expect(screen.getByRole("img", { name: "재료" })).toHaveAttribute("src", icon);
    await user.clear(screen.getByLabelText("재료 교환 횟수 (11)")); await user.type(screen.getByLabelText("재료 교환 횟수 (11)"), "3");
    screen.getByRole("combobox", { name: "이벤트 주회 퀘스트" }).focus(); await user.keyboard("{ArrowDown}{End}{Enter}");
    expect(await screen.findByText(/통계 출처: JP/)).toBeVisible(); expect(screen.getByText("필요 4회 · 160AP")).toBeVisible();
    await user.type(screen.getByLabelText("보너스 예장 이름 또는 도감번호"), "1966"); await user.click(screen.getByRole("button", { name: /보너스 예장/ }));
    expect(await screen.findByText(/일반 \+1 \/ 최대해방 \+2/)).toBeVisible();
    screen.getByRole("combobox", { name: "보너스 예장 해방 상태" }).focus(); await user.keyboard("{ArrowDown}{End}{Enter}"); await user.click(screen.getByRole("button", { name: "이 예장 구성으로 보너스 설정" }));
    expect(screen.getByLabelText("행사 화폐 묶음당 추가 개수")).toHaveValue("2"); expect(screen.getByText("필요 3회 · 120AP")).toBeVisible();
    await user.clear(screen.getByLabelText("행사 화폐 묶음당 추가 개수")); await user.type(screen.getByLabelText("행사 화폐 묶음당 추가 개수"), "-2");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument(); expect(screen.getByText(/올바른 입력 전에는 결과를 표시하지 않습니다/)).toBeVisible();
    await user.clear(screen.getByLabelText("행사 화폐 묶음당 추가 개수")); await user.type(screen.getByLabelText("행사 화폐 묶음당 추가 개수"), "0");
    await user.clear(screen.getByLabelText("금사과 1개 회복 AP (최대 AP)")); await user.type(screen.getByLabelText("금사과 1개 회복 AP (최대 AP)"), "0");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
  }, 15000);

  it("replaces only the CE's bonus draft and validity while preserving another currency's invalid input", async () => {
    const twoCurrencies = { ...event, currencies: [...event.currencies, { id: 101, name: "다른 화폐", icon, traits: [11017] }] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : url.includes("equipId=") ? { bonuses: [{ equipId: 9407560, itemId: 100, name: "보너스 예장", face: icon, normal: 1, maxLimitBreak: 2 }], notice: "개수 보너스만 제공" } : twoCurrencies)));
    const user = userEvent.setup(); render(h(FgoEventPlanner, { region: "KR", catalog }));
    await user.clear(screen.getByLabelText("이벤트 ID 직접 입력")); await user.type(screen.getByLabelText("이벤트 ID 직접 입력"), "1"); await user.click(screen.getByRole("button", { name: "불러오기" }));
    await screen.findByText("가을 행사");
    const bonusLabel = "행사 화폐 묶음당 추가 개수";
    await user.clear(screen.getByLabelText(bonusLabel)); await user.type(screen.getByLabelText(bonusLabel), "1");
    // The CE applies the same valid numeric value (1), so a prop value change alone cannot clear this draft.
    await user.clear(screen.getByLabelText(bonusLabel)); await user.type(screen.getByLabelText(bonusLabel), "-1");
    await user.clear(screen.getByLabelText("다른 화폐 묶음당 추가 개수")); await user.type(screen.getByLabelText("다른 화폐 묶음당 추가 개수"), "-2");
    await user.type(screen.getByLabelText("보너스 예장 이름 또는 도감번호"), "1966"); await user.click(screen.getByRole("button", { name: /보너스 예장/ }));
    await screen.findByText(/일반 \+1 \/ 최대해방 \+2/); await user.click(screen.getByRole("button", { name: "이 예장 구성으로 보너스 설정" }));
    expect(screen.getByLabelText(bonusLabel)).toHaveValue("1"); expect(screen.getByLabelText(bonusLabel)).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByLabelText("다른 화폐 묶음당 추가 개수")).toHaveValue("-2"); expect(screen.getByLabelText("다른 화폐 묶음당 추가 개수")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("다른 화폐 묶음당 추가 개수")); await user.type(screen.getByLabelText("다른 화폐 묶음당 추가 개수"), "0");
    expect(screen.getByRole("region", { name: "이벤트 파밍 계산 결과" })).toBeVisible();
  });

  it("aborts old region requests and never displays the late event payload", async () => {
    const pending: Array<{ url: string; signal?: AbortSignal | null; finish: (value: Response) => void }> = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => url.includes("/calendar?") ? Promise.resolve(json({ entries: [] })) : new Promise<Response>((finish) => pending.push({ url, signal: init?.signal, finish }))));
    const user = userEvent.setup(); const view = render(h(FgoEventPlanner, { region: "KR", catalog }));
    await user.clear(screen.getByLabelText("이벤트 ID 직접 입력")); await user.type(screen.getByLabelText("이벤트 ID 직접 입력"), "1"); await user.click(screen.getByRole("button", { name: "불러오기" }));
    await waitFor(() => expect(pending).toHaveLength(1)); view.rerender(h(FgoEventPlanner, { region: "JP", catalog: { ...catalog, region: "JP" } }));
    expect(pending[0].signal?.aborted).toBe(true); pending[0].finish(json(event));
    await waitFor(() => expect(screen.queryByText("가을 행사")).not.toBeInTheDocument());
    expect(within(screen.getByLabelText("이벤트 ID 직접 입력").closest("label")!).getByRole("textbox")).toHaveValue("0");
  });
  it("keeps separate event plans and restores raw inputs from an account save", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : { ...event, id: url.includes("id=2") ? 2 : 1, name: url.includes("id=2") ? "겨울 행사" : "가을 행사" })));
    const user = userEvent.setup();
    let saved = { ...createFgoEventDraft(), eventId: 1, draftId: 1 };
    const onUpdate = (draft: FgoEventDraft) => { saved = draft; };
    const view = render(h(SavedPlanner, { initial: saved, onUpdate }));
    await screen.findByText("가을 행사");
    const purchase = () => screen.getByLabelText("재료 교환 횟수 (11)");
    await user.clear(purchase()); await user.type(purchase(), "3");
    await user.clear(purchase()); await user.type(purchase(), "-3");
    await user.clear(screen.getByLabelText("이벤트 ID 직접 입력")); await user.type(screen.getByLabelText("이벤트 ID 직접 입력"), "2");
    await user.click(screen.getByRole("button", { name: "불러오기" })); await screen.findByText("겨울 행사");
    expect(purchase()).toHaveValue("0");
    await user.clear(purchase()); await user.type(purchase(), "5");
    await user.clear(screen.getByLabelText("이벤트 ID 직접 입력")); await user.type(screen.getByLabelText("이벤트 ID 직접 입력"), "1");
    await user.click(screen.getByRole("button", { name: "불러오기" })); await screen.findByText("가을 행사");
    expect(purchase()).toHaveValue("-3");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
    expect(saved.plans["2"].purchases["11"]).toBe(5);
    expect(fgoEventDraftSchema.safeParse(saved).success).toBe(true);
    view.unmount();
    const hydrated = fgoEventDraftSchema.parse(JSON.parse(JSON.stringify(saved)));
    render(h(SavedPlanner, { initial: hydrated, onUpdate }));
    await screen.findByText("가을 행사");
    expect(purchase()).toHaveValue("-3");
    expect(purchase()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
  }, 15000);

  it("does not publish changes while mounting or fetching defaults, including invalid saved drafts", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : event)));
    const onUpdate = vi.fn();
    const initial = { ...createFgoEventDraft(), eventId: 1, draftId: 1 };
    const view = render(h(SavedPlanner, { initial, onUpdate }));
    await screen.findByText("가을 행사");
    expect(onUpdate).not.toHaveBeenCalled();
    expect(initial.plans).toEqual({});
    view.unmount();
    const plan = createFgoEventPlanDraft(10);
    plan.purchases["11"] = 3;
    plan.rawInputs["purchase:11"] = { value: 3, text: "-3" };
    render(h(SavedPlanner, { initial: { ...initial, plans: { "1": plan } }, onUpdate }));
    await screen.findByText("가을 행사");
    expect(screen.getByLabelText("재료 교환 횟수 (11)")).toHaveValue("-3");
    expect(screen.queryByRole("region", { name: "이벤트 파밍 계산 결과" })).not.toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("restores invalid direct IDs and CE configuration without enabling stale actions", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : url.includes("equipId=") ? { bonuses: [{ equipId: 9407560, itemId: 100, name: "보너스 예장", face: icon, normal: 1, maxLimitBreak: 2 }], notice: "개수 보너스만 제공" } : event)));
    const plan = { ...createFgoEventPlanDraft(12), ceSearch: "1966", equipId: 9407560, copies: 2, limitBreak: "mlb" as const, rawInputs: { copies: { value: 2, text: "-2" } } };
    const initial = { ...createFgoEventDraft(), eventId: 1, draftId: 1, rawInputs: { draftId: { value: 1, text: "-1" } }, plans: { "1": plan } };
    const onUpdate = vi.fn();
    render(h(SavedPlanner, { initial, onUpdate }));
    await screen.findByText(/일반 \+1 \/ 최대해방 \+2/);
    expect(screen.getByLabelText("이벤트 ID 직접 입력")).toHaveValue("-1");
    expect(screen.getByRole("button", { name: "불러오기" })).toBeDisabled();
    expect(screen.getByLabelText("보너스 예장 이름 또는 도감번호")).toHaveValue("1966");
    expect(screen.getByRole("combobox", { name: "보너스 예장 해방 상태" })).toHaveTextContent("최대해방");
    expect(screen.getByLabelText("같은 보너스 예장 장착 수")).toHaveValue("-2");
    expect(screen.getByRole("button", { name: "이 예장 구성으로 보너스 설정" })).toBeDisabled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("snapshots remaining hours on the first edit rather than marking fetched defaults dirty", async () => {
    const end = Date.parse(event.endAt);
    const now = vi.spyOn(Date, "now").mockReturnValue(end - 5 * 3_600_000);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(url.includes("/calendar?") ? { entries: [] } : event)));
    const onUpdate = vi.fn();
    render(h(SavedPlanner, { initial: { ...createFgoEventDraft(), eventId: 1, draftId: 1 }, onUpdate }));
    await screen.findByText("가을 행사");
    expect(screen.getByLabelText("앞으로 자연 회복할 시간")).toHaveValue("5");
    expect(onUpdate).not.toHaveBeenCalled();
    now.mockReturnValue(end - 4 * 3_600_000);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText("현재 사용 가능한 AP"));
    await user.type(screen.getByLabelText("현재 사용 가능한 AP"), "1");
    const saved = onUpdate.mock.lastCall?.[0] as FgoEventDraft;
    expect(saved.plans["1"].hours).toBe(4);
  });

  it("rejects unexpected runtime fields and excessive plan entries without dropping data", () => {
    expect(fgoEventDraftSchema.safeParse({ ...createFgoEventDraft(), loading: true }).success).toBe(false);
    expect(fgoEventDraftSchema.safeParse({ ...createFgoEventDraft(), plans: Object.fromEntries(Array.from({ length: 101 }, (_, index) => [String(index), createFgoEventPlanDraft(0)])) }).success).toBe(false);
    expect(fgoEventDraftSchema.safeParse({ ...createFgoEventDraft(), rawInputs: { draftId: { value: 1, text: "x".repeat(65) } } }).success).toBe(false);
  });

});
