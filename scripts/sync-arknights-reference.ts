/** Public reference snapshot only; never sends voter IDs or imports account/comment fields.
 * Run: pnpm exec tsx scripts/sync-arknights-reference.ts
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { load } from "cheerio";
import type { ArknightsCatalog } from "../src/modules/arknights/catalog-types";

const origin = "https://rhodostis.co.kr";
const releaseUrl = "https://arknights.wiki.gg/wiki/Operator/List/Release";
async function get(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Reference fetch failed (${response.status}): ${url}`);
  return response.text();
}
type Season = { season: number; label: string; startDate: string; endDate: string | null; scaleMax: number; current: boolean };
type TierOperator = { id: string; name: string; rarity: number; average: number; playedCount: number };
const [seasonsText, releaseHtml, homeHtml, catalogText, shopText] = await Promise.all([
  get(`${origin}/api/tier/seasons`), get(releaseUrl), get(origin), readFile("src/modules/arknights/data/catalog.json", "utf8"), get(`${origin}/api/shop/history`),
]);
const season = (JSON.parse(seasonsText) as Season[]).find((item) => item.current);
if (!season || season.scaleMax !== 10) throw new Error("Review upstream tier scale and bands before updating");
const assetPath = homeHtml.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
if (!assetPath) throw new Error("Missing Rhodostis app asset");
const [tierText, appSource] = await Promise.all([get(`${origin}/api/tier/seasons/${season.season}/operators`), get(`${origin}${assetPath}`)]);
// Fail closed if the published community band rules change.
for (const rule of ['floor:.94', 'floor:.86', 'floor:.8', 'floor:.7', 'floor:.6', 'floor:.5', 'floor:.4', 'playedCount<10']) {
  if (!appSource.includes(rule)) throw new Error(`Review upstream tier rule: ${rule}`);
}
const tier = JSON.parse(tierText) as { operators: TierOperator[] };
const catalog = JSON.parse(catalogText) as ArknightsCatalog;
const $ = load(releaseHtml);
const normalize = (name: string) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
const releaseRows = $("table tr").slice(1).toArray().map((row) => {
  const cells = $(row).children("td").toArray().map((cell) => $(cell).text().trim());
  return { name: cells[1] ?? "", date: cells[4]?.match(/\d{4}-\d{2}-\d{2}/)?.[0] };
});
if (releaseRows.length < 350 || tier.operators.length < 100) throw new Error("Reference coverage unexpectedly low");
const releaseByName = new Map(releaseRows.map((row) => [normalize(row.name), row]));
// Source names differ from game appellations for transliteration and Japanese name order.
const aliases: Record<string, string> = {
  char_197_poca: "Rosa", char_4226_veen: "Viy", char_4182_oblvns: "Sakiko Togawa", char_4055_bgsnow: "Pozëmka",
  char_194_leto: "Leto", char_4184_dolris: "Uika Misumi", char_4207_branch: "Vetochki", char_4223_botany: "Botani",
  char_4186_tmoris: "Umiri Yahata", char_4183_mortis: "Mutsumi Wakaba", char_4224_turdus: "Ukusik",
  char_4185_amoris: "Nyamu Yūtenji", char_195_glassb: "Istina", char_115_headbr: "Zima", char_196_sunbr: "Gummy", char_4208_wintim: "Snegurochka",
};
const shops = JSON.parse(shopText) as { operators: { id: string; cn: { banner: string[] } }[] };
const firstBanner = new Map(shops.operators.map((operator) => [operator.id, [...operator.cn.banner].sort()[0]]));
const releases = Object.fromEntries(catalog.operators.map((operator) => {
  // Amiya's independent class forms are distinct releases; the base Amiya row cannot date them.
  const row = operator.id === "char_1001_amiya2" || operator.id === "char_1037_amiya3" ? undefined : releaseByName.get(normalize(aliases[operator.id] ?? operator.englishName));
  const bannerDate = firstBanner.get(operator.id);
  return [operator.id, row?.date ? { date: row.date, source: "terra-wiki" } : bannerDate ? { date: bannerDate, source: "rhodostis-first-cn-banner" } : { date: null, source: null }];
}));
const snapshot = {
  schemaVersion: 1, fetchedAt: new Date().toISOString(),
  release: { basis: "CN", sources: [{ id: "terra-wiki", url: releaseUrl, sha256: createHash("sha256").update(releaseHtml).digest("hex") }, { id: "rhodostis-first-cn-banner", url: `${origin}/api/shop/history`, sha256: createHash("sha256").update(shopText).digest("hex") }], operators: releases },
  tier: { source: origin, dataUrl: `${origin}/api/tier/seasons/${season.season}/operators`, rulesUrl: `${origin}${assetPath}`, rulesSha256: createHash("sha256").update(appSource).digest("hex"), season: { season: season.season, label: season.label, startDate: season.startDate, endDate: season.endDate, scaleMax: season.scaleMax }, minimumVotes: 10,
    bands: [{ key: "OP", floor: .94 }, { key: "S", floor: .86 }, { key: "1", floor: .8 }, { key: "2", floor: .7 }, { key: "3", floor: .6 }, { key: "4", floor: .5 }, { key: "5", floor: .4 }, { key: "RIP", floor: 0 }],
    operators: tier.operators.map(({ id, average, playedCount }) => ({ id, average, playedCount })),
  },
};
await writeFile("src/modules/arknights/data/reference.json", `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Release dates: ${Object.values(releases).filter((value) => value.date).length}/${catalog.operators.length}; tier: ${tier.operators.length}`);
