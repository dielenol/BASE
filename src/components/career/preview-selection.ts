import type { CareerCaseContent } from "@/modules/career/types";

/** Preserve the requested order and reject any missing or repeated owned case. */
export function selectSavedCareerCases<T extends { id: string; content: CareerCaseContent }>(cases: T[], caseIds: string[]): T[] | null {
  if (!caseIds.length || caseIds.length > 30 || new Set(caseIds).size !== caseIds.length) return null;
  const byId = new Map(cases.map((entry) => [entry.id, entry]));
  const selected: T[] = [];
  for (const id of caseIds) {
    const entry = byId.get(id);
    if (!entry) return null;
    selected.push(entry);
  }
  return selected;
}
export function portfolioPreviewHref(caseIds: string[]) {
  return `/career/portfolio/preview?${new URLSearchParams({ caseIds: caseIds.join(",") })}`;
}
