import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requirePageUser } from "@/modules/auth/page";
import { searchWorkspacePage } from "@/modules/search/repository";
import { searchQuerySchema } from "@/modules/search/schemas";
import { SEARCH_KINDS, SEARCH_KIND_LABELS } from "@/modules/search/types";

export const metadata: Metadata = { title: "전체 검색" };
export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const params = await searchParams;
  const parsed = searchQuerySchema.safeParse(params);
  const filters = parsed.success ? parsed.data : searchQuerySchema.parse({});
  const page = await searchWorkspacePage(user.id, filters.q, { ...filters, limit: filters.type === "all" ? 6 : 30, timeZone: user.timeZone });
  const href = (type: string, offset = 0) => `/search?${new URLSearchParams({ q: filters.q, type, ...(offset ? { offset: String(offset) } : {}) })}`;
  return <>
    <PageHeader title="전체 검색" description="할 일, 프로젝트, 문서, 일정, 가계, 게임, 학습, 목표·습관과 커리어를 검색합니다." />
    <form key={`${filters.q}:${filters.type}`} action="/search" className="mb-4 flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="workspace-query">검색어</Label><Input id="workspace-query" name="q" defaultValue={filters.q} maxLength={200} /></div>
      <input type="hidden" name="type" value={filters.type} /><Button type="submit">검색</Button>
    </form>
    <nav aria-label="검색 종류" className="mb-6 flex flex-wrap gap-2">
      {["all", ...SEARCH_KINDS].map((kind) => <Button key={kind} size="sm" variant={filters.type === kind ? "default" : "outline"} asChild><Link href={href(kind)} aria-current={filters.type === kind ? "page" : undefined}>{kind === "all" ? "전체" : SEARCH_KIND_LABELS[kind as keyof typeof SEARCH_KIND_LABELS]}</Link></Button>)}
    </nav>
    {!filters.q ? <p className="text-sm text-muted-foreground">검색어를 입력하세요.</p> : page.results.length === 0 ? <p role="status" className="text-sm text-muted-foreground">검색 결과가 없습니다.</p> : <ul className="divide-y rounded-xl border bg-card px-4">{page.results.map((result) => <li key={`${result.kind}:${result.id}`} className="py-3"><Link href={result.href} className="block rounded-sm focus-visible:outline-2"><p className="text-xs text-muted-foreground">{SEARCH_KIND_LABELS[result.kind]}</p><p className="break-words font-medium">{result.title}</p>{result.subtitle && <p className="line-clamp-2 text-xs text-muted-foreground">{result.subtitle}</p>}</Link></li>)}</ul>}
    {page.nextOffset !== null && <div className="mt-4 flex justify-end"><Button variant="outline" asChild><Link href={href(filters.type, page.nextOffset)}>다음 검색 결과</Link></Button></div>}
  </>;
}
