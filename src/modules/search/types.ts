export const SEARCH_KINDS = ["task", "project", "document", "calendar", "ledger", "game", "learning", "goal", "habit", "career"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
export const SEARCH_KIND_LABELS: Record<SearchKind, string> = { task: "할 일", project: "프로젝트", document: "문서", calendar: "일정", ledger: "가계", game: "게임 기록", learning: "학습", goal: "목표", habit: "습관", career: "커리어" };
export type SearchResult = { id: string; kind: SearchKind; title: string; href: string; subtitle?: string };
export type SearchPage = { results: SearchResult[]; nextOffset: number | null };
export function searchPattern(value: string) { return `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`; }
