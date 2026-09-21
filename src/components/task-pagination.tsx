import { Pagination } from "@/components/ui/pagination";

export function TaskPagination({ page, pageCount, total, pathname, params = {} }: {
  page: number; pageCount: number; total: number; pathname: string;
  params?: Record<string, string | string[] | undefined>;
}) {
  return <Pagination page={page} pageCount={pageCount} total={total} label="작업" hrefForPage={(nextPage) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (typeof value === "string" && key !== "taskId") query.set(key, value);
    query.set("page", String(nextPage));
    return `${pathname}?${query}`;
  }} />;
}
