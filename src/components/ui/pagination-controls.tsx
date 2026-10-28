import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Controlled pagination for local lists; changing pages never navigates or fetches. */
export function PaginationControls({ page, pageCount, total, onPageChange, label = "항목", disabled = false }: {
  page: number; pageCount: number; total: number; onPageChange: (page: number) => void; label?: string; disabled?: boolean;
}) {
  const pages = Math.max(1, pageCount);
  const current = Math.max(1, Math.min(page, pages));
  return <nav aria-label={`${label} 페이지 탐색`} className="flex flex-wrap items-center justify-between gap-3">
    <p role="status" className="text-xs text-muted-foreground">{label} {total.toLocaleString("ko-KR")}개 · {current}/{pages} 페이지</p>
    <div className="flex gap-2">
      <Button type="button" variant="outline" size="content" aria-label={`${label} 이전 페이지`} disabled={disabled || current === 1} onClick={() => onPageChange(current - 1)}><ChevronLeft />이전</Button>
      <Button type="button" variant="outline" size="content" aria-label={`${label} 다음 페이지`} disabled={disabled || current === pages} onClick={() => onPageChange(current + 1)}>다음<ChevronRight /></Button>
    </div>
  </nav>;
}
