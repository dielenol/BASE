import type { GameRecord } from "@/modules/game-hub/types";
import { normalizedName, type GameUtilityDefinition } from "@/modules/game-hub/utilities/types";

export const LIMBUS_UTILITY = {
  fields: [
    { key: "shareCode", label: "덱 공유 코드", multiline: true, placeholder: "게임에서 복사한 코드를 그대로 붙여넣으세요." },
    { key: "favorite", label: "즐겨찾기", options: ["즐겨찾기", "일반"] },
  ],
  tables: [
    {
      key: "gifts", label: "E.G.O 기프트 계획", description: "직접 확인한 기프트와 획득 경로를 남기세요.", rowLabel: "기프트", maxRows: 100,
      columns: [
        { key: "name", label: "기프트" },
        { key: "priority", label: "우선순위", options: ["필수", "우선", "선택"] },
        { key: "reason", label: "채용 이유" },
        { key: "route", label: "획득 경로 · 조건" },
      ],
    },
    {
      key: "alternates", label: "대체 인격 계획", description: "기존 편성의 대체 인격과 성립 조건을 기록하세요.", rowLabel: "대체안", maxRows: 100,
      columns: [
        { key: "sinner", label: "수감자" },
        { key: "original", label: "기존 인격" },
        { key: "replacement", label: "대체 인격" },
        { key: "conditions", label: "대체 조건 · 차이" },
      ],
    },
  ],
} satisfies GameUtilityDefinition;

/** The game owns this format; preserve whitespace, case and unknown versions. */
export function limbusShareCode(fields: Readonly<Record<string, string>>): string {
  return fields.shareCode ?? "";
}

export function isLimbusFavorite(fields: Readonly<Record<string, string>>): boolean {
  return fields.favorite === "즐겨찾기";
}

export type LimbusPresetFilters = { query?: string; keyword?: string; version?: string; favoritesOnly?: boolean };

export function filterLimbusPresets(records: readonly GameRecord[], filters: LimbusPresetFilters = {}): GameRecord[] {
  const query = normalizedName(filters.query);
  const keyword = normalizedName(filters.keyword);
  const version = normalizedName(filters.version);
  return records.filter((record) => record.gameKey === "limbus-company"
    && (!query || normalizedName([record.title, record.fields.keyword, record.fields.content, record.fields.version].join(" ")).includes(query))
    && (!keyword || normalizedName(record.fields.keyword) === keyword)
    && (!version || normalizedName(record.fields.version) === version)
    && (!filters.favoritesOnly || isLimbusFavorite(record.fields)))
    .sort((left, right) => Number(isLimbusFavorite(right.fields)) - Number(isLimbusFavorite(left.fields))
      || right.updatedAt.localeCompare(left.updatedAt));
}
