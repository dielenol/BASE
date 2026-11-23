"use client";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardCopy,
  Landmark,
  Loader2,
  ReceiptText,
  Search,
  TrendingUp,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import { LedgerLoanDateNote } from "@/components/ledger-loan-date-note";
import { LedgerCardAssignButton } from "@/components/ledger-card-assign-button";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { LedgerImportDialog } from "@/components/ledger-import-dialog";
import { LedgerImportReviewCard } from "@/components/ledger-import-review-card";
import { LedgerRecurringReviewCard } from "@/components/ledger-recurring-review-card";
import { LedgerSettingsDialog } from "@/components/ledger-settings-dialog";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { pageGuides } from "@/content/page-guides";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  AGGREGATION_STATUS_LABELS,
  CATEGORIES,
  PAYMENT_METHOD_LABELS,
  addMonths,
  buildLedgerAnalytics,
  buildLoanSummary,
  formatCurrency,
  getEntryAggregationStatus,
  getEntryCreditCard,
  getEntryPaymentMethod,
  getInstallmentProgress,
  getMonthStart,
  getMonthEnd,
  monthLabel,
  monthPeriodLabel,
  type Category,
  type CreditCard,
  type EntryAggregationStatus,
  type EntryPaymentMethod,
  type LedgerOccurrence,
  type LedgerEntry,
  type LedgerState,
} from "@/modules/ledger/domain";

type LedgerDashboardProps = {
  state: LedgerState;
  selectedMonth: string;
  periodStart: string;
  periodEnd: string;
  today: string;
  linkedEntry?: LedgerEntry;
  linkedEntryId?: string;
};

export function LedgerDashboard({
  state,
  selectedMonth,
  periodStart,
  periodEnd,
  today,
  linkedEntry,
  linkedEntryId,
}: LedgerDashboardProps) {
  const analytics = useMemo(
    () => buildLedgerAnalytics(state, selectedMonth, periodStart, periodEnd),
    [periodEnd, periodStart, selectedMonth, state],
  );
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [category, setCategory] = useState("all");
  const [aggregation, setAggregation] = useState("all");
  const [cardFilter, setCardFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<Category | "keep">("keep");
  const [bulkAggregation, setBulkAggregation] = useState<EntryAggregationStatus | "keep">("keep");
  const [bulkPaymentMethod, setBulkPaymentMethod] = useState<EntryPaymentMethod | "keep">("keep");
  const [bulkPreviewOpen, setBulkPreviewOpen] = useState(false);
  const [listScope, setListScope] = useState<"month" | "period" | "all">("month");
  const searchRequestRef = useRef(0);
  const [allResults, setAllResults] = useState<{ entries: LedgerEntry[]; total: number; page: number; pageSize: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const sourceEntries = new Map([...state.entries, ...(allResults?.entries ?? [])].map((entry) => [entry.id, entry]));
  const scheduledExpense = analytics.monthlyOccurrences
    .filter((entry) => entry.kind === "expense" && entry.repeat !== "none" && getEntryAggregationStatus(entry) === "included")
    .reduce((sum, entry) => sum + entry.amount, 0);

  const listOccurrences = listScope === "all" ? (allResults?.entries ?? []).map((entry): LedgerOccurrence => ({ ...entry, sourceId: entry.id, occurrenceDate: entry.date, monthKey: entry.date.slice(0, 7) })) : listScope === "period" ? analytics.periodOccurrences : analytics.monthlyOccurrences;
  const bulkPatch = {
    ...(bulkCategory === "keep" ? {} : { category: bulkCategory }),
    ...(bulkAggregation === "keep" ? {} : { aggregationStatus: bulkAggregation }),
    ...(bulkPaymentMethod === "keep" ? {} : { paymentMethod: bulkPaymentMethod }),
  };
  const filtered = listScope === "all" ? listOccurrences : listOccurrences.filter((entry) => {
    const card = getEntryCreditCard(entry, state.creditCards);
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery =
      !normalizedQuery ||
      `${entry.title} ${entry.account} ${card?.name ?? ""} ${entry.memo ?? ""}`.toLowerCase().includes(normalizedQuery);
    return (
      matchesQuery &&
      (kind === "all" || entry.kind === kind) &&
      (category === "all" || entry.category === category) &&
      (cardFilter === "all" || (cardFilter === "unlinked"
        ? getEntryPaymentMethod(entry) === "credit-card" && !card
        : card?.id === cardFilter)) &&
      (aggregation === "all" || getEntryAggregationStatus(entry) === aggregation)
    );
  });
  const uniqueFilteredIds = [...new Set(filtered.filter((entry) => !entry.loanPrepaymentId && sourceEntries.has(entry.sourceId)).map((entry) => entry.sourceId))];
  const reviewEntries = analytics.monthlyOccurrences.filter(
    (entry) => getEntryAggregationStatus(entry) === "review",
  );
  const loans = state.entries.flatMap((entry) => {
    const summary = buildLoanSummary(entry, today);
    return summary ? [{ entry, summary }] : [];
  });
  const installments = analytics.monthlyOccurrences.flatMap((entry) => {
    const progress = getInstallmentProgress(entry, selectedMonth);
    return progress ? [{ entry, progress }] : [];
  });

  function toggleSelected(entryId: string, checked: boolean) {
    setSelectedIds((current) =>
      checked ? [...new Set([...current, entryId])] : current.filter((id) => id !== entryId),
    );
  }

  function applyBulkUpdate() {
    const ids = [...new Set(selectedIds)];
    if (ids.length === 0 || Object.keys(bulkPatch).length === 0) return;
    startTransition(async () => {
      try {
        await requestJson("/api/v1/ledger/bulk", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ids,
            patch: bulkPatch,
          }),
        }, "원장 항목을 일괄 수정하지 못했습니다.");
        toast.success(`${ids.length}개 원장 항목을 정리했습니다.`);
        setSelectedIds([]);
        setBulkPreviewOpen(false);
        setBulkCategory("keep");
        setBulkAggregation("keep");
        setBulkPaymentMethod("keep");
        if (listScope === "all") searchAllEntries(allResults?.page ?? 1);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "원장 항목을 일괄 수정하지 못했습니다."));
      }
    });
  }

  function searchAllEntries(page = 1) {
    const requestId = ++searchRequestRef.current;
    startTransition(async () => {
      try {
        const params = new URLSearchParams({ query, kind, category, aggregation, page: String(page) });
        const result = await requestJson<NonNullable<typeof allResults>>(`/api/v1/ledger/search?${params}`, {}, "전체 기간 원장을 검색하지 못했습니다.");
        if (requestId !== searchRequestRef.current) return;
        setAllResults(result);
        setSelectedIds([]);
      } catch (error) { if (requestId === searchRequestRef.current) toast.error(getClientRequestMessage(error, "전체 기간 원장을 검색하지 못했습니다.")); }
    });
  }

  function openPeriod(nextKind: string) {
    setListScope("period");
    setKind(nextKind);
    setCategory("all");
    setAggregation("included");
    setQuery("");
    setCardFilter("all");
    setSelectedIds([]);
    document.getElementById("ledger-transactions")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function copyMonthlySummary() {
    const rows = analytics.categoryMonthly.filter((item) => item.amount > 0);
    const text = [
      `# ${monthLabel(selectedMonth)} 지출 요약`,
      "",
      `총 지출: ${formatCurrency(analytics.monthlyExpense)}`,
      "",
      "| 카테고리 | 금액 | 예산 | 잔여 |",
      "| --- | ---: | ---: | ---: |",
      ...rows.map((item) =>
        `| ${item.category} | ${formatCurrency(item.amount)} | ${formatCurrency(item.budget)} | ${formatCurrency(item.remaining)} |`,
      ),
    ].join("\n");
    await navigator.clipboard.writeText(text);
    toast.success("월별 지출 요약을 복사했습니다.");
  }

  return (
    <>
      {linkedEntryId && (linkedEntry ? <LinkedLedgerEntry key={linkedEntryId} entry={linkedEntry} creditCards={state.creditCards} /> : <p role="status" className="mb-4 text-sm text-muted-foreground">선택한 가계 항목을 찾을 수 없습니다.</p>)}
      <PageHeader
        eyebrow="수입과 지출"
        title="가계"
        description="전월 14일~당월 13일 회계월 기준으로 거래를 검토하고 예산·현금흐름을 관리합니다."
        guide={pageGuides.ledger}
        actions={<><LedgerImportDialog /><LedgerSettingsDialog state={state} selectedMonth={selectedMonth} /><LedgerEntryDialog creditCards={state.creditCards} /></>}
      />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 rounded-xl border p-4">
        <div className="flex min-h-11 w-full items-center justify-between gap-2 sm:w-auto">
          <Button variant="outline" size="icon-sm" asChild><IntentPrefetchLink href={monthHref(addMonths(selectedMonth, -1), periodStart, periodEnd)} aria-label="이전 회계월"><PendingLinkIndicator fallback={<ChevronLeft />} /></IntentPrefetchLink></Button>
          <div className="min-w-40 text-center"><p className="text-sm font-semibold">{monthLabel(selectedMonth)}</p><p className="text-[11px] text-muted-foreground">{monthPeriodLabel(selectedMonth)}</p></div>
          <Button variant="outline" size="icon-sm" asChild><IntentPrefetchLink href={monthHref(addMonths(selectedMonth, 1), periodStart, periodEnd)} aria-label="다음 회계월"><PendingLinkIndicator fallback={<ChevronRight />} /></IntentPrefetchLink></Button>
        </div>
        <form aria-label="가계 분석 기간" className="grid w-full min-w-0 grid-cols-2 items-end gap-2 sm:w-auto sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" method="get">
          <input type="hidden" name="month" value={selectedMonth} />
          <DateField label="기간 시작" name="periodStart" value={periodStart} />
          <DateField label="기간 끝" name="periodEnd" value={periodEnd} />
          <Button type="submit" variant="outline" className="col-span-2 sm:col-span-1"><CalendarDays />기간 분석</Button>
        </form>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric icon={TrendingUp} label="수입" value={formatCurrency(analytics.monthlyIncome)} detail={`고정 ${formatCurrency(analytics.fixedIncome)}`} />
        <Metric icon={ReceiptText} label="지출 · 반복 예정 포함" value={formatCurrency(analytics.monthlyExpense)} detail={`거래 ${formatCurrency(analytics.monthlyExpense - scheduledExpense)} · 미연결 예정 ${formatCurrency(scheduledExpense)}`} />
        <Metric icon={CircleDollarSign} label="현금흐름" value={formatCurrency(analytics.monthlyCashFlow)} detail={`저축률 ${(analytics.savingsRate * 100).toFixed(1)}%`} negative={analytics.monthlyCashFlow < 0} />
        <Metric icon={Landmark} label="예상 보유액" value={formatCurrency(analytics.projectedReserve)} detail={analytics.runwayDays === null ? "보유액 유지 기간 계산 불가" : `약 ${Math.floor(analytics.runwayDays)}일`} />
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.7fr)]">
        <Card>
          <CardHeader><CardTitle>최근 6개 회계월</CardTitle><CardDescription>집계 포함 수입과 지출</CardDescription></CardHeader>
          <CardContent><TrendChart trend={analytics.trend} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>선택 기간</CardTitle><CardDescription>{periodStart} ~ {periodEnd}<span className="mt-1 block text-xs">금액을 누르면 해당 거래를 볼 수 있습니다.</span></CardDescription></CardHeader>
          <CardContent className="grid gap-2 min-[480px]:grid-cols-3 xl:grid-cols-1"><PeriodMetric label="수입" value={analytics.periodIncome} onClick={() => openPeriod("income")} /><PeriodMetric label="지출" value={analytics.periodExpense} onClick={() => openPeriod("expense")} /><PeriodMetric label="흐름" value={analytics.periodCashFlow} onClick={() => openPeriod("all")} /></CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle id="ledger-transactions" className="scroll-mt-6">{listScope === "all" ? "전체 기간 원본 검색" : listScope === "period" ? "선택 기간 원장" : "원장"}</CardTitle>
            <CardDescription>{filtered.length}개 발생 항목 · 검토 필요 {reviewEntries.length}개 · 실제 거래를 연결한 반복 항목은 실제 금액·날짜로 한 번만 반영합니다.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <FilterSelect label="원장 조회 범위" caption="조회 범위" value={listScope} onChange={(value) => { setListScope(value as "month" | "period" | "all"); setSelectedIds([]); if (value === "all") searchAllEntries(); }} options={{ month: `회계월 ${monthLabel(selectedMonth)}`, period: `선택 기간 ${periodStart} ~ ${periodEnd}`, all: "전체 기간 원본 검색" }} />
            <div className="grid grid-cols-2 items-end gap-3">
              <div className="col-span-2 min-w-0 space-y-1.5"><Label htmlFor="ledger-search" className="text-xs">검색</Label><div className="relative"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="ledger-search" className="pl-8" placeholder="항목·계좌·메모 검색" value={query} onChange={(event) => setQuery(event.target.value)} /></div></div>
              <FilterSelect label="원장 구분" caption="구분" value={kind} onChange={setKind} options={{ all: "전체 구분", expense: "지출", income: "수입" }} />
              <FilterSelect label="원장 카테고리" caption="카테고리" value={category} onChange={setCategory} options={{ all: "전체 카테고리", ...Object.fromEntries(CATEGORIES.map((item) => [item, item])) }} />
              <FilterSelect label="원장 집계 상태" caption="집계 상태" value={aggregation} onChange={setAggregation} options={{ all: "전체 집계", ...AGGREGATION_STATUS_LABELS }} />
              {listScope !== "all" && <FilterSelect label="원장 카드 필터" caption="카드·결제수단" value={cardFilter} onChange={(value) => { setCardFilter(value); setSelectedIds([]); }} options={{ all: "전체 카드·결제수단", unlinked: "신용카드 · 연결 필요", ...Object.fromEntries(state.creditCards.map((card) => [card.id, card.name])) }} />}
            </div>
            {listScope === "all" && <div className="flex flex-wrap items-center gap-2"><Button variant="outline" disabled={pending} onClick={() => searchAllEntries()}>전체 기간 검색</Button><p className="text-xs text-muted-foreground">모든 기간의 원본 {allResults?.total ?? 0}개 · 필터 변경 후 검색을 누르세요. 반복은 원본 한 건으로 표시됩니다.</p></div>}
            {listScope !== "all" && <div>
              <Button variant="outline" size="sm" asChild><IntentPrefetchLink href="/ledger/cards">카드별 월 지출·동기화 연결</IntentPrefetchLink></Button>
            </div>}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2">
                <Badge>{selectedIds.length}개 선택</Badge>
                <FilterSelect label="일괄 카테고리" value={bulkCategory} onChange={(value) => setBulkCategory(value as Category | "keep")} options={{ keep: "카테고리 유지", ...Object.fromEntries(CATEGORIES.map((item) => [item, item])) }} />
                <FilterSelect label="일괄 집계" value={bulkAggregation} onChange={(value) => setBulkAggregation(value as EntryAggregationStatus | "keep")} options={{ keep: "집계 상태 유지", ...AGGREGATION_STATUS_LABELS }} />
                <FilterSelect label="일괄 결제수단" value={bulkPaymentMethod} onChange={(value) => setBulkPaymentMethod(value as EntryPaymentMethod | "keep")} options={{ keep: "결제수단 유지", ...PAYMENT_METHOD_LABELS }} />
                <Button size="sm" onClick={() => setBulkPreviewOpen(true)} disabled={pending || Object.keys(bulkPatch).length === 0}>{pending && <Loader2 className="animate-spin" />}일괄 적용</Button>
                <LedgerCardAssignButton entryIds={selectedIds} creditCards={state.creditCards} onSaved={() => setSelectedIds([])} />
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>선택 해제</Button>
              </div>
            )}
            <label className="flex min-h-10 cursor-pointer items-center gap-2 border-b pb-2 text-xs text-muted-foreground">
              <Checkbox aria-label="현재 원장 결과 전체 선택" checked={uniqueFilteredIds.length > 0 && uniqueFilteredIds.every((id) => selectedIds.includes(id))} onCheckedChange={(checked) => setSelectedIds(checked === true ? uniqueFilteredIds : [])} />
              현재 결과 전체 선택
            </label>
            <div className="divide-y">
              {filtered.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">조건에 맞는 항목이 없습니다.</p> : filtered.map((entry) => (
                <LedgerRow key={`${entry.sourceId}-${entry.occurrenceDate}`} entry={entry} sourceEntry={sourceEntries.get(entry.sourceId)} creditCards={state.creditCards} selected={selectedIds.includes(entry.sourceId)} onSelectedChange={(checked) => toggleSelected(entry.sourceId, checked)} />
              ))}
            </div>
            {listScope === "all" && allResults && <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="전체 원장 페이지"><Button variant="outline" size="sm" disabled={pending || allResults.page <= 1} onClick={() => searchAllEntries(allResults.page - 1)}>이전</Button><span className="text-xs">{allResults.page} / {Math.max(1, Math.ceil(allResults.total / allResults.pageSize))} · {allResults.total}개</span><Button variant="outline" size="sm" disabled={pending || allResults.page * allResults.pageSize >= allResults.total} onClick={() => searchAllEntries(allResults.page + 1)}>다음</Button></nav>}
          </CardContent>
        </Card>

        <div className="grid h-fit gap-4">
          <LedgerRecurringReviewCard state={state} startDate={getMonthStart(selectedMonth)} endDate={getMonthEnd(selectedMonth)} />
          <Card>
            <CardHeader><CardTitle>카테고리 예산</CardTitle><CardDescription>집계 포함 지출 기준</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              {analytics.categoryMonthly.filter((item) => item.amount > 0 || item.budget > 0).slice(0, 10).map((item) => <div key={item.category}><div className="mb-1.5 flex justify-between gap-3 text-xs"><span className="truncate">{item.category}{item.isBudgetExcluded && " · 제외"}</span><span className="shrink-0 tabular-nums text-muted-foreground">{formatCurrency(item.amount)} / {formatCurrency(item.budget)}</span></div><Progress value={item.isBudgetExcluded || !item.budget ? 0 : Math.min(100, item.ratio * 100)} /></div>)}
              <Button variant="outline" size="sm" className="w-full" onClick={copyMonthlySummary}><ClipboardCopy />지출 요약 복사</Button>
            </CardContent>
          </Card>
          {(installments.length > 0 || loans.length > 0) && <Card><CardHeader><CardTitle>할부·대출 진행</CardTitle></CardHeader><CardContent className="space-y-4">{installments.slice(0, 4).map(({ entry, progress }) => <div key={`${entry.sourceId}-${entry.occurrenceDate}`}><div className="flex justify-between text-xs"><span className="truncate">{entry.title}</span><span>{progress.paidMonths}/{progress.totalMonths}개월</span></div><Progress className="mt-1.5" value={(progress.paidMonths / progress.totalMonths) * 100} /><p className="mt-1 text-[11px] text-muted-foreground">잔여 {formatCurrency(progress.remainingAmount)}</p></div>)}{loans.slice(0, 4).map(({ entry, summary }) => <div key={entry.id}><div className="flex justify-between text-xs"><span className="truncate">{entry.title}</span><span>{formatCurrency(summary.remainingPrincipal)}</span></div><Progress className="mt-1.5" value={(summary.repaymentRate ?? 0) * 100} /></div>)}</CardContent></Card>}
          <LedgerImportReviewCard state={state} today={today} />
        </div>
      </div>
      <Dialog open={bulkPreviewOpen} onOpenChange={setBulkPreviewOpen}>
        <DialogContent preventOutsideDismiss>
          <DialogHeader><DialogTitle>일괄 변경 확인</DialogTitle><DialogDescription>선택한 원본 {selectedIds.length}개에 적용합니다. 반복 원본은 모든 회차에 적용되며 유지로 표시한 값은 바꾸지 않습니다.</DialogDescription></DialogHeader>
          <dl className="grid grid-cols-2 gap-2 text-sm"><dt>카테고리</dt><dd>{bulkCategory === "keep" ? "기존 값 유지" : bulkCategory}</dd><dt>집계 상태</dt><dd>{bulkAggregation === "keep" ? "기존 값 유지" : AGGREGATION_STATUS_LABELS[bulkAggregation]}</dd><dt>결제수단</dt><dd>{bulkPaymentMethod === "keep" ? "기존 값 유지" : PAYMENT_METHOD_LABELS[bulkPaymentMethod]}</dd></dl>
          <ul className="max-h-60 space-y-2 overflow-y-auto rounded-lg bg-muted/50 p-3 text-sm" aria-label="선택 항목 변경 내용">{selectedIds.map((id) => {
            const entry = sourceEntries.get(id);
            return <li key={id}><p className="font-medium">{entry?.title ?? "변경된 원장 항목"}</p>{entry && <p className="text-xs text-muted-foreground">{[bulkCategory === "keep" ? null : `카테고리: ${entry.category} → ${bulkCategory}`, bulkAggregation === "keep" ? null : `집계: ${AGGREGATION_STATUS_LABELS[getEntryAggregationStatus(entry)]} → ${AGGREGATION_STATUS_LABELS[bulkAggregation]}`, bulkPaymentMethod === "keep" ? null : `수단: ${PAYMENT_METHOD_LABELS[getEntryPaymentMethod(entry)]} → ${PAYMENT_METHOD_LABELS[bulkPaymentMethod]}`].filter(Boolean).join(" · ")}</p>}</li>;
          })}</ul>
          {bulkPaymentMethod !== "keep" && bulkPaymentMethod !== "credit-card" && <p className="text-sm text-muted-foreground">연결된 신용카드와 카드 결제일도 해제됩니다.</p>}
          <DialogFooter><Button variant="outline" onClick={() => setBulkPreviewOpen(false)} disabled={pending}>취소</Button><Button onClick={applyBulkUpdate} disabled={pending}>{pending && <Loader2 className="animate-spin" />}{selectedIds.length}개 변경 확정</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LedgerRow({ entry, sourceEntry, creditCards, selected, onSelectedChange }: { entry: LedgerOccurrence; sourceEntry?: LedgerEntry; creditCards: CreditCard[]; selected: boolean; onSelectedChange: (checked: boolean) => void }) {
  const status = getEntryAggregationStatus(entry);
  const card = getEntryCreditCard(entry, creditCards);
  const [editorOpen, setEditorOpen] = useState(false);
  if (entry.loanPrepaymentId) return <div data-ledger-row className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><IntentPrefetchLink href="/ledger/loans" className="block break-words text-sm font-medium underline-offset-4 hover:underline">{entry.title}</IntentPrefetchLink><p className="mt-0.5 text-xs text-muted-foreground">{entry.occurrenceDate} · 중도상환 · {entry.account}</p><Badge variant="outline" className="mt-1">대출에서 관리</Badge></div><p className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(entry.amount)}</p></div>;
  return (
    <div data-ledger-row className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 sm:flex sm:gap-3">
      <Checkbox
        checked={selected}
        aria-label={`${entry.title} 일괄 선택`}
        className="row-span-2 cursor-pointer"
        onCheckedChange={(value) => onSelectedChange(value === true)}
      />
      <div aria-hidden className={`hidden size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold sm:grid ${entry.kind === "income" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300"}`}>{entry.kind === "income" ? "+" : "−"}</div>
      <Button variant="ghost" size="content"
        type="button"
        className="block flex-1 px-1 py-0.5 text-left font-normal"
        aria-label={`${entry.title} 수정 화면 열기`}
        title="원장 항목 수정"
        onClick={() => setEditorOpen(true)}
      >
        <span className="line-clamp-2 break-words text-sm font-medium sm:block sm:truncate">{entry.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{entry.occurrenceDate} · {entry.category} · {card?.name ?? entry.account}{card && card.name !== entry.account ? ` · ${entry.account}` : ""}</span>
        <LedgerLoanDateNote contractualDate={entry.contractualDate} paymentDate={entry.occurrenceDate} scheduledDate={entry.scheduledDate} />
      </Button>
      <div className="col-start-2 row-start-2 min-w-0 shrink-0 pl-1 text-left sm:pl-0 sm:text-right"><p className="break-words text-sm font-semibold tabular-nums"><span className="sr-only">{entry.kind === "income" ? "수입 " : "지출 "}</span>{formatCurrency(entry.amount)}</p>{entry.recurringMatch ? <Badge variant="outline" className="mt-1">반복 연결</Badge> : entry.repeat !== "none" ? <Badge variant="outline" className="mt-1">미연결 예정</Badge> : null}{status !== "included" && <Badge variant={status === "review" ? "destructive" : "outline"} className="mt-1">{AGGREGATION_STATUS_LABELS[status]}</Badge>}</div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="col-start-3 row-span-2 row-start-1"
        aria-label={`${entry.title} 수정`}
        title="원장 항목 수정"
        onClick={() => setEditorOpen(true)}
      >
        <ReceiptText />
      </Button>
      {editorOpen && sourceEntry && (
        <LedgerEntryDialog
          entry={sourceEntry}
          occurrenceDate={entry.contractualDate ?? entry.occurrenceDate}
          creditCards={creditCards}
          trigger={null}
          open
          onOpenChange={setEditorOpen}
        />
      )}
    </div>
  );
}

function Metric({ icon: Icon, label, value, detail, negative }: { icon: typeof TrendingUp; label: string; value: string; detail: string; negative?: boolean }) {
  return (
    <Card className="min-w-0 py-0" data-ledger-metric={label}>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`mt-1 break-words text-lg font-semibold tracking-tight tabular-nums sm:text-xl ${negative ? "text-destructive" : ""}`}>{value}</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
        </div>
        <div className="hidden size-8 shrink-0 place-items-center rounded-lg bg-muted sm:grid"><Icon className="size-4" /></div>
      </CardContent>
    </Card>
  );
}

function PeriodMetric({ label, value, onClick }: { label: string; value: number; onClick: () => void }) {
  return (
    <Button variant="secondary" size="content" className="justify-between gap-2 p-3 min-[480px]:flex-col xl:flex-row" onClick={onClick} aria-label={`선택 기간 ${label} 거래 보기`}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-sm font-semibold tabular-nums">{formatCurrency(value)}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground min-[480px]:hidden xl:block" aria-hidden />
    </Button>
  );
}

function TrendChart({ trend }: { trend: ReturnType<typeof buildLedgerAnalytics>["trend"] }) {
  const maximum = Math.max(1, ...trend.flatMap((item) => [item.income, item.expense]));
  return (
    <figure aria-label="최근 6개 회계월 수입 지출 차트" className="space-y-3">
      <figcaption className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-emerald-500" aria-hidden />수입</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-orange-500" aria-hidden />지출</span>
        {trend.every((item) => item.income === 0 && item.expense === 0) && <span>아직 집계할 거래가 없습니다.</span>}
      </figcaption>
      <div className="grid grid-cols-6 gap-2">
        {trend.map((item) => (
          <div key={item.monthKey} className="min-w-0 space-y-2 text-center">
            <div role="img" aria-label={`${monthLabel(item.monthKey)} 수입 ${formatCurrency(item.income)}, 지출 ${formatCurrency(item.expense)}`} className="flex h-32 items-end justify-center gap-1 border-b bg-muted/20 px-1">
              <div className="w-3 rounded-t bg-emerald-500" style={{ height: `${(item.income / maximum) * 100}%` }} title={`수입 ${formatCurrency(item.income)}`} />
              <div className="w-3 rounded-t bg-orange-500" style={{ height: `${(item.expense / maximum) * 100}%` }} title={`지출 ${formatCurrency(item.expense)}`} />
            </div>
            <p className="text-xs text-muted-foreground">{monthLabel(item.monthKey).slice(5)}월</p>
          </div>
        ))}
      </div>
    </figure>
  );
}

function DateField({ label, name, value }: { label: string; name: string; value: string }) {
  return <div className="min-w-0"><Label htmlFor={name} className="text-xs">{label}</Label><DatePicker id={name} name={name} defaultValue={value} className="mt-1.5 w-full sm:w-36" required /></div>;
}

function FilterSelect({ value, onChange, options, label, caption }: { value: string; onChange: (value: string) => void; options: Record<string, string>; label: string; caption?: string }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5">{caption && <Label htmlFor={id} className="text-xs">{caption}</Label>}<Select value={value} onValueChange={onChange}><SelectTrigger id={id} aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(options).map(([option, label]) => <SelectItem key={option} value={option}>{label}</SelectItem>)}</SelectContent></Select></div>;
}

function monthHref(month: string, periodStart: string, periodEnd: string) {
  return `/ledger?month=${month}&periodStart=${periodStart}&periodEnd=${periodEnd}`;
}

function LinkedLedgerEntry({ entry, creditCards }: { entry: LedgerEntry; creditCards: CreditCard[] }) {
  const [open, setOpen] = useState(true);
  return <LedgerEntryDialog entry={entry} creditCards={creditCards} trigger={null} open={open} onOpenChange={setOpen} />;
}
