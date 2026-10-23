import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { getFgoAdvanced, normalizeFgoAdvanced, parseFgoAdvancedQuery } from "./advanced-data";

const servant = { id: 100100, type: "normal", traits: [{ id: 2002, name: "dragon" }], noblePhantasms: [{ card: "2", functions: [{ funcType: "damageNp", buffs: [] }] }], skills: [{ functions: [{ funcType: "addState", buffs: [{ type: "upAtk" }] }] }] };
const equip = { id: 9400010, type: "servantEquip", skills: [{ condLimitCount: 0, detail: "방어력 3%", functions: [{ funcType: "addState", buffs: [{ type: "upDefence" }] }] }, { condLimitCount: 4, detail: "방어력 5%" }] };
afterEach(() => vi.unstubAllGlobals());

describe("FGO advanced index", () => {
  it("extracts typed effects and NP cards, distinguishes normal and MLB, and excludes enemy rows", () => {
    const data = normalizeFgoAdvanced("KR", [servant, { ...servant, id: 9, type: "enemy" }], [equip]);
    expect(data.entries).toHaveLength(2);
    expect(data.entries[0]).toMatchObject({ npCards: ["Buster"], traits: [{ id: 2002, name: "dragon" }], effects: ["addState", "damageNp", "upAtk"] });
    expect(data.entries[1]).toMatchObject({ normalEffect: "방어력 3%", mlbEffect: "방어력 5%" });
  });
  it("does not infer an effect or an MLB variant from prose", () => {
    expect(normalizeFgoAdvanced("JP", [], [{ ...equip, skills: [{ detail: "NP 충전처럼 보이는 설명" }] }]).entries[0]).toMatchObject({ effects: [], normalEffect: "", mlbEffect: "" });
  });
  it("rejects malformed input and duplicate/unknown query values", () => {
    expect(() => normalizeFgoAdvanced("KR", [{ ...servant, skills: "bad" }], [])).toThrow(expect.objectContaining({ status: 502 }));
    for (const query of ["", "region=NA", "region=KR&region=JP", "region=JP&url=https://bad.test"]) expect(() => parseFgoAdvancedQuery(new URLSearchParams(query))).toThrow();
  });
  it("fetches bounded fixed regional exports outside the fetch cache", async () => {
    const fetcher = vi.fn(async (url: string) => Response.json(url.includes("nice_servant") ? [servant] : [equip]));
    vi.stubGlobal("fetch", fetcher);
    expect((await getFgoAdvanced("JP")).entries).toHaveLength(2);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["https://api.atlasacademy.io/export/JP/nice_servant.json", "https://api.atlasacademy.io/export/JP/nice_equip.json"]);
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ redirect: "error", cache: "no-store" }));
  });
});
