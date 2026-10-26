/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity, createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoWorkspace } from "./workspace";
import { fgoDraftKey, writeFgoDraft } from "./drafts";
import { emptyFgoSummonPlanning, newFgoSummonTarget } from "@/modules/fgo/summon-types";
import { emptyFgoAccount, newOwnedServant } from "@/modules/fgo/types";
import { FgoImage } from "./primitives";
import type { FgoCatalog, FgoEntity } from "@/modules/fgo/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const attrs = { ...props };
    delete attrs.fill;
    delete attrs.unoptimized;
    return h("img", attrs);
  },
}));
vi.mock("@/components/game-notebook-button", () => ({
  GameNotebookButton: () => h("a", { href: "/notes" }, "자유 페이지"),
}));
const servant: FgoEntity = {
  id: 100100,
  collectionNo: 1,
  name: "마슈 키리에라이트",
  kind: "servant",
  rarity: 3,
  className: "shielder",
  face: "https://example.test/mash.png",
  atkMax: 1000,
  hpMax: 2000,
};
const catalog: FgoCatalog = {
  region: "KR",
  fetchedAt: "2026-10-23",
  servants: [servant],
  equips: [],
  items: [],
};
const data = emptyFgoAccount("KR").data;
const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setupFetch(
  save: (init?: RequestInit) => Promise<Response> = async () =>
    json({ region: "KR", updatedAt: "saved", data }),
  farming?: (init?: RequestInit) => Promise<Response>,
) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") return save(init);
    if (url.includes("/farming") && farming) return farming(init);
    const region = url.includes("region=JP") ? "JP" : "KR";
    if (url.includes("/catalog")) return json({ ...catalog, region });
    if (url.includes("/detail"))
      return json({
        ...servant,
        illustrations: [
          { label: "영기재림 1", url: "https://example.test/full.png" },
        ],
        skills: [],
        noblePhantasms: [],
        ascensionMaterials: {},
        skillMaterials: {},
        appendSkillMaterials: {},
      });
    return json({ region, updatedAt: null, data });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("FgoWorkspace", () => {
  it("loads servant and craft essence costs separately when their numeric IDs coincide", async () => {
    const snapshot = { ...data, servants: [newOwnedServant(servant.id)], equips: [{ id: servant.id, level: 1, targetLevel: 20, copies: 1, limitBreak: false }, { id: 900001, level: 1, copies: 1, limitBreak: false }] };
    const fetcher = setupFetch();
    const base = fetcher.getMockImplementation()!;
    fetcher.mockImplementation((url, init) => url.includes("/account") ? Promise.resolve(json({ region: "KR", updatedAt: null, data: snapshot })) : base(url, init));
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "training-user", legacyRecordCount: 0 }));
    await screen.findByRole("button", { name: "보유 중" });
    await user.click(screen.getByRole("tab", { name: "육성 계획" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith(`/api/v1/fgo/detail?region=KR&kind=equip&id=${servant.id}`, expect.anything()));
    expect(fetcher).toHaveBeenCalledWith(`/api/v1/fgo/detail?region=KR&kind=servant&id=${servant.id}`, expect.anything());
    expect(fetcher.mock.calls.some(([url]) => url.includes("kind=equip&id=900001"))).toBe(false);
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
  });
  it("registers a servant and keeps edits pending until the save succeeds", async () => {
    let finish!: (response: Response) => void;
    const fetcher = setupFetch(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 2 }));
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    expect(screen.getByText("저장하지 않은 변경이 있어요")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    expect(screen.getByRole("button", { name: "저장 중…" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "게임 서버" })).toBeDisabled();
    const request = fetcher.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(JSON.parse(String(request?.[1]?.body)).data.servants[0].id).toBe(
      servant.id,
    );
    expect(
      sessionStorage.getItem(fgoDraftKey("test-user", "KR")),
    ).not.toBeNull();
    finish(
      json({
        region: "KR",
        updatedAt: "saved",
        data: {
          ...data,
          servants: [
            {
              id: servant.id,
              level: 1,
              npLevel: 1,
              current: {
                ascension: 0,
                skills: [1, 1, 1],
                appendSkills: [0, 0, 0, 0, 0],
              },
              target: {
                ascension: 0,
                skills: [1, 1, 1],
                appendSkills: [0, 0, 0, 0, 0],
              },
            },
          ],
        },
      }),
    );
    await screen.findByText("변경 사항을 저장했어요");
    expect(sessionStorage.getItem(fgoDraftKey("test-user", "KR"))).toBeNull();
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
  });

  it("retains local registration after a conflict and offers confirmed reload", async () => {
    setupFetch(async () =>
      json({ message: "다른 화면에서 변경되었습니다." }, 409),
    );
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    expect(
      await screen.findByText("다른 화면에서 변경되었습니다."),
    ).toBeVisible();
    expect(screen.getByText("저장하지 않은 변경이 있어요")).toBeVisible();
    expect(
      sessionStorage.getItem(fgoDraftKey("test-user", "KR")),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: "보유 중" })).toBeDisabled();
    await user.click(
      screen.getByRole("button", { name: /서버 최신 정보 다시 불러오기/ }),
    );
    expect(screen.getByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByRole("button", { name: "보유 중" })).toBeDisabled();
  });

  it("shows complete portrait art in detail and does not load farming eagerly", async () => {
    const fetcher = setupFetch();
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    await user.click(
      await screen.findByRole("button", { name: `${servant.name} 상세 보기` }),
    );
    const full = await screen.findByRole("img", {
      name: `${servant.name} 영기재림 1`,
    });
    expect(full).toHaveAttribute("src", "https://example.test/full.png");
    expect(full).toHaveClass("object-contain");
    expect(fetcher.mock.calls.some(([url]) => url.includes("/farming"))).toBe(
      false,
    );
  });

  it("restores a draft after leaving and returning through SPA navigation", async () => {
    setupFetch();
    const user = userEvent.setup();
    const view = render(
      h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }),
    );
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    view.unmount();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    expect(await screen.findByText(/미저장 변경을 복원했어요/)).toBeVisible();
    expect(
      await screen.findByRole("button", { name: "보유 중" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeEnabled();
  });

  it("keeps the original revision in a recovered draft so conflicts retain edits", async () => {
    const originalRevision = "2026-10-20T12:00:00.000Z";
    writeFgoDraft("test-user", {
      region: "KR",
      updatedAt: originalRevision,
      data: { ...data, servants: [newOwnedServant(servant.id)] },
    });
    const fetcher = setupFetch(async () =>
      json({ message: "서버 기록이 변경되었습니다." }, 409),
    );
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    await screen.findByText(/미저장 변경을 복원했어요/);
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    expect(
      await screen.findByText("서버 기록이 변경되었습니다."),
    ).toBeVisible();
    const request = fetcher.mock.calls.find(
      ([, init]) => init?.method === "PUT",
    );
    expect(JSON.parse(String(request?.[1]?.body)).expectedUpdatedAt).toBe(
      originalRevision,
    );
    expect(
      sessionStorage.getItem(fgoDraftKey("test-user", "KR")),
    ).not.toBeNull();
  });

  it("isolates recovered drafts by user and region", async () => {
    writeFgoDraft("owner", {
      region: "KR",
      updatedAt: null,
      data: { ...data, servants: [newOwnedServant(servant.id)] },
    });
    setupFetch();
    const user = userEvent.setup();
    const view = render(
      h(FgoWorkspace, { userId: "other-user", legacyRecordCount: 0 }),
    );
    expect(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    ).toBeEnabled();
    expect(
      screen.queryByText(/미저장 변경을 복원했어요/),
    ).not.toBeInTheDocument();
    view.unmount();
    render(h(FgoWorkspace, { userId: "owner", legacyRecordCount: 0 }));
    await screen.findByText(/미저장 변경을 복원했어요/);
    const selector = screen.getByRole("combobox", { name: "게임 서버" });
    selector.focus();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "일본 · JP" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "계속" }));
    expect(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    ).toBeEnabled();
    expect(
      screen.queryByText(/미저장 변경을 복원했어요/),
    ).not.toBeInTheDocument();
    expect(sessionStorage.getItem(fgoDraftKey("owner", "KR"))).toBeNull();
    expect(
      screen.getByRole("combobox", { name: "게임 서버" }),
    ).toHaveTextContent("일본 · JP");
  });

  it("clears a draft only after an explicit discard is confirmed", async () => {
    setupFetch();
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    await user.click(screen.getByRole("button", { name: "변경 버리기" }));
    expect(
      sessionStorage.getItem(fgoDraftKey("test-user", "KR")),
    ).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "계속" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "칼데아에 등록" }),
      ).toBeEnabled(),
    );
    expect(sessionStorage.getItem(fgoDraftKey("test-user", "KR"))).toBeNull();
  });

  it("rejects invalid draft data and warns when browser draft storage is unavailable", async () => {
    sessionStorage.setItem(
      fgoDraftKey("test-user", "KR"),
      JSON.stringify({
        version: 1,
        userId: "test-user",
        region: "KR",
        payload: { data: { ...data, qp: -1 }, expectedUpdatedAt: null },
      }),
    );
    setupFetch();
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "test-user", legacyRecordCount: 0 }));
    expect(
      await screen.findByText(/탭 임시 기록을 확인하지 못했어요/),
    ).toBeVisible();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    expect(screen.getByText(/임시 기록을 보관하지 못했어요/)).toBeVisible();
    expect(screen.getByText("저장하지 않은 변경이 있어요")).toBeVisible();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });

  it("releases an aborted save when an Activity-hidden route returns", async () => {
    let pendingSignal: AbortSignal | undefined;
    setupFetch(
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          pendingSignal = init?.signal ?? undefined;
          pendingSignal?.addEventListener(
            "abort",
            () => reject(new DOMException("aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    const user = userEvent.setup();
    const workspace = h(FgoWorkspace, {
      userId: "test-user",
      legacyRecordCount: 0,
    });
    const view = render(h(Activity, { mode: "visible", children: workspace }));
    await user.click(
      await screen.findByRole("button", { name: "칼데아에 등록" }),
    );
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    expect(screen.getByRole("button", { name: "저장 중…" })).toBeDisabled();
    view.rerender(h(Activity, { mode: "hidden", children: workspace }));
    await waitFor(() => expect(pendingSignal?.aborted).toBe(true));
    view.rerender(h(Activity, { mode: "visible", children: workspace }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "변경 저장" })).toBeEnabled(),
    );
    expect(screen.getByRole("combobox", { name: "게임 서버" })).toBeEnabled();
    expect(
      sessionStorage.getItem(fgoDraftKey("test-user", "KR")),
    ).not.toBeNull();
  });

  it("releases an aborted farming load when an Activity-hidden route returns", async () => {
    let pendingSignal: AbortSignal | undefined;
    setupFetch(
      undefined,
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          pendingSignal = init?.signal ?? undefined;
          pendingSignal?.addEventListener(
            "abort",
            () => reject(new DOMException("aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    const user = userEvent.setup();
    const workspace = h(FgoWorkspace, {
      userId: "test-user",
      legacyRecordCount: 0,
    });
    const view = render(h(Activity, { mode: "visible", children: workspace }));
    await screen.findByRole("button", { name: "칼데아에 등록" });
    await user.click(screen.getByRole("tab", { name: "재료·주회" }));
    await user.click(
      screen.getByRole("button", { name: "주회 통계 불러오기" }),
    );
    expect(
      screen.getByRole("button", { name: "통계 불러오는 중…" }),
    ).toBeDisabled();
    view.rerender(h(Activity, { mode: "hidden", children: workspace }));
    await waitFor(() => expect(pendingSignal?.aborted).toBe(true));
    view.rerender(h(Activity, { mode: "visible", children: workspace }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "주회 통계 불러오기" }),
      ).toBeEnabled(),
    );
  });

  it("restores an ongoing manual estimated schedule, defaults its goal to today and saves the linked plan", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-26T00:00:00Z"));
    const planning = emptyFgoSummonPlanning();
    const scheduleId = crypto.randomUUID();
    planning.schedules.push({ id: scheduleId, title: "직접 예상 픽업", kind: "pickup", startDate: "2026-10-25", endDate: "2026-10-30", confidence: "estimated", sourceUrl: "", note: "변경 가능" });
    writeFgoDraft("summon-user", { region: "KR", updatedAt: null, data: { ...data, summonPlanning: planning } });
    const fetcher = setupFetch(async (init) => json({ region: "KR", updatedAt: "saved", data: JSON.parse(String(init?.body)).data }));
    const base = fetcher.getMockImplementation()!;
    fetcher.mockImplementation((url, init) => url.includes("/calendar") ? Promise.resolve(json({ region: "KR", month: "2026-10", entries: [], notice: "", fetchedAt: "2026-10-01" })) : base(url, init));
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "summon-user", legacyRecordCount: 0 }));
    expect(await screen.findByText(/미저장 변경을 복원했어요/)).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "일정" }));
    expect(screen.getByText("직접 등록 · 예상")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "소환 목표로 추가" }));
    expect(screen.getByRole("tab", { name: "소환 계획" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("목표 1 이름")).toHaveValue("직접 예상 픽업");
    fireEvent.change(screen.getByLabelText("목표 1 성정석 예산"), { target: { value: "300" } });
    await user.click(screen.getByRole("tab", { name: "일정" }));
    await user.click(screen.getByRole("button", { name: "연결된 소환 목표 보기" }));
    expect(screen.getByText(/이미 소환 목표에 연결되어/)).toBeVisible();
    expect(screen.queryByLabelText("목표 2 이름")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    await screen.findByText("변경 사항을 저장했어요");
    const request = fetcher.mock.calls.find(([, init]) => init?.method === "PUT");
    const savedPlan = JSON.parse(String(request?.[1]?.body)).data.summonPlanning;
    expect(savedPlan.schedules).toEqual(planning.schedules);
    expect(savedPlan.targets).toHaveLength(1);
    expect(savedPlan.targets[0]).toMatchObject({ sourceId: `manual:${scheduleId}`, date: "2026-10-26", quartz: 300, ratePercent: 0.8, guarantee: false });
    expect(sessionStorage.getItem(fgoDraftKey("summon-user", "KR"))).toBeNull();
  });

  it("preserves invalid summon fields across tabs and blocks the shared save action", async () => {
    const planning = emptyFgoSummonPlanning();
    planning.targets = [newFgoSummonTarget(crypto.randomUUID(), "2026-10-25")];
    writeFgoDraft("summon-user", { region: "KR", updatedAt: null, data: { ...data, summonPlanning: planning } });
    setupFetch();
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "summon-user", legacyRecordCount: 0 }));
    await screen.findByText(/미저장 변경을 복원했어요/);
    await user.click(screen.getByRole("tab", { name: "소환 계획" }));
    fireEvent.change(screen.getByLabelText("목표 1 픽업 확률 (%)"), { target: { value: "0.12345" } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "도감" }));
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "소환 계획" }));
    expect(screen.getByLabelText("목표 1 픽업 확률 (%)")).toHaveValue("0.12345");
    fireEvent.change(screen.getByLabelText("목표 1 픽업 확률 (%)"), { target: { value: "0.1234" } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("현재 성정석"), { target: { value: "-1" } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    expect(screen.getByLabelText("현재 성정석")).toHaveValue("-1");
  });

  it("warns before leaving when only an unfinished numeric input changed", async () => {
    setupFetch();
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "unfinished-user", legacyRecordCount: 0 }));
    await screen.findByRole("button", { name: "칼데아에 등록" });
    await user.click(screen.getByRole("tab", { name: "소환 계획" }));
    fireEvent.change(screen.getByLabelText("현재 성정석"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "변경 버리기" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("현재 성정석"), { target: { value: "0" } });
    expect(screen.queryByRole("button", { name: "변경 버리기" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("현재 성정석"), { target: { value: "" } });
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await user.click(screen.getByRole("button", { name: "변경 버리기" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "계속" }));
    await waitFor(() => expect(screen.getByLabelText("현재 성정석")).toHaveValue("0"));
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
  });

  it("offers a retry when a thumbnail fails", async () => {
    const user = userEvent.setup();
    render(h(FgoImage, { src: servant.face, alt: servant.name }));
    fireEvent.error(screen.getByRole("img", { name: servant.name }));
    expect(screen.getByText(`${servant.name} · 이미지 없음`)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "이미지 재시도" }));
    await waitFor(() =>
      expect(
        screen.getByRole("img", { name: servant.name }),
      ).toBeInTheDocument(),
    );
  });
  it("saves calculator raw input atomically, restores it from the server and does not dirty on mount", async () => {
    let server = { region: "KR", updatedAt: null as string | null, data: structuredClone(data) };
    let finishSave: (() => void) | undefined;
    const fetcher = setupFetch((init) => new Promise<Response>((resolve) => {
      const request = JSON.parse(String(init?.body));
      finishSave = () => { server = { ...server, updatedAt: "2026-10-24T01:00:00.000Z", data: request.data }; resolve(json(server)); };
    }));
    const base = fetcher.getMockImplementation()!;
    fetcher.mockImplementation((url, init) => url.includes("/account") && init?.method !== "PUT" ? Promise.resolve(json(server)) : base(url, init));
    const user = userEvent.setup();
    let view = render(h(FgoWorkspace, { userId: "calculator-user", legacyRecordCount: 0 }));
    await screen.findByRole("button", { name: "칼데아에 등록" });
    await user.click(screen.getByRole("tab", { name: "소환 확률" }));
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    expect(sessionStorage.getItem(fgoDraftKey("calculator-user", "KR"))).toBeNull();
    fireEvent.change(screen.getByLabelText("일반 성정석 예산"), { target: { value: "777" } });
    fireEvent.change(screen.getByLabelText("호부 예산"), { target: { value: "-" } });
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    const draft = JSON.parse(sessionStorage.getItem(fgoDraftKey("calculator-user", "KR"))!);
    expect(draft.payload.data.calculators.probability).toMatchObject({ values: { quartz: 777, tickets: 0 }, rawInputs: { "ordinary:quartz": { value: 777, text: "777" }, "ordinary:tickets": { value: 0, text: "-" } } });
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    expect(screen.getByLabelText("일반 성정석 예산")).toBeDisabled();
    finishSave!();
    await screen.findByText("변경 사항을 저장했어요");
    expect(sessionStorage.getItem(fgoDraftKey("calculator-user", "KR"))).toBeNull();
    view.unmount();
    view = render(h(FgoWorkspace, { userId: "calculator-user", legacyRecordCount: 0 }));
    await screen.findByRole("button", { name: "칼데아에 등록" });
    await user.click(screen.getByRole("tab", { name: "소환 확률" }));
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("777");
    expect(screen.getByLabelText("호부 예산")).toHaveValue("-");
    expect(screen.queryByLabelText("복수 획득 확률 결과")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
    view.unmount();
  });

  it("keeps calculator edits and raw text after a stale save and clears them only on confirmed reload", async () => {
    setupFetch(async () => json({ message: "계산기 기록 충돌" }, 409));
    const user = userEvent.setup();
    render(h(FgoWorkspace, { userId: "calculator-conflict", legacyRecordCount: 0 }));
    await screen.findByRole("button", { name: "칼데아에 등록" });
    await user.click(screen.getByRole("tab", { name: "소환 확률" }));
    fireEvent.change(screen.getByLabelText("일반 성정석 예산"), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "변경 저장" }));
    await screen.findByText("계산기 기록 충돌");
    expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("");
    expect(sessionStorage.getItem(fgoDraftKey("calculator-conflict", "KR"))).not.toBeNull();
    await user.click(screen.getByRole("button", { name: /서버 최신 정보 다시 불러오기/ }));
    await user.click(screen.getByRole("button", { name: "계속" }));
    await waitFor(() => expect(screen.getByLabelText("일반 성정석 예산")).toHaveValue("300"));
    expect(screen.getByRole("button", { name: "변경 저장" })).toBeDisabled();
  });

});
