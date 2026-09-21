import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export function Pagination({ page, pageCount, total, hrefForPage, label = "항목" }: {
  page: number;
  pageCount: number;
  total: number;
  hrefForPage: (page: number) => string;
  label?: string;
}) {
  return (
    <nav aria-label={`${label} 페이지 탐색`} className="my-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{label} 전체 {total.toLocaleString("ko-KR")}개 · {page}/{pageCount} 페이지</p>
      <div className="flex items-center gap-2">
        {page > 1 ? <Button variant="outline" size="sm" asChild><Link href={hrefForPage(page - 1)} aria-label="이전 페이지"><ChevronLeft />이전</Link></Button> : <Button variant="outline" size="sm" disabled><ChevronLeft />이전</Button>}
        {page < pageCount ? <Button variant="outline" size="sm" asChild><Link href={hrefForPage(page + 1)} aria-label="다음 페이지">다음<ChevronRight /></Link></Button> : <Button variant="outline" size="sm" disabled>다음<ChevronRight /></Button>}
      </div>
    </nav>
  );
}
