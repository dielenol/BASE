import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { normalizeFgoSummonBanners, parseFgoSummonBannersQuery } from "./summon-advanced-data";
import type { FgoCatalog, FgoEntity } from "./types";
const entity = (kind: "servant" | "equip", id: number, no: number): FgoEntity => ({ id, collectionNo: no, name: `${kind} ${no}`, kind, rarity: 5, className: "", face: `https://static.atlasacademy.io/JP/${id}.png`, atkMax: 0, hpMax: 0 });
const catalog: FgoCatalog = { region: "JP", fetchedAt: "", servants: [entity("servant", 100100, 142)], equips: [entity("equip", 900100, 2599)], items: [] };
const row = { id: "banner", name: "일본 픽업", startTime: { JP: 1778058000 }, puSvt: [142, 999], puCE: [2599], noticeLink: { JP: "https://news.fate-go.jp/2026/pickup/" }, subSummons: [{ title: "픽업", probs: [{ isSvt: true, rarity: 5, weight: 0.8, ids: [142] }] }] };
describe("Japanese banner normalization", () => {
  it("resolves collection numbers against the JP catalog and reports missing IDs", () => {
    const result = normalizeFgoSummonBanners([row], catalog);
    expect(result.sourceRegion).toBe("JP");
    expect(result.banners[0]).toMatchObject({ servants: [{ id: 100100 }], equips: [{ id: 900100 }], missingServants: [999], variants: [{ groups: [{ weight: 0.8 }] }] });
  });
  it("does not invent rates when unavailable or accept arbitrary official links", () => {
    const result = normalizeFgoSummonBanners([{ id: "empty", noticeLink: { JP: "https://evil.test/" } }], catalog);
    expect(result.banners[0]).toMatchObject({ name: "empty", variants: [], sourceUrl: null, servants: [], equips: [] });
  });
  it("rejects KR catalog mapping, unbounded inputs and non-JP queries", () => {
    expect(() => normalizeFgoSummonBanners([row], { ...catalog, region: "KR" })).toThrow();
    expect(() => normalizeFgoSummonBanners([{ ...row, puCE: Array(3001).fill(1) }], catalog)).toThrow();
    for (const query of ["", "region=KR", "region=JP&region=JP", "region=JP&url=https://evil.test"]) expect(() => parseFgoSummonBannersQuery(new URLSearchParams(query))).toThrow();
    expect(() => parseFgoSummonBannersQuery(new URLSearchParams("region=JP"))).not.toThrow();
  });
});
