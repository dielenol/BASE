import { addMonths as addDateMonths, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, CircleDollarSign, Landmark, ReceiptText, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requirePageUser } from "@/modules/auth/page";
import { buildLedgerAnalytics, buildLoanSummary, formatCurrency, getAccountingMonthKey } from "@/modules/ledger/domain";
import { readAvailableItems, readLedgerState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "가계" };

export default async function LedgerPage({ searchParams }: PageProps<"/ledger">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const selectedMonth = typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month) ? params.month : getAccountingMonthKey();
  const [state, available] = await Promise.all([readLedgerState(user.id), readAvailableItems(user.id)]);
  const analytics = buildLedgerAnalytics(state, selectedMonth);
  const monthDate = parseISO(`${selectedMonth}-01`);
  const previous = format(addDateMonths(monthDate, -1), "yyyy-MM");
  const next = format(addDateMonths(monthDate, 1), "yyyy-MM");
  const availableCash = state.cashReserve + available.reduce((sum, item) => sum + (item.kind === "expense" ? -item.amount : item.amount), 0);
  const loans = state.entries.filter((entry) => entry.loan).map((entry) => ({ entry, summary: buildLoanSummary(entry, getDateKey(new Date(), user.timeZone)) }));
  return (
    <>
      <PageHeader eyebrow="Household ledger" title="가계" description="기존 가계부의 회계월(전월 14일~당월 13일), 원장과 대출 진행률을 PostgreSQL에서 그대로 이어갑니다." actions={<LedgerEntryDialog />} />
      <div className="mb-4 flex items-center gap-1"><Button variant="outline" size="icon-sm" asChild><Link href={`/ledger?month=${previous}`} aria-label="이전 회계월"><ChevronLeft /></Link></Button><div className="min-w-28 text-center text-sm font-semibold">{selectedMonth}</div><Button variant="outline" size="icon-sm" asChild><Link href={`/ledger?month=${next}`} aria-label="다음 회계월"><ChevronRight /></Link></Button></div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={TrendingUp} label="수입" value={formatCurrency(analytics.monthlyIncome)} />
        <Metric icon={ReceiptText} label="지출" value={formatCurrency(analytics.monthlyExpense)} />
        <Metric icon={CircleDollarSign} label="현금흐름" value={formatCurrency(analytics.monthlyCashFlow)} />
        <Metric icon={Landmark} label="가용 현금" value={formatCurrency(availableCash)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card><CardHeader><CardTitle>원장</CardTitle><CardDescription>{analytics.monthlyOccurrences.length}개 발생 항목</CardDescription></CardHeader><CardContent className="divide-y">{analytics.monthlyOccurrences.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">이 회계월에는 항목이 없습니다.</p> : analytics.monthlyOccurrences.map((entry) => <div key={`${entry.id}-${entry.occurrenceDate}`} className="flex items-center gap-3 py-3"><div className={`grid size-8 place-items-center rounded-lg text-xs font-semibold ${entry.kind === "income" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300"}`}>{entry.kind === "income" ? "+" : "−"}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{entry.title}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{entry.occurrenceDate} · {entry.category} · {entry.account}</p></div><div className="text-right"><p className="text-sm font-semibold tabular-nums">{formatCurrency(entry.amount)}</p>{entry.aggregationStatus !== "included" && <Badge variant="outline" className="mt-1">{entry.aggregationStatus}</Badge>}</div></div>)}</CardContent></Card>
        <div className="grid h-fit gap-4">
          <Card><CardHeader><CardTitle>카테고리 예산</CardTitle><CardDescription>집계 포함 지출 기준</CardDescription></CardHeader><CardContent className="space-y-4">{analytics.categoryMonthly.filter((item) => item.amount > 0 || item.budget > 0).slice(0, 8).map((item) => <div key={item.category}><div className="mb-1.5 flex justify-between gap-3 text-xs"><span className="truncate">{item.category}</span><span className="shrink-0 tabular-nums text-muted-foreground">{formatCurrency(item.amount)} / {formatCurrency(item.budget)}</span></div><Progress value={item.budget ? Math.min(100, item.ratio * 100) : 0} /></div>)}{analytics.categoryMonthly.every((item) => item.amount === 0 && item.budget === 0) && <p className="text-xs text-muted-foreground">예산 또는 지출이 아직 없습니다.</p>}</CardContent></Card>
          {loans.map(({ entry, summary }) => summary && <Card key={entry.id}><CardHeader><CardTitle className="text-sm">{entry.title}</CardTitle><CardDescription>대출 진행률</CardDescription></CardHeader><CardContent><div className="mb-2 flex justify-between text-xs"><span>상환 원금</span><span>{formatCurrency(summary.paidPrincipal)}</span></div><Progress value={(summary.repaymentRate ?? 0) * 100} /><div className="mt-3 flex justify-between text-xs text-muted-foreground"><span>남은 원금</span><span>{formatCurrency(summary.remainingPrincipal)}</span></div></CardContent></Card>)}
        </div>
      </div>
    </>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof TrendingUp; label: string; value: string }) {
  return <Card><CardContent className="flex items-start justify-between p-4"><div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-lg font-semibold tracking-tight">{value}</p></div><div className="grid size-8 place-items-center rounded-lg bg-muted"><Icon className="size-4" /></div></CardContent></Card>;
}
