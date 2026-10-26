import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { getFgoCatalog, getFgoDetail, getFgoFarming, normalizeFgoCatalog, normalizeFgoDetail, normalizeFgoFarming, parseFgoDetailQuery, parseFgoRegion } from "./atlas";
import trainingFixture from "./fixtures/training.json";

const icon = "https://static.atlasacademy.io/KR/Items/6501.png";
const item = { id: 6501, name: "씨앗", icon, uses: ["skill"] };
const base = { id: 100100, collectionNo: 2, name: "알트리아", type: "normal", rarity: 5, className: "saber", face: icon, atkMax: 10000, hpMax: 15000 };
const rawDetail = { ...base, extraAssets: { charaGraph: { ascension: { "1": "https://static.atlasacademy.io/KR/CharaGraph/100100/a.png", "4": "https://static.atlasacademy.io/KR/CharaGraph/100100/b.png" }, costume: { "100130": "https://static.atlasacademy.io/KR/CharaGraph/100130/a.png" } } }, skills: [{ name: "직감", detail: "스타 획득", icon }], appendPassive: [{ num: 100, unlockMaterials: [{ item, amount: 120 }] }], ascensionMaterials: { "0": { items: [{ item, amount: 3 }], qp: 100 } } };
const rawDrops = { domusAurea: { itemIds: [6501], questIds: [93000001, 93000002, 93000003, 93000004], apCosts: [3, 4, 5, 6], runs: [1000, 500, 200, 100], sparseMatrix: { "0": { "0": 72.5, "1": 100, "2": 150, "3": 10 } } } };
const quest = { id: 93000001, name: "집터", type: "free", consumeType: "ap", consume: 3, afterClear: "repeatLast", openedAt: 0, closedAt: 2_000_000_000 };
const rawWars = [{ eventId: 0, longName: "후유키", spots: [{ name: "X-A", quests: [quest, { ...quest, id: 93000003, openedAt: 2_000_000_000 }, { ...quest, id: 93000004, closedAt: 1 }] }] }];

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Atlas normalizers", () => {
  it("shows Atlas numeric NP card types as player labels with a readable fallback", () => {
    const noblePhantasms = ["1", "2", "3", "4", "999", undefined].map((card) => ({ name: "보구", card }));
    expect(normalizeFgoDetail({ ...rawDetail, noblePhantasms }, "servant").noblePhantasms.map((np) => np.card))
      .toEqual(["Arts", "Buster", "Quick", "Extra", "기타 (999)", "미상"]);
  });
  it("preserves actual thumbnail, full portraits, costume and unlock costs", () => {
    const result = normalizeFgoDetail(rawDetail, "servant");
    expect(result.face).toBe(icon);
    expect(result.illustrations).toHaveLength(3);
    expect(result.illustrations[0].url).toContain("CharaGraph");
    expect(result.appendUnlockMaterials?.["0"].items[0].amount).toBe(120);
    expect(result.ascensionMaterials["0"].qp).toBe(100);
    expect(normalizeFgoDetail({ ...rawDetail, type: "servantEquip" }, "equip").kind).toBe("equip");
  });
  it("reads the thumbnail from Nice extraAssets.faces when the basic-only face field is absent", () => {
    const nice = { ...rawDetail, face: undefined, extraAssets: { ...rawDetail.extraAssets, faces: { ascension: { "1": icon } } } };
    expect(normalizeFgoDetail(nice, "servant").face).toBe(icon);
    expect(() => normalizeFgoDetail({ ...nice, extraAssets: {} }, "servant")).toThrow();
  });
  it("filters enemy-only collection entries and normalizes equipment without className", () => {
    const result = normalizeFgoCatalog("KR", [base, { ...base, id: 20, type: "enemyCollectionDetail" }], [{ ...base, className: undefined, type: "servantEquip" }], [item, { ...item, id: 99, name: "이벤트 포인트", uses: [] }]);
    expect(result.servants).toHaveLength(1);
    expect(result.equips[0].className).toBe("");
    expect(result.items).toHaveLength(1);
  });
  it("distinguishes servant-specific coins in both inventory and unlock requirements", () => {
    const result = normalizeFgoDetail({ ...rawDetail, coin: { item } }, "servant");
    expect(result.coin?.name).toBe("알트리아 · 씨앗");
    expect(result.appendUnlockMaterials?.["0"].items[0].item.name).toBe(result.coin?.name);
  });
  it.each(["http://static.atlasacademy.io/KR/a.png", "https://static.atlasacademy.io.evil.test/a", "https://user@static.atlasacademy.io/a", "https://evil.test/a"])("rejects unsafe media URL %s", (face) => {
    expect(() => normalizeFgoDetail({ ...rawDetail, face }, "servant")).toThrow("FGO 외부");
  });
  it("rejects missing image/cost shapes and wrong kind", () => {
    expect(() => normalizeFgoDetail({ ...rawDetail, ascensionMaterials: { "0": { items: [], qp: -1 } } }, "servant")).toThrow();
    expect(() => normalizeFgoDetail({ ...rawDetail, extraAssets: null }, "servant")).toThrow();
    expect(() => normalizeFgoDetail(rawDetail, "equip")).toThrow();
    expect(() => normalizeFgoCatalog("KR", {}, [], [])).toThrow();
  });
});

describe("regional farming data", () => {
  it("joins sampled JP rates only to open regional permanent quests", () => {
    const result = normalizeFgoFarming("KR", rawDrops, rawWars, 1_700_000_000_000);
    expect(result).toMatchObject({ region: "KR", sourceRegion: "JP", quests: [{ id: 93000001, ap: 3, runs: 1000, drops: { "6501": 0.725 } }] });
    expect(result.quests).toHaveLength(1);
    expect(result.notice).toContain("일본");
  });
  it("excludes events even when their quest is in the statistics", () => {
    expect(normalizeFgoFarming("JP", rawDrops, [{ ...rawWars[0], eventId: 123 }]).quests).toEqual([]);
  });
  it("rejects invalid rates, mismatched matrix lengths, and out of bounds indexes", () => {
    for (const sparseMatrix of [{ "0": { "0": -1 } }, { "0": { "0": Infinity } }, { "0": { "8": 1 } }, { "5": { "0": 10 } }]) {
      expect(() => normalizeFgoFarming("KR", { domusAurea: { ...rawDrops.domusAurea, sparseMatrix } }, rawWars)).toThrow();
    }
    expect(() => normalizeFgoFarming("KR", { domusAurea: { ...rawDrops.domusAurea, runs: [] } }, rawWars)).toThrow();
  });
});

describe("Atlas requests", () => {
  it("fetches regional grail costs only for real servant growth data and preserves real CE caps", async () => {
    const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.includes("NiceSvtGrailCost") ? trainingFixture.grailCosts : url.includes("/equip/") ? trainingFixture.equip : trainingFixture.servant)));
    vi.stubGlobal("fetch", fetch);
    const detail = await getFgoDetail("KR", "servant", 100100);
    expect(detail.training?.grailCosts?.["1"]).toEqual({ qp: 9000000, addLvMax: 2 });
    expect(fetch).toHaveBeenCalledWith("https://api.atlasacademy.io/export/KR/NiceSvtGrailCost.json", expect.anything());
    fetch.mockClear();
    expect((await getFgoDetail("KR", "equip", 9400310)).training?.ascensionMaxLevels["4"]).toBe(100);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("validates IDs and region before any network access", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    for (const query of ["region=EN&kind=servant&id=1", "region=KR&kind=war&id=1", "region=KR&kind=servant&id=1e3", "region=KR&kind=servant&id=../100", "region=KR&kind=servant&id=2147483648"]) expect(() => parseFgoDetailQuery(new URLSearchParams(query))).toThrow();
    expect(() => parseFgoRegion("kr")).toThrow();
    await expect(getFgoDetail("KR", "servant", -1)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses fixed Atlas URLs with timeout, no redirects, and public revalidation", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(rawDetail)); vi.stubGlobal("fetch", fetch);
    await getFgoDetail("KR", "servant", 100100);
    expect(fetch).toHaveBeenCalledWith("https://api.atlasacademy.io/nice/KR/servant/100100", expect.objectContaining({ redirect: "error", next: { revalidate: 3600 }, signal: expect.any(AbortSignal) }));
  });
  it("rejects HTTP failures, invalid JSON, wrong entity and oversized responses", async () => {
    for (const response of [new Response("fail", { status: 404 }), new Response("not json"), Response.json({ ...rawDetail, id: 5 }), new Response("{}", { headers: { "content-length": "99999999" } })]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      await expect(getFgoDetail("KR", "servant", 100100)).rejects.toMatchObject({ status: 502 });
    }
  });
  it("aborts and returns a bounded error even when fetch does not settle", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(() => new Promise(() => undefined)); vi.stubGlobal("fetch", fetch);
    const pending = expect(getFgoDetail("KR", "servant", 100100)).rejects.toMatchObject({ status: 502 });
    await vi.advanceTimersByTimeAsync(15_000); await pending;
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("loads real catalog exports and uses uncached raw wars before normalizing farming", async () => {
    const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.includes("basic_servant") ? [base] : url.includes("basic_equip") ? [{ ...base, type: "servantEquip" }] : url.includes("nice_item") ? [item] : url.includes("dropData") ? rawDrops : rawWars)));
    vi.stubGlobal("fetch", fetch);
    expect((await getFgoCatalog("KR")).servants).toHaveLength(1);
    expect((await getFgoFarming("KR")).quests).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith("https://api.atlasacademy.io/export/KR/nice_war.json", expect.objectContaining({ cache: "no-store" }));
  });
});
