/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoBattlePlanner } from "./battle-planner";
import type { FgoBattleData } from "@/modules/fgo/battle-types";
import type { FgoCatalog } from "@/modules/fgo/types";
import { createFgoBattleDraft, fgoBattleDraftSchema } from "@/modules/fgo/battle-draft";
import { emptyFgoCalculatorDrafts } from "@/modules/fgo/calculator-drafts";
import { FgoCalculatorDraftProvider } from "./calculator-drafts";
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => h("img", { src, alt }) }));
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
const catalog: FgoCatalog = { region: "JP", fetchedAt: "2026-10-24", servants: [{ id: 100100, collectionNo: 2, name: "알트리아", kind: "servant", rarity: 5, className: "saber", face: "https://static.atlasacademy.io/JP/Faces/f_1001000.png", atkMax: 10000, hpMax: 15000 }], equips: [], items: [] };
function data(): FgoBattleData { return { region: "JP", servant: { id: 100100, name: "알트리아", className: "saber", attribute: "earth", atkGrowth: Array(120).fill(10000), noblePhantasms: [{ id: 100101, name: "엑스칼리버", card: "buster", target: "all", supported: true, distribution: [100], npGain: [86, 86, 86, 86, 86], multipliers: Array.from({ length: 5 }, () => [3, 4, 4.5, 4.75, 5]), warnings: ["보구 후 gainNp는 직접 입력하세요."] }] }, equip: null, sourceUrl: "https://api.atlasacademy.io/nice/JP/servant/100100" }; }
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("FGO battle planner", () => {
  it("loads actual servant art/data, keeps damage and three-wave modes distinct, and blocks insufficient NP", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(data())); vi.stubGlobal("fetch", fetcher);
    render(h(FgoBattlePlanner, { region: "JP", catalog }));
    expect(await screen.findByLabelText("보구 피해 결과")).toBeVisible(); expect(screen.getByAltText("알트리아")).toBeVisible(); expect(screen.getByText(/보구 후 gainNp/)).toBeVisible();
    expect(fetcher).toHaveBeenCalledWith("/api/v1/fgo/battle?region=JP&servantId=100100", expect.objectContaining({ cache: "no-store" }));
    fireEvent.click(screen.getByRole("button", { name: "3턴 시뮬레이터" }));
    expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument(); expect(screen.getByLabelText("3웨이브 적 3 HP")).toBeVisible();
    for (let wave = 1; wave <= 3; wave += 1) for (let enemy = 1; enemy <= 3; enemy += 1) fireEvent.change(screen.getByLabelText(`${wave}웨이브 적 ${enemy} HP`), { target: { value: "1" } });
    expect(screen.getByText("현재 편성으로 3턴 불가")).toBeVisible(); expect(screen.getAllByText(/NP 부족/)).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("2턴 보구 전 충전 (%)"), { target: { value: "100" } }); fireEvent.change(screen.getByLabelText("3턴 보구 전 충전 (%)"), { target: { value: "100" } });
    expect(screen.getByText("입력한 조건에서 3턴 가능 (최소 난수)")).toBeVisible();
  });
  it("hides stale results for unfinished numbers and rejects level zero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json(data()))));
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    const hp = screen.getByLabelText("1웨이브 적 1 HP");
    fireEvent.change(hp, { target: { value: "" } });
    expect(hp).toHaveAttribute("aria-invalid", "true"); expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("포우 ATK"), { target: { value: "2000" } });
    expect(hp).toHaveValue(""); expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
    fireEvent.change(hp, { target: { value: "100" } }); expect(screen.getByLabelText("보구 피해 결과")).toBeVisible();
    fireEvent.change(screen.getByLabelText("서번트 레벨"), { target: { value: "0" } });
    expect(screen.getByLabelText("서번트 레벨")).toHaveValue("0"); expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
  });
  it.each(["시작 NP (%) · 예장·어펜드 포함", "1턴 보구 전 충전 (%)", "1턴 보구 후 고정 충전 (%)"])("ignores hidden %s errors and restores its unfinished draft after a mode roundtrip", async (label) => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json(data()))));
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    fireEvent.click(screen.getByRole("button", { name: "3턴 시뮬레이터" }));
    fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
    expect(screen.queryByLabelText("3턴 시뮬레이션 결과")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "보구 피해" }));
    expect(screen.getByLabelText("보구 피해 결과")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "3턴 시뮬레이터" }));
    expect(screen.getByLabelText(label)).toHaveValue("");
    expect(screen.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByLabelText("3턴 시뮬레이션 결과")).not.toBeInTheDocument();
  });
  it("restores unmounted later-wave drafts while preserving an invalid field that stays visible", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json(data()))));
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    fireEvent.click(screen.getByRole("button", { name: "3턴 시뮬레이터" }));
    for (const label of ["1웨이브 적 1 HP", "2웨이브 적 1 HP", "3턴 공격력 ↑ (%)"]) fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "보구 피해" }));
    expect(screen.getByLabelText("1웨이브 적 1 HP")).toHaveValue("");
    expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("1웨이브 적 1 HP"), { target: { value: "100000" } });
    expect(screen.getByLabelText("보구 피해 결과")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "3턴 시뮬레이터" }));
    expect(screen.getByLabelText("2웨이브 적 1 HP")).toHaveValue("");
    expect(screen.getByLabelText("3턴 공격력 ↑ (%)")).toHaveValue("");
    expect(screen.queryByLabelText("3턴 시뮬레이션 결과")).not.toBeInTheDocument();
  });
  it("replaces enemy drafts and validity together when importing equal canonical HP", async () => {
    const quest = { name: "검증 퀘스트", sourceRegion: "JP", notice: "", waves: [1, 2, 3].map((wave) => ({ wave, enemies: [{ name: "가져온 적", hp: 100000, className: "saber", attribute: "earth", npRate: 100 }] })) };
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.includes("/quest?") ? quest : data()))));
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    fireEvent.change(screen.getByLabelText("1웨이브 적 1 HP"), { target: { value: "" } });
    expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("퀘스트 ID"), { target: { value: "94141608" } });
    fireEvent.click(screen.getByRole("button", { name: "적 편성 가져오기" }));
    expect(await screen.findByLabelText("3턴 시뮬레이션 결과")).toBeVisible();
    expect(screen.getByLabelText("1웨이브 적 1 HP")).toHaveValue("100000");
    expect(screen.getByLabelText("1웨이브 적 1 HP")).not.toHaveAttribute("aria-invalid", "true");
  });
  it("cancels an outstanding data request on unmount", async () => {
    const fetcher = vi.fn().mockReturnValue(new Promise(() => {})); vi.stubGlobal("fetch", fetcher);
    const view = render(h(FgoBattlePlanner, { region: "JP", catalog }));
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal; view.unmount(); expect(signal.aborted).toBe(true);
  });
  it("rejects unsupported quest layouts without truncating imported foes", async () => {
    const fetcher = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.includes("/quest?") ? { waves: [{ wave: 1, enemies: Array(4).fill({}) }] } : data()))); vi.stubGlobal("fetch", fetcher);
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    fireEvent.change(screen.getByLabelText("퀘스트 ID"), { target: { value: "94141608" } }); fireEvent.click(screen.getByRole("button", { name: "적 편성 가져오기" }));
    await waitFor(() => expect(screen.getByText(/3웨이브·웨이브별 1~3명인 퀘스트만/)).toBeVisible()); expect(screen.getByLabelText("보구 피해 결과")).toBeVisible();
  });
  it("restores saved mechanics and unfinished text without dirtying the account on mount", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data())));
    const draft = createFgoBattleDraft(100100); draft.turns[0].enemies[0].breakBars = [5000];
    draft.rawInputs["1웨이브 적 1 HP"] = { value: 100000, text: "" };
    const update = vi.fn();
    render(h(FgoCalculatorDraftProvider, { drafts: { ...emptyFgoCalculatorDrafts(), battle: draft }, update, children: h(FgoBattlePlanner, { region: "JP", catalog }) }));
    expect(await screen.findByLabelText("1웨이브 적 1 브레이크 1 후 HP")).toHaveValue("5000");
    expect(screen.getByLabelText("1웨이브 적 1 HP")).toHaveValue("");
    expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });
  it("restores saved zero break HP for editing while blocking calculation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data())));
    const draft = createFgoBattleDraft(100100); draft.turns[0].enemies[0].breakBars = [0];
    draft.rawInputs["1웨이브 적 1 브레이크 1 후 HP"] = { value: 0, text: "0" };
    const restored = fgoBattleDraftSchema.parse(JSON.parse(JSON.stringify(draft)));
    render(h(FgoCalculatorDraftProvider, { drafts: { ...emptyFgoCalculatorDrafts(), battle: restored }, update: vi.fn(), children: h(FgoBattlePlanner, { region: "JP", catalog }) }));
    expect(await screen.findByLabelText("1웨이브 적 1 브레이크 1 후 HP")).toHaveValue("0");
    expect(screen.getByText("브레이크 후 HP는 1 이상의 정수여야 합니다.")).toBeVisible();
    expect(screen.queryByLabelText("보구 피해 결과")).not.toBeInTheDocument();
  });
  it("reports remaining break HP instead of allowing a three-wave clear", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data())));
    const draft = createFgoBattleDraft(100100); draft.mode = "three";
    for (const turn of draft.turns) { turn.enemies = [{ ...turn.enemies[0], hp: 1 }]; turn.charge = 100; }
    draft.turns[0].enemies[0].breakBars = [5000];
    render(h(FgoCalculatorDraftProvider, { drafts: { ...emptyFgoCalculatorDrafts(), battle: draft }, update: vi.fn(), children: h(FgoBattlePlanner, { region: "JP", catalog }) }));
    expect(await screen.findByText("현재 편성으로 3턴 불가")).toBeVisible();
    expect(screen.getAllByText(/브레이크: 다음 HP 5,000, 잔여 게이지 1개/)).toHaveLength(3);
    expect(screen.queryByText("입력한 조건에서 3턴 가능 (최소 난수)")).not.toBeInTheDocument();
  });
  it("shows unknown death rate explicitly instead of assuming a kill chance", async () => {
    const source = data(); source.servant.noblePhantasms[0].instantDeath = { timing: "before", rates: Array.from({ length: 5 }, () => Array(5).fill(100)), ignoresDeathRate: false };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(source)));
    render(h(FgoBattlePlanner, { region: "JP", catalog }));
    expect(await screen.findByLabelText("보구 피해 결과")).toBeVisible();
    expect(screen.getAllByText(/처치 확률 미확인/)).toHaveLength(3);
    expect(screen.getAllByText(/피해 전 즉사 확률 미확인/)).toHaveLength(3);
    expect(screen.getByLabelText("1웨이브 적 1 즉사율 확인")).toHaveTextContent("미확인");
  });
  it("does not let a late quest import overwrite edits made during the request", async () => {
    let finish!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => url.includes("/quest?") ? new Promise<Response>((resolve) => { finish = resolve; }) : Promise.resolve(Response.json(data()))));
    render(h(FgoBattlePlanner, { region: "JP", catalog })); await screen.findByLabelText("보구 피해 결과");
    fireEvent.change(screen.getByLabelText("퀘스트 ID"), { target: { value: "94141608" } });
    fireEvent.click(screen.getByRole("button", { name: "적 편성 가져오기" }));
    fireEvent.change(screen.getByLabelText("1웨이브 적 1 HP"), { target: { value: "17" } });
    finish(Response.json({ name: "검증", sourceRegion: "JP", notice: "", waves: [1, 2, 3].map((wave) => ({ wave, enemies: [{ name: "가져온 적", hp: 10, className: "saber" }] })) }));
    expect(await screen.findByText(/가져오는 동안 입력이 변경되어/)).toBeVisible();
    expect(screen.getByLabelText("1웨이브 적 1 HP")).toHaveValue("17");
  });
  it("aborts pending imports when account saving disables calculators", async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.fn().mockImplementation((url: string) => url.includes("/quest?") ? new Promise<Response>((resolve) => { finish = resolve; }) : Promise.resolve(Response.json(data())));
    vi.stubGlobal("fetch", fetcher);
    const draft = createFgoBattleDraft(100100); draft.questId = 94141608;
    const update = vi.fn(), drafts = { ...emptyFgoCalculatorDrafts(), battle: draft };
    const view = render(h(FgoCalculatorDraftProvider, { drafts, update, disabled: false, children: h(FgoBattlePlanner, { region: "JP", catalog }) }));
    await screen.findByLabelText("보구 피해 결과");
    fireEvent.click(screen.getByRole("button", { name: "적 편성 가져오기" }));
    const signal = fetcher.mock.calls.find(([url]) => String(url).includes("/quest?"))![1].signal as AbortSignal;
    view.rerender(h(FgoCalculatorDraftProvider, { drafts, update, disabled: true, children: h(FgoBattlePlanner, { region: "JP", catalog }) }));
    expect(signal.aborted).toBe(true);
    finish(Response.json({ waves: [] }));
    expect(await screen.findByText(/저장 또는 계정 전환으로 적 편성 가져오기를 취소/)).toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });
});
