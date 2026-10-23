import "server-only";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson, getFgoCatalog } from "./atlas";
import type { FgoCatalog } from "./types";
import type { FgoSummonBannerData } from "./summon-advanced-types";

export const FGO_SUMMON_BANNERS_SOURCE = "https://raw.githubusercontent.com/chaldea-center/chaldea-data/main/wiki/summons.json";
const id = z.number().int().positive().max(2_147_483_647);
const ids = z.array(id).max(3000);
const time = z.object({ JP: z.number().int().nonnegative().max(4_102_444_800).optional() }).optional();
const officialUrl = z.string().max(2000).url().refine((value) => { const url = new URL(value); return url.protocol === "https:" && url.hostname === "news.fate-go.jp" && !url.username && !url.password && !url.port; });
const banner = z.object({
  id: z.string().min(1).max(300), name: z.string().max(1000).optional(),
  startTime: time, endTime: time, noticeLink: z.object({ JP: z.string().max(2000).optional() }).optional(),
  puSvt: ids.default([]), puCE: ids.default([]),
  subSummons: z.array(z.object({ title: z.string().max(1000), probs: z.array(z.object({ isSvt: z.boolean(), rarity: z.number().int().min(0).max(5), weight: z.number().finite().min(0).max(100), ids })).max(100) })).max(100).default([]),
});
export function parseFgoSummonBannersQuery(params: URLSearchParams) {
  if (params.size !== 1 || params.getAll("region").length !== 1 || params.get("region") !== "JP") throw new PublicHttpError(400, "INVALID_INPUT", "일본 배너 참고 데이터만 제공됩니다.");
}
export function normalizeFgoSummonBanners(raw: unknown, catalog: FgoCatalog): FgoSummonBannerData {
  const parsed = z.array(banner).max(3000).safeParse(raw);
  if (!parsed.success || catalog.region !== "JP") throw new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "소환 배너 데이터를 확인할 수 없습니다.");
  const servants = new Map(catalog.servants.map((entity) => [entity.collectionNo, entity]));
  const equips = new Map(catalog.equips.map((entity) => [entity.collectionNo, entity]));
  return { sourceRegion: "JP", fetchedAt: new Date().toISOString(), sourceUrl: FGO_SUMMON_BANNERS_SOURCE,
    banners: parsed.data.map((row) => ({ id: row.id, name: row.name ?? row.id, start: row.startTime?.JP ?? null, end: row.endTime?.JP ?? null,
      sourceUrl: officialUrl.safeParse(row.noticeLink?.JP).success ? row.noticeLink!.JP! : null,
      servants: row.puSvt.flatMap((no) => servants.has(no) ? [servants.get(no)!] : []), equips: row.puCE.flatMap((no) => equips.has(no) ? [equips.get(no)!] : []),
      missingServants: row.puSvt.filter((no) => !servants.has(no)), missingEquips: row.puCE.filter((no) => !equips.has(no)),
      variants: row.subSummons.map((variant) => ({ title: variant.title, groups: variant.probs })),
    })).sort((a, b) => (b.start ?? 0) - (a.start ?? 0)),
  };
}
export async function getFgoSummonBanners(): Promise<FgoSummonBannerData> {
  const [raw, catalog] = await Promise.all([fetchJson(FGO_SUMMON_BANNERS_SOURCE, 20_000_000, false), getFgoCatalog("JP")]);
  return normalizeFgoSummonBanners(raw, catalog);
}
