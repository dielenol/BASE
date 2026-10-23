import type { GameRecord } from "@/modules/game-hub/types";
import type { LimbusCatalog, LimbusThemePack } from "@/modules/limbus/types";
import { sinnerName } from "@/modules/limbus/types";
import type { LimbusDeck, LimbusWorkspace } from "@/modules/limbus/workspace";

/** KST Thursday 06:00, expressed as the date of that reset in Korea. */
export function limbusWeekKey(now = new Date()): string {
  const shifted = new Date(now.getTime() + 9 * 3_600_000 - 6 * 3_600_000);
  const daysSinceThursday = (shifted.getUTCDay() + 3) % 7;
  shifted.setUTCDate(shifted.getUTCDate() - daysSinceThursday);
  return shifted.toISOString().slice(0, 10);
}

export function giftDependencies(ids: readonly string[], catalog: LimbusCatalog, owned: ReadonlySet<string> = new Set()): Set<string> {
  const gifts = new Map(catalog.gifts.map((gift) => [gift.id, gift]));
  const seen = new Set<string>();
  function visit(id: string) {
    if (seen.has(id) || owned.has(id)) return;
    seen.add(id);
    for (const recipe of gifts.get(id)?.recipes ?? []) for (const item of recipe) {
      if (typeof item === "string") visit(item);
      else item.options.forEach(visit);
    }
  }
  ids.forEach(visit);
  return seen;
}

/** Only explicit source availability is eligible; unlisted/unknown packs are not assumed available. */
export function packMatchesDifficulty(pack: Pick<LimbusThemePack, "difficulty">, difficulty: "normal" | "hard"): boolean {
  const labels = (pack.difficulty ?? "").toLocaleLowerCase().split(/[\s/,|]+/);
  return difficulty === "normal" ? labels.includes("노말") || labels.includes("normal") : labels.includes("하드") || labels.includes("hard");
}

export function recommendPacks(state: LimbusWorkspace, catalog: LimbusCatalog) {
  const owned = new Set(state.run?.ownedGiftIds ?? []);
  // An acquired target/intermediate gift no longer needs its own crafting ingredients.
  const wanted = giftDependencies(state.run?.targetGiftIds ?? [], catalog, owned);
  const gifts = new Map(catalog.gifts.map((gift) => [gift.id, gift]));
  return catalog.themePacks.filter((pack) => packMatchesDifficulty(pack, state.run?.difficulty ?? "normal")).map((pack) => ({
    pack,
    giftIds: [...wanted].filter((id) => pack.giftIds.includes(id) || gifts.get(id)?.themePackIds.includes(pack.id)),
  })).filter((entry) => entry.giftIds.length > 0).sort((a, b) => b.giftIds.length - a.giftIds.length);
}

export function importLegacyDeck(record: GameRecord, catalog: LimbusCatalog, id: string): LimbusDeck {
  const members = Array.from({ length: 12 }, (_, index) => {
    const sinnerId = index + 1;
    const rows = (record.tables.team ?? []).filter((item) => item.sinner?.trim() === sinnerName(sinnerId));
    const row = rows.length === 1 ? rows[0] : undefined;
    const identity = catalog.identities.filter((entry) => entry.sinnerId === sinnerId && [entry.name, entry.nameEn].includes(row?.identity?.trim() ?? ""));
    const ego = catalog.egos.filter((entry) => entry.sinnerId === sinnerId && [entry.name, entry.nameEn].includes(row?.ego?.trim() ?? ""));
    return { sinnerId, identityId: identity.length === 1 ? identity[0].id : null, egoIds: ego.length === 1 ? [ego[0].id] : [], active: identity.length === 1 };
  });
  // The original remains in its v1 collection. Ambiguous free text is never guessed.
  const original = [record.notes, ...Object.entries(record.fields).map(([key, value]) => `${key}: ${value}`), ...Object.entries(record.tables).flatMap(([key, rows]) => [key, ...rows.map((row) => Object.entries(row).map(([column, value]) => `${column}: ${value}`).join(" · "))])].join("\n");
  return { id, name: record.title, keyword: (record.fields.keyword ?? "").slice(0, 80), notes: original.slice(0, 10_000), members, legacyRecordId: record.id, ...(record.fields.shareCode ? { sourceCode: record.fields.shareCode } : {}) };
}
