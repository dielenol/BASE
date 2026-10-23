import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("./atlas", () => ({ fetchJson: vi.fn() }));
import { fetchJson } from "./atlas";
import { getFgoQuest, normalizeFgoEvent, normalizeFgoEventCe, normalizeFgoQuest, parseFgoEventQuery, parseFgoQuestQuery } from "./event-data";

const icon = "https://static.atlasacademy.io/JP/Items/1.png";
const currency = { id: 100, name: "행사 화폐", icon, individuality: [{ id: 11016, name: "unknown" }] };
const quest = { id: 901, name: "반복", type: "event", afterClear: "repeatLast", consumeType: "ap", consume: 40, recommendLv: "90++", phases: [1], openedAt: 1, closedAt: 1_893_423_600 };
const shop = { id: 1001, name: "재료", detail: "교환", payType: "eventItem", cost: { item: currency, amount: 20 }, purchaseType: "item", targetIds: [6501], setNum: 2, limitNum: 10 };
const event = { id: 80632, name: "이벤트", startedAt: 1, endedAt: 1_893_423_600, warIds: [1], shop: [shop] };
const enemy = { uniqueId: 1, name: "적", svt: { id: 100100, className: "saber", face: icon, attribute: "sky" }, serverMod: { tdRate: 1000 }, hp: 752580, atk: 10000, lv: 90, traits: [{ id: 2002, name: "dragon" }] };
const phase = { ...quest, phase: 1, drops: [{ type: "item", objectId: 100, num: 3, runs: 100, dropExpected: 11 }], stages: [{ wave: 1, enemies: [enemy] }] };
beforeEach(() => vi.clearAllMocks());

describe("FGO event source normalization", () => {
  it("includes repeatable event quests and exact shop unit costs, sets and limits", () => {
    const data = normalizeFgoEvent("JP", event, [{ id: 1, longName: "장소", spots: [{ name: "거점", quests: [quest, { ...quest, id: 902, afterClear: "close" }] }] }]);
    expect(data.quests).toEqual([expect.objectContaining({ id: 901, ap: 40, phases: [1], recommendLevel: "90++" })]);
    expect(data.shop[0]).toMatchObject({ unitCost: 20, quantity: 2, limit: 10, currencyId: 100 });
    expect(data.currencies[0]).toMatchObject({ id: 100, traits: [11016] });
  });
  it("excludes unsupported compound payments with an explicit notice and rejects a wrong war", () => {
    expect(normalizeFgoEvent("KR", { ...event, shop: [{ ...shop, payType: "commonConsume", consumes: [{}] }] }, []).notice).toContain("1건");
    expect(() => normalizeFgoEvent("KR", event, [{ id: 2, longName: "잘못된 장소", spots: [] }])).toThrow();
  });
  it("preserves drop bundles without treating them as item counts and maps actual enemies", () => {
    const data = normalizeFgoQuest("KR", "JP", phase);
    expect(data.drops[0]).toEqual({ type: "item", itemId: 100, quantity: 3, expectedStacks: 11, samples: 100 });
    expect(data.waves[0].enemies[0]).toMatchObject({ hp: 752580, className: "saber", attribute: "sky", npRate: 100, traits: [{ id: 2002, name: "dragon" }] });
    expect(data.notice).toContain("일본 서버");
    expect(data.sourceRegion).toBe("JP");
  });
  it("falls back to identical JP quest/phase for missing KR enemy/drop observations, retaining KR AP and title", async () => {
    vi.mocked(fetchJson).mockResolvedValueOnce({ ...phase, name: "한국 노드", consume: 30, drops: [], stages: [{ wave: 1, enemies: [] }] }).mockResolvedValueOnce(phase);
    const data = await getFgoQuest("KR", 901, 1);
    expect(data).toMatchObject({ name: "한국 노드", ap: 30, sourceRegion: "JP", id: 901, phase: 1 });
    expect(fetchJson).toHaveBeenNthCalledWith(2, "https://api.atlasacademy.io/nice/JP/quest/901/1", 12_000_000, false);
  });
  it("retains regional metadata if JP is unavailable and rejects mismatched phase identity", async () => {
    vi.mocked(fetchJson).mockResolvedValueOnce({ ...phase, drops: [], stages: [] }).mockRejectedValueOnce(new Error("unavailable"));
    expect((await getFgoQuest("KR", 901, 1)).sourceRegion).toBe("KR");
    vi.mocked(fetchJson).mockResolvedValueOnce({ ...phase, id: 902 });
    await expect(getFgoQuest("JP", 901, 1)).rejects.toThrow();
  });
  it("maps event CE normal/MLB AddCount through item individuality and excludes other events/rate effects", () => {
    const fn = (EventId: number, AddCount: number, funcType = "eventDropUp") => ({ funcType, svals: [{ EventId, Individuality: 11016, AddCount }] });
    const raw = { id: 9407560, type: "servantEquip", name: "예장", extraAssets: { faces: { equip: { "1": icon } } }, skills: [
      { condLimitCount: 0, functions: [fn(80632, 1), fn(80457, 100), fn(80632, 50, "eventDropRateUp")] },
      { condLimitCount: 4, functions: [fn(80632, 2)] },
    ] };
    expect(normalizeFgoEventCe(raw, 80632, [{ ...currency, traits: [11016] }])).toEqual([{ equipId: 9407560, name: "예장", face: icon, itemId: 100, normal: 1, maxLimitBreak: 2 }]);
  });
  it("rejects duplicate/unknown/unsafe query fields before upstream access", () => {
    for (const query of ["region=JP&id=1&id=2", "region=NA&id=1", "region=JP&id=0", "region=JP&id=1&url=https://evil.test", "region=JP&id=99999999999"]) expect(() => parseFgoEventQuery(new URLSearchParams(query))).toThrow();
    for (const query of ["region=JP&id=1", "region=JP&id=1&phase=101", "region=JP&id=1&phase=1&phase=2"]) expect(() => parseFgoQuestQuery(new URLSearchParams(query))).toThrow();
    expect(parseFgoQuestQuery(new URLSearchParams("region=KR&id=901&phase=1"))).toEqual({ region: "KR", id: 901, phase: 1 });
  });
});
