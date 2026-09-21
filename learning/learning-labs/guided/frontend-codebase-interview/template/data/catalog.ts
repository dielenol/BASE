import type { CatalogItem } from "../lib/catalog-types";

// Fictional, read-only data: no account, database, or personal records.
export const catalog: CatalogItem[] = [
  { id: "ts", title: "TypeScript 타입 좁히기", minutes: 30 },
  { id: "react-state", title: "React 상태 읽기", minutes: 25 },
  { id: "css", title: "CSS 레이아웃", minutes: 35 },
  { id: "react-error", title: "React 오류 경계", minutes: 45 },
  { id: "browser", title: "Browser 요청 처리", minutes: 40 },
];

export function searchCatalog(
  query: string,
  options: { shortOnly?: boolean; titleOrder?: boolean } = {},
) {
  const normalized = query.trim().toLowerCase();
  const matches = catalog.filter(
    (item) =>
      item.title.toLowerCase().includes(normalized) &&
      (!options.shortOnly || item.minutes <= 30),
  );
  return options.titleOrder
    ? matches.sort((a, b) => a.title.localeCompare(b.title, "ko"))
    : matches;
}
