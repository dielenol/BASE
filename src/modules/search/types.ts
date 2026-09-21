export type SearchResult = {
  id: string;
  kind: "task" | "project" | "document";
  title: string;
  href: string;
};

export function searchPattern(value: string) {
  return `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
