import snapshot from "./data/reference.json";
import type { ArknightsOperator } from "./catalog-types";

export const ARKNIGHTS_REFERENCE = snapshot;
export type OperatorSort = "release-desc" | "release-asc" | "rarity" | "name";
export type TierBand = "OP" | "S" | "1" | "2" | "3" | "4" | "5" | "RIP" | "UNVOTED" | "UNRATED";
export const tierBands: { key: TierBand; label: string }[] = [
  { key: "OP", label: "OP" }, { key: "S", label: "S" }, { key: "1", label: "1티어" }, { key: "2", label: "2티어" },
  { key: "3", label: "3티어" }, { key: "4", label: "4티어" }, { key: "5", label: "5티어" }, { key: "RIP", label: "R.I.P" },
  { key: "UNVOTED", label: "표본 부족" }, { key: "UNRATED", label: "평가 없음" },
];
const releases = snapshot.release.operators as Record<string, { date: string | null; source: string | null }>;
const tiers = new Map(snapshot.tier.operators.map((operator) => [operator.id, operator]));
export function getOperatorRelease(id: string) { return releases[id] ?? { date: null, source: null }; }
export function getTierBand(average: number, playedCount: number): TierBand {
  if (playedCount < snapshot.tier.minimumVotes) return "UNVOTED";
  return (snapshot.tier.bands.find(({ floor }) => average / snapshot.tier.season.scaleMax >= floor)?.key as TierBand | undefined) ?? "RIP";
}
export function getOperatorTier(id: string) {
  const rating = tiers.get(id);
  if (!rating) return { band: "UNRATED" as TierBand, average: null, playedCount: 0 };
  const band = getTierBand(rating.average, rating.playedCount);
  return { ...rating, band };
}
/** Unknown dates stay at the end for both directions; name breaks same-day ties. */
export function compareOperators(a: ArknightsOperator, b: ArknightsOperator, sort: OperatorSort) {
  const name = () => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id);
  if (sort === "name") return name();
  if (sort === "rarity") return b.rarity - a.rarity || name();
  const aDate = getOperatorRelease(a.id).date;
  const bDate = getOperatorRelease(b.id).date;
  if (!aDate || !bDate) return aDate === bDate ? name() : aDate ? -1 : 1;
  return (sort === "release-desc" ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate)) || name();
}
