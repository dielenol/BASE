"use client";

import { ChevronDown, Landmark, Loader2, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
import { LedgerLoanPrepaymentDialog, LoanPrepaymentHistory } from "@/components/ledger-loan-prepayment-dialog";
import { LedgerLoanDateNote, formatLoanDateWithWeekday } from "@/components/ledger-loan-date-note";
import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import { LedgerCardMonthlyOverview } from "@/components/ledger-card-monthly-overview";
import { PageHeader } from "@/components/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  DEFAULT_CARD_PAYMENT_DAY,
  LOAN_REPAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_LABELS,
  addMonths,
  buildLoanSummary,
  formatCurrency,
  getEntryCardPaymentDay,
  getEntryCreditCard,
  getEntryPaymentMethod,
  getLedgerReconciliation,
  getRecurringOccurrenceDate,
  getLoanMonthlyPayment,
  type LedgerEntry,
  type LedgerState,
  type LoanKind,
  type LoanMonthlyPayment,
  type LoanRepaymentMethod,
} from "@/modules/ledger/domain";
import { getLoanScheduledPaidMonths, buildLoanRepaymentSchedule, calculateLoanMonthlyAmount, MAX_LOAN_PAYMENT_MONTHS } from "@/modules/ledger/loan-calculations";

export function LedgerFixedManager({ state, today }: { state: LedgerState; today: string }) {
  const recurring = state.entries.filter(
    (entry) => entry.cadence === "fixed" && entry.repeat !== "none" && !entry.loan,
  );
  const activeRecurring = recurring.filter((entry) => entry.date <= today && (!entry.endDate || entry.endDate >= today));
  const recurringIncome = activeRecurring
    .filter((entry) => entry.kind === "income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const recurringExpense = activeRecurring
    .filter((entry) => entry.kind === "expense")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const [filter, setFilter] = useState("all");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const filtered = recurring
    .filter((entry) => filter === "all" || entry.kind === filter)
    .sort(compareRecurringEntries);

  function toggleActive(entry: LedgerEntry) {
    const active = !entry.endDate || entry.endDate >= today;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/ledger/${entry.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endDate: active ? today : null }),
        }, "고정 항목 상태를 변경하지 못했습니다.");
        toast.success(active ? "오늘 날짜로 고정 항목을 종료했습니다." : "고정 항목을 다시 활성화했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "고정 항목 상태를 변경하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <PageHeader
        eyebrow="가계 · 고정 수입과 지출"
        title="고정 항목"
        description="매월 반복되는 수입·지출의 발생일과 현금·카드 반영 방식을 관리합니다."
        guide={pageGuides.ledgerRecurring}
        actions={<LedgerEntryDialog creditCards={state.creditCards} fixedMode defaultCadence="fixed" defaultRepeat="monthly" trigger={<Button><Plus />고정 항목</Button>} />}
      />
      <LedgerCardMonthlyOverview state={state} today={today} />
      <Card>
            <CardHeader><CardTitle role="heading" aria-level={2}>고정 수입·지출</CardTitle><CardDescription>{recurring.length}개 등록됨</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <RecurringMetric kind="income" value={recurringIncome} />
                <RecurringMetric kind="expense" value={recurringExpense} />
              </div>
              <Select value={filter} onValueChange={setFilter}><SelectTrigger aria-label="고정 항목 필터" className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">전체</SelectItem><SelectItem value="income">고정 수입</SelectItem><SelectItem value="expense">고정 지출</SelectItem></SelectContent></Select>
              <div className="divide-y">
                {filtered.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">고정 항목이 없습니다.</p> : filtered.map((entry) => {
                  const active = !entry.endDate || entry.endDate >= today;
                  const isIncome = entry.kind === "income";
                  const kindLabel = isIncome ? "수입" : "지출";
                  const occurrenceDay = getRecurringOccurrenceDay(entry);
                  const paymentMethod = getEntryPaymentMethod(entry);
                  const creditCard = getEntryCreditCard(entry, state.creditCards);
                  const cardPaymentDay = getEntryCardPaymentDay(entry, state.creditCards);
                  return (
                    <div key={entry.id} className="flex items-start gap-2 py-3 sm:items-center">
                      <Button variant="ghost"
                        type="button"
                        size="content"
                        className="flex-1 items-start gap-3 p-1 text-left font-normal sm:items-center"
                        aria-label={`${entry.title} 수정 화면 열기`}
                        title="고정 항목 수정"
                        onClick={() => setEditingEntryId(entry.id)}
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold ${isIncome ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300"}`}
                        >
                          {isIncome ? "+" : "−"}
                        </span>
                        <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-medium">{entry.title}</span>
                              <Badge variant={active ? "default" : "outline"}>{active ? entry.date > today ? "시작 예정" : "활성" : "종료"}</Badge>
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              <span className={`font-medium ${isIncome ? "text-emerald-700 dark:text-emerald-300" : "text-orange-700 dark:text-orange-300"}`}>
                                {kindLabel}
                              </span>
                              {` · ${entry.repeat === "monthly" ? `매월 ${occurrenceDay}일` : "매일"} · ${PAYMENT_METHOD_LABELS[paymentMethod]} · ${creditCard?.name ?? entry.account}${paymentMethod === "credit-card" ? creditCard ? ` · 마감 ${creditCard.statementClosingDay}일 · 결제 ${creditCard.paymentDay}일` : entry.cardPaymentDay ? ` · 결제 ${cardPaymentDay}일` : ` · 카드 연결 필요 · 임시 결제 ${cardPaymentDay}일` : ""}${entry.endDate ? ` · ${entry.endDate}까지` : ""}`}
                            </span>
                          </span>
                          <span
                            aria-label={`${kindLabel} ${formatCurrency(entry.amount)}`}
                            className={`mt-3 block shrink-0 font-semibold tabular-nums sm:mt-0 ${isIncome ? "text-emerald-700 dark:text-emerald-300" : "text-orange-700 dark:text-orange-300"}`}
                          >
                            <span aria-hidden="true">{isIncome ? "+" : "−"}</span>
                            {formatCurrency(entry.amount)}
                          </span>
                        </span>
                      </Button>
                      <div className="flex shrink-0 gap-1 pt-1 sm:pt-0">
                        <Button variant="ghost" size="icon-sm" aria-label={active ? "고정 항목 종료" : "고정 항목 재개"} onClick={() => toggleActive(entry)} disabled={pending}>{active ? <PowerOff /> : <Power />}</Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`${entry.title} 수정`} onClick={() => setEditingEntryId(entry.id)}><Pencil /></Button>
                      </div>
                      {editingEntryId === entry.id && (
                        <LedgerEntryDialog
                          entry={entry}
                          creditCards={state.creditCards}
                          fixedMode
                          trigger={null}
                          open
                          onOpenChange={(open) => {
                            if (!open) setEditingEntryId(null);
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
      </Card>
    </>
  );
}

export function LedgerLoanManager({ state, today }: { state: LedgerState; today: string }) {
  const monthKey = today.slice(0, 7);
  const monthName = `${Number(monthKey.slice(5, 7))}월`;
  const loanItems = useMemo(
    () => {
      const contractMonths = [addMonths(monthKey, -1), monthKey, addMonths(monthKey, 1)];
      const [lastYear, lastMonth] = contractMonths[2].split("-").map(Number);
      const lastDay = new Date(lastYear, lastMonth, 0).getDate();
      const { matches } = getLedgerReconciliation(state.entries,
        `${contractMonths[0]}-01`, `${contractMonths[2]}-${lastDay}`, state.creditCards);
      return state.entries.flatMap((entry) => {
        const summary = buildLoanSummary(entry, today);
        if (!summary) return [];
        const payments = contractMonths.flatMap((contractMonth) => {
          const confirmed = matches.find((match) => match.scheduled.sourceId === entry.id &&
            getRecurringOccurrenceDate(match.scheduled).startsWith(contractMonth));
          const payment = getLoanMonthlyPayment(entry, contractMonth, today,
            confirmed ? { date: confirmed.actual.occurrenceDate, amount: confirmed.actual.amount } : undefined);
          return payment ? [payment] : [];
        }).sort((left, right) => (left.actualDate ?? left.dueDate).localeCompare(right.actualDate ?? right.dueDate));
        return [{ entry, summary,
          monthlyPayments: payments.filter((payment) => (payment.actualDate ?? payment.dueDate).startsWith(monthKey)),
          nextPayment: payments.find((payment) => (payment.actualDate ?? payment.dueDate).slice(0, 7) > monthKey),
        }];
      });
    },
    [monthKey, state.entries, state.creditCards, today],
  );
  const monthlyPayments = loanItems.flatMap((item) => item.monthlyPayments);
  const monthlyPrincipal = monthlyPayments.reduce(
    (sum, payment) => sum + payment.principalAmount,
    0,
  );
  const monthlyInterest = monthlyPayments.reduce(
    (sum, payment) => sum + payment.interestAmount,
    0,
  );
  const monthlyPrepayments = loanItems.flatMap(({ entry }) => (entry.loan?.prepayments ?? []).map((event) => ({ ...event, loanTitle: entry.title, loanId: entry.id }))).filter((event) => event.date.startsWith(monthKey));
  const prepaymentPrincipal = monthlyPrepayments.reduce((sum, event) => sum + event.principalAmount, 0);
  const prepaymentCosts = monthlyPrepayments.reduce((sum, event) => sum + event.interestAmount + event.feeAmount, 0);
  const paymentItems: LoanPlanItem[] = loanItems.flatMap(({ entry, monthlyPayments }) => monthlyPayments.map((monthlyPayment) => ({
    id: `${entry.id}:${monthlyPayment.contractualDate}`,
    title: entry.title,
    date: monthlyPayment.actualDate ?? monthlyPayment.dueDate,
    contractualDate: monthlyPayment.contractualDate,
    scheduledDate: monthlyPayment.dueDate,
    kind: "regular" as const,
    principalAmount: monthlyPayment.principalAmount,
    interestAmount: monthlyPayment.interestAmount,
    feeAmount: 0,
    actual: Boolean(monthlyPayment.actualDate),
  })));
  const prepaymentItems: LoanPlanItem[] = monthlyPrepayments.map((event) => ({
    id: `${event.loanId}-${event.id}`,
    title: event.loanTitle,
    date: event.date,
    kind: "prepayment",
    principalAmount: event.principalAmount,
    interestAmount: event.interestAmount,
    feeAmount: event.feeAmount,
  }));
  const totalPrincipal = loanItems.reduce(
    (sum, { entry }) => sum + (entry.loan?.principalAmount ?? 0),
    0,
  );
  const totalPaidPrincipal = loanItems.reduce(
    (sum, { summary }) => sum + summary.paidPrincipal,
    0,
  );
  const totalRemainingPrincipal = loanItems.reduce(
    (sum, { summary }) => sum + summary.remainingPrincipal,
    0,
  );
  const totalRemainingInterest = loanItems.some(
    ({ summary }) => summary.remainingPrincipal > 0 && summary.remainingInterestAmount === null,
  ) ? null : loanItems.reduce(
    (sum, { summary }) => sum + (summary.remainingInterestAmount ?? 0),
    0,
  );
  const overallRepaymentRate = totalPrincipal > 0 ? totalPaidPrincipal / totalPrincipal : 0;
  const paidThisMonth = monthlyPayments.filter((payment) => payment.isPaid).length;
  const unconfirmedThisMonth = monthlyPayments.filter((payment) => !payment.isPaid && payment.dueDate <= today).length;
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function toggleActive(entry: LedgerEntry) {
    const active = !entry.endDate || entry.endDate >= today;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/ledger/${entry.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endDate: active ? today : null }),
        }, "대출 상태를 변경하지 못했습니다.");
        toast.success(active ? "오늘 날짜로 대출 상환을 종료했습니다." : "대출 상환을 다시 활성화했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "대출 상태를 변경하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <PageHeader
        eyebrow="가계 · 대출"
        title="대출"
        description="대출별 납입 일정과 원금·이자, 상환 진행률을 별도로 관리합니다."
        guide={pageGuides.ledgerLoans}
        actions={<LoanDialog today={today} creditCards={state.creditCards} />}
      />
      <Tabs defaultValue="overview">
        <TabsList><TabsTrigger value="overview">대출 현황</TabsTrigger><TabsTrigger value="calculator">상환 계산기</TabsTrigger></TabsList>
        <TabsContent value="overview" className="space-y-4 pt-3">
          {loanItems.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                등록된 대출이 없습니다.
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>{monthName} 납입 계획</CardTitle>
                  <CardDescription>
                    납입 반영 {paidThisMonth}건 · 확인 필요 {unconfirmedThisMonth}건 · 예정 {monthlyPayments.length - paidThisMonth - unconfirmedThisMonth}건
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <LoanPlanMetric
                    label={`${monthName} 총 납입`}
                    value={monthlyPrincipal + monthlyInterest + prepaymentPrincipal + prepaymentCosts}
                    metric="total"
                    items={[...paymentItems, ...prepaymentItems]}
                  />
                  <LoanPlanMetric label={`${monthName} 원금`} value={monthlyPrincipal} metric="principal" items={paymentItems} />
                  <LoanPlanMetric label={`${monthName} 이자`} value={monthlyInterest} metric="interest" items={paymentItems} />
                  <div role="group" aria-label="전체 상환 현황" className="rounded-lg bg-muted p-3">
                    <p className="text-xs text-muted-foreground">전체 상환율</p>
                    <p className="mt-1 font-semibold tabular-nums">
                      {formatRepaymentRate(overallRepaymentRate)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {formatCurrency(totalPaidPrincipal)} / {formatCurrency(totalPrincipal)}
                    </p>
                    <dl className="mt-2 space-y-1 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <dt>남은 원금</dt>
                        <dd className="tabular-nums">{formatCurrency(totalRemainingPrincipal)}</dd>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <dt>남은 이자</dt>
                        <dd className="tabular-nums">{totalRemainingInterest === null ? "산정 불가" : formatCurrency(totalRemainingInterest)}</dd>
                      </div>
                    </dl>
                    <Progress
                      aria-label="전체 대출 상환율"
                      className="mt-2"
                      value={overallRepaymentRate * 100}
                    />
                  </div>
                </CardContent>
                {monthlyPrepayments.length > 0 && <div className="grid gap-3 px-6 pb-3 sm:grid-cols-2"><LoanPlanMetric label={`${monthName} 중도상환 원금`} value={prepaymentPrincipal} metric="principal" items={prepaymentItems} /><LoanPlanMetric label={`${monthName} 중도상환 이자·수수료`} value={prepaymentCosts} metric="costs" items={prepaymentItems} /></div>}
                <p className="px-6 pb-6 text-xs text-muted-foreground">기준일이 주말·공휴일이면 다음 은행 영업일에 납입 예정액과 가용현금을 반영합니다. 조정된 납입일이 되면 일정 기준으로 자동 반영하며, 직접 입력한 납입 회차나 연결한 실제 거래를 우선합니다. 원금·이자 배분과 일정 기준 상환율은 추정치입니다.</p>
              </Card>
              <div className="grid gap-4 lg:grid-cols-2">
                {loanItems.map(({ entry, summary, monthlyPayments, nextPayment }) => {
                  const active = !entry.endDate || entry.endDate >= today;
                  const completed = summary.remainingPrincipal === 0;
                  const hasPrepayments = Boolean(entry.loan?.prepayments?.length);
                  const expanded = expandedLoanId === entry.id;
                  const detailId = `loan-payment-${entry.id}`;
                  return (
                    <Card key={entry.id}>
                      <CardHeader>
                        <Button variant="ghost"
                          type="button"
                          size="content"
                          className="w-full items-start justify-between gap-3 p-0 text-left font-normal"
                          aria-expanded={expanded}
                          aria-controls={detailId}
                          onClick={() => setExpandedLoanId(expanded ? null : entry.id)}
                        >
                          <span className="flex min-w-0 items-start gap-3">
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
                              <Landmark aria-hidden="true" className="size-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-heading text-base font-medium [overflow-wrap:anywhere]">
                                {entry.title}
                              </span>
                              <span className="mt-1 block text-sm text-muted-foreground">
                                {entry.loan?.loanKind === "credit-line" ? "한도대출" : entry.loan?.repaymentMethod ? LOAN_REPAYMENT_METHOD_LABELS[entry.loan.repaymentMethod] : "분할상환 · 직접 입력"} · {PAYMENT_METHOD_LABELS[getEntryPaymentMethod(entry)]} · {entry.account} · 연 {formatRate(entry.loan?.annualInterestRate ?? 0)}
                              </span>
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <Badge
                              variant="outline"
                              className={active ? "border-foreground/15 bg-foreground/6 text-foreground" : undefined}
                            >
                              {completed ? "상환 완료" : active ? "상환 중" : "일정 종료"}
                            </Badge>
                            <ChevronDown
                              aria-hidden="true"
                              className={`size-4 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
                            />
                          </span>
                        </Button>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <LoanMetric label="남은 원금" value={summary.remainingPrincipal} />
                          <LoanMetric label="상환 원금" value={summary.paidPrincipal} />
                        </div>
                        <div className="flex justify-between gap-3 text-xs">
                          <span className="font-medium text-foreground">
                            상환율 {formatRepaymentRate(summary.repaymentRate)}
                          </span>
                          <span className="text-muted-foreground">
                            {summary.paidMonths === null
                              ? "직접 상환액 기준"
                              : `${summary.paidMonths}/${entry.loan?.totalPaymentMonths}회 ${summary.isEstimated ? "경과(추정)" : "납입"}`}
                          </span>
                        </div>
                        <Progress
                          aria-label={`${entry.title} 상환율`}
                          value={(summary.repaymentRate ?? 0) * 100}
                        />
                        {monthlyPayments.length === 0 ? (
                          <div className="text-xs text-muted-foreground">
                            <p>{monthName} 납입 없음</p>
                            {nextPayment ? (
                              <div className="mt-2">
                                <p>다음 납입 {formatLoanDateWithWeekday(nextPayment.actualDate ?? nextPayment.dueDate)}</p>
                                <LedgerLoanDateNote contractualDate={nextPayment.contractualDate} paymentDate={nextPayment.actualDate ?? nextPayment.dueDate} scheduledDate={nextPayment.dueDate} />
                              </div>
                            ) : completed ? <p className="mt-1">향후 납입 없음</p> : null}
                          </div>
                        ) : monthlyPayments.map((monthlyPayment) => (
                        <div key={monthlyPayment.contractualDate} className="flex flex-wrap items-start justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className={monthlyPayment.isPaid ? "font-medium text-emerald-700 dark:text-emerald-300" : "font-medium text-amber-700 dark:text-amber-300"}>
                              {monthlyPayment.contractualDate !== monthlyPayment.dueDate
                                ? formatLoanDateWithWeekday(monthlyPayment.actualDate ?? monthlyPayment.dueDate)
                                : formatPaymentDate(monthlyPayment.actualDate ?? monthlyPayment.dueDate)} {loanPaymentStatus(monthlyPayment, today)}
                            </p>
                            <LedgerLoanDateNote contractualDate={monthlyPayment.contractualDate} paymentDate={monthlyPayment.actualDate ?? monthlyPayment.dueDate} scheduledDate={monthlyPayment.dueDate} />
                            {monthlyPayments.length > 1 ? <p className="mt-1 text-muted-foreground">{Number(monthlyPayment.monthKey.slice(5))}월분{monthlyPayment.installmentNumber ? ` · ${monthlyPayment.installmentNumber}회차` : ""}</p> : null}
                          </div>
                            <div role="group" aria-label={`${entry.title} 월 납입금`} className="ml-auto min-w-0 max-w-full text-right text-muted-foreground">
                              <p className="break-all tabular-nums">월 {formatCurrency(monthlyPayment.totalAmount)}</p>
                              <p className="mt-1 flex flex-wrap justify-end gap-x-2 gap-y-1 text-[11px] tabular-nums">
                                <span className="break-all">원금 {formatCurrency(monthlyPayment.principalAmount)}</span>
                                <span className="break-all">이자 {formatCurrency(monthlyPayment.interestAmount)}</span>
                                <span>· 추정</span>
                              </p>
                            </div>
                        </div>
                        ))}
                        {expanded ? (
                          <div id={detailId} className="space-y-3">
                          {(monthlyPayments.length ? monthlyPayments : [null]).map((payment) => <LoanMonthlyPaymentDetail
                            key={payment?.contractualDate ?? "empty"}
                            monthName={monthName}
                            payment={payment}
                            today={today}
                          />)}
                          </div>
                        ) : null}
                        <LoanPrepaymentHistory entry={entry} />
                        <div className="flex flex-wrap justify-end gap-1">
                          <LedgerLoanPrepaymentDialog entry={entry} today={today} />
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleActive(entry)}
                            disabled={pending || hasPrepayments || completed}
                            title={hasPrepayments ? "중도상환 이력이 있어 납입 일정을 변경할 수 없습니다." : "납입 일정 종료·재개 (원금 상환과 별도)"}
                          >
                            {active ? <PowerOff /> : <Power />}
                            {active ? "일정 종료" : "일정 재개"}
                          </Button>
                          <LoanDialog
                            today={today}
                            entry={entry}
                            creditCards={state.creditCards}
                            trigger={<Button variant="outline" size="sm"><Pencil />수정</Button>}
                          />
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </TabsContent>
        <TabsContent value="calculator" className="pt-3"><LoanCalculator /></TabsContent>
      </Tabs>
    </>
  );
}

function LoanDialog({ today, entry, trigger, creditCards }: { today: string; entry?: LedgerEntry; trigger?: ReactNode; creditCards: LedgerState["creditCards"] }) {
  const termsLocked = Boolean(entry?.loan?.prepayments?.length);
  const lastPrepayment = entry?.loan?.prepayments?.at(-1);
  const minimumPaidCount = lastPrepayment && entry ? getLoanScheduledPaidMonths(entry, lastPrepayment.date) ?? 0 : 0;
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [loanKind, setLoanKind] = useState<LoanKind>(entry?.loan?.loanKind ?? "amortized");
  const [repaymentMethod, setRepaymentMethod] = useState<LoanRepaymentMethod | "manual">(entry ? entry.loan?.repaymentMethod ?? "manual" : "equal-payment");
  const [principal, setPrincipal] = useState(String(entry?.loan?.principalAmount ?? ""));
  const [annualRate, setAnnualRate] = useState(String(entry?.loan?.annualInterestRate ?? ""));
  const [months, setMonths] = useState(String(entry?.loan?.totalPaymentMonths ?? ""));
  const [monthlyPayment, setMonthlyPayment] = useState<string | null>(entry ? String(entry.amount) : null);
  const terms = {
    principalAmount: Number(principal), annualInterestRate: Number(annualRate),
    totalPaymentMonths: Number(months),
    repaymentMethod: repaymentMethod === "manual" ? undefined : repaymentMethod,
  };
  const calculatedAmount = calculateLoanMonthlyAmount(terms);
  const usesCalculatedSchedule = loanKind === "amortized" && repaymentMethod !== "manual";
  const automaticPrincipal = loanKind === "amortized" && repaymentMethod === "equal-principal";
  const monthlyValue = automaticPrincipal ? calculatedAmount ?? ""
    : monthlyPayment ?? (loanKind === "amortized" && repaymentMethod === "equal-payment" ? calculatedAmount ?? "" : "");
  const preview = loanKind === "amortized" && terms.repaymentMethod && principal && annualRate && months && monthlyValue !== ""
    ? buildLoanRepaymentSchedule({ ...terms, monthlyPaymentAmount: Number(monthlyValue) }) : null;
  const paymentTooSmall = loanKind === "amortized" && repaymentMethod === "equal-payment" && Number(principal) > 0 && Number(months) > 1 &&
    Number(monthlyValue) <= Math.round(Number(principal) * Number(annualRate) / 100 / 12);
  const [paymentMethod, setPaymentMethod] = useState(
    entry ? getEntryPaymentMethod(entry) : "bank-account",
  );
  const [creditCard, setCreditCard] = useState<LedgerState["creditCards"][number] | null>(
    entry ? getEntryCreditCard(entry, creditCards) ?? null : creditCards[0] ?? null,
  );
  const selectedCreditCard = paymentMethod === "credit-card"
    ? creditCards.find((card) => card.id === creditCard?.id) ?? creditCard
    : undefined;
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const monthlyPaymentAmount = Number(data.get("monthlyPaymentAmount"));
    const principalAmount = Number(data.get("principalAmount"));
    const totalPaymentMonths = Number(data.get("totalPaymentMonths"));
    const paidPrincipalAmount = Number(data.get("paidPrincipalAmount"));
    const paidPaymentCount = data.get("paidPaymentCount");
    const payload = {
      title: data.get("title"),
      amount: termsLocked ? entry!.amount : monthlyPaymentAmount,
      kind: "expense",
      cadence: "fixed",
      category: "대출",
      date: termsLocked ? entry!.date : data.get("date"),
      repeat: "monthly",
      occurrenceDay: termsLocked ? entry!.occurrenceDay : Number(data.get("paymentDay")),
      endDate: termsLocked ? entry!.endDate ?? null : data.get("endDate") || null,
      account: selectedCreditCard?.name ?? data.get("account"),
      memo: data.get("memo") || null,
      settled: true,
      paymentMethod,
      cardPaymentDay:
        paymentMethod === "credit-card"
          ? selectedCreditCard
            ? null
            : Number(data.get("cardPaymentDay") || DEFAULT_CARD_PAYMENT_DAY)
          : null,
      creditCardId: selectedCreditCard?.id ?? null,
      aggregationStatus: "included",
      ...(entry ? {} : { source: "manual" }),
      loan: {
        loanKind,
        principalAmount,
        annualInterestRate: Number(data.get("annualInterestRate")),
        ...(loanKind === "amortized" ? {
          totalPaymentMonths,
          ...(repaymentMethod === "manual" ? {} : { repaymentMethod }),
          ...(paidPaymentCount !== null && paidPaymentCount !== "" ? { paidPaymentCount: Number(paidPaymentCount) } : {}),
        } : {}),
        monthlyPaymentAmount,
        paymentDay: Number(data.get("paymentDay")),
        ...(loanKind === "credit-line" ? { paidPrincipalAmount } : {}),
        ...(termsLocked ? { ...entry!.loan, ...(paidPaymentCount !== null && paidPaymentCount !== "" ? { paidPaymentCount: Number(paidPaymentCount) } : { paidPaymentCount: undefined }) } : {}),
      },
    };
    startTransition(async () => {
      try {
        await requestJson(entry ? `/api/v1/ledger/${entry.id}` : "/api/v1/ledger", {
          method: entry ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }, "대출 정보를 저장하지 못했습니다.");
        toast.success(entry ? "대출 정보를 수정했습니다." : "대출을 등록했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "대출 정보를 저장하지 못했습니다."));
      }
    });
  }

  function remove() {
    if (!entry) return;
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/ledger/${entry.id}`,
          { method: "DELETE" },
          "대출을 삭제하지 못했습니다.",
        );
        toast.success("대출을 삭제했습니다.");
        setDeleteOpen(false);
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "대출을 삭제하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            setLoanKind(entry?.loan?.loanKind ?? "amortized");
            setRepaymentMethod(entry ? entry.loan?.repaymentMethod ?? "manual" : "equal-payment");
            setPrincipal(String(entry?.loan?.principalAmount ?? ""));
            setAnnualRate(String(entry?.loan?.annualInterestRate ?? ""));
            setMonths(String(entry?.loan?.totalPaymentMonths ?? ""));
            setMonthlyPayment(entry ? String(entry.amount) : null);
            setPaymentMethod(entry ? getEntryPaymentMethod(entry) : "bank-account");
            setCreditCard(entry ? getEntryCreditCard(entry, creditCards) ?? null : creditCards[0] ?? null);
          }
          else setDeleteOpen(false);
        }}
      >
        <DialogTrigger asChild>
          {trigger ?? <Button variant="outline"><Landmark />대출 등록</Button>}
        </DialogTrigger>
        <DialogContent preventOutsideDismiss className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{entry ? "대출 수정" : "대출 등록"}</DialogTitle>
              <DialogDescription>상환 방식에 따라 매월 납입액과 남은 원금을 계산합니다.</DialogDescription>
            </DialogHeader>
            {termsLocked && <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">중도상환 이력이 있어 원금·금리·상환 방식·납입 일정은 잠겨 있습니다. 최근 기록부터 취소하면 변경할 수 있습니다.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="대출 종류" id="loan-kind">
                <Select value={loanKind} disabled={termsLocked} onValueChange={(value) => { setLoanKind(value as LoanKind); setMonthlyPayment(null); }}>
                  <SelectTrigger id="loan-kind" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="amortized">분할상환</SelectItem>
                    <SelectItem value="credit-line">한도대출</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="대출명" id="loan-title">
                <Input id="loan-title" name="title" required defaultValue={entry?.title} />
              </Field>
            </div>
            {loanKind === "amortized" && (
              <Field label="상환 방식" id="loan-repayment-method">
                <Select value={repaymentMethod} disabled={termsLocked} onValueChange={(value) => { setRepaymentMethod(value as typeof repaymentMethod); setMonthlyPayment(null); }}>
                  <SelectTrigger id="loan-repayment-method" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(LOAN_REPAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                    <SelectItem value="manual">직접 입력 (상환 방식 미지정)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  {repaymentMethod === "equal-principal" ? "매월 같은 원금과 잔액에 대한 이자를 더해 납입액이 점차 줄어듭니다."
                    : repaymentMethod === "equal-payment" ? "원금·금리·기간으로 월 납입액을 계산합니다. 금융기관의 금액을 직접 입력할 수도 있습니다."
                      : "입력한 월 납입액을 유지합니다. 상환 방식을 선택하면 원금·이자 배분도 계산합니다."}
                </p>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="원금/사용액" id="loan-principal">
                <Input id="loan-principal" name="principalAmount" type="number" min="1" required readOnly={termsLocked} value={principal} onChange={(event) => setPrincipal(event.target.value)} />
              </Field>
              <Field label="연 이율(%)" id="loan-rate">
                <Input id="loan-rate" name="annualInterestRate" type="number" min="0" max={usesCalculatedSchedule ? 100 : undefined} step="0.001" required readOnly={termsLocked} value={annualRate} onChange={(event) => setAnnualRate(event.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="총 상환개월" id="loan-months">
                <Input id="loan-months" name="totalPaymentMonths" type="number" min="1" max={usesCalculatedSchedule ? MAX_LOAN_PAYMENT_MONTHS : undefined} required={loanKind === "amortized"} disabled={loanKind === "credit-line"} readOnly={termsLocked} value={months} onChange={(event) => setMonths(event.target.value)} />
              </Field>
              <Field label={automaticPrincipal ? "첫 회차 납입액 (자동)" : "월 납입/이자"} id="loan-monthly">
                <Input id="loan-monthly" name="monthlyPaymentAmount" type="number" min={loanKind === "amortized" && !automaticPrincipal ? 1 : 0} max="2147483647" required readOnly={automaticPrincipal || termsLocked} value={monthlyValue} onChange={(event) => setMonthlyPayment(event.target.value)} aria-describedby={!termsLocked && automaticPrincipal && preview ? "loan-payment-estimate" : undefined} />
                {loanKind === "amortized" && repaymentMethod === "equal-payment" && <Button className="mt-2 w-full" variant="outline" size="sm" type="button" disabled={termsLocked || calculatedAmount === null || !principal || !annualRate || !months} onClick={() => setMonthlyPayment(null)}>월 납입액 계산</Button>}
              </Field>
              <Field label="매월 납입일" id="loan-day">
                <Input id="loan-day" name="paymentDay" type="number" min="1" max="31" required readOnly={termsLocked} defaultValue={entry?.occurrenceDay ?? entry?.loan?.paymentDay ?? 15} />
              </Field>
            </div>
            {preview && !termsLocked && <div className="space-y-2 rounded-lg bg-muted/50 p-3" aria-live="polite">
              <div className="grid grid-cols-2 gap-2"><LoanMetric label="첫 납입 예상" value={preview[0].totalAmount} /><LoanMetric label="마지막 납입 예상" value={preview.at(-1)!.totalAmount} /></div>
              <p id="loan-payment-estimate" className="text-xs text-muted-foreground">연 이율 ÷ 12 기준 예상액이며 마지막 회차에서 남은 원금을 정산합니다. 실제 출금액은 연결한 거래를 따릅니다.</p>
            </div>}
            {paymentTooSmall && <p role="alert" className="text-sm text-destructive">월 납입액은 첫 회차 이자보다 커야 합니다.</p>}
            {loanKind === "credit-line" && (
              <Field label="상환한 원금" id="loan-paid">
                <Input id="loan-paid" name="paidPrincipalAmount" type="number" min="0" readOnly={termsLocked} defaultValue={entry?.loan?.paidPrincipalAmount ?? 0} />
              </Field>
            )}
            {loanKind === "amortized" && (
              <Field label="확인한 납입 회차" id="loan-paid-count">
                <Input id="loan-paid-count" name="paidPaymentCount" type="number" min={minimumPaidCount} step="1" defaultValue={entry?.loan?.paidPaymentCount} placeholder="미입력 시 납입일 기준 자동 반영" aria-describedby="loan-paid-count-help" />
                <p id="loan-paid-count-help" className="text-xs text-muted-foreground">비워 두면 납입일 기준으로 자동 반영합니다. 직접 입력하면 해당 회차까지만 납입한 것으로 계산합니다.</p>
                <p className="mt-1 text-xs text-muted-foreground">첫 회차부터 연속으로 납입한 회차 수입니다. 일부 회차만 납입했다면 소비내역에서 해당 거래를 연결해주세요.</p>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="첫 납입일" id="loan-date">
                <DatePicker id="loan-date" name="date" disabled={termsLocked} required defaultValue={entry?.date ?? today} />
              </Field>
              <Field label="종료일" id="loan-end">
                <DatePicker id="loan-end" name="endDate" disabled={termsLocked} defaultValue={entry?.endDate} />
              </Field>
            </div>
            <div className={`grid gap-3 ${paymentMethod === "credit-card" ? "" : "sm:grid-cols-2"}`}>
              {paymentMethod !== "credit-card" && (
                <Field label="납입 계좌" id="loan-account">
                  <Input id="loan-account" name="account" required defaultValue={entry?.account} />
                </Field>
              )}
              <Field label="결제수단" id="loan-payment">
                <Select
                  name="paymentMethod"
                  value={paymentMethod}
                  onValueChange={(value) => setPaymentMethod(value as typeof paymentMethod)}
                >
                  <SelectTrigger id="loan-payment" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {paymentMethod === "credit-card" && (
              <div className="space-y-3 rounded-xl bg-muted/50 p-3">
                <Field label="등록 카드" id="loan-credit-card">
                  <CreditCardSelect
                    id="loan-credit-card"
                    creditCards={creditCards}
                    value={creditCard}
                    onValueChange={setCreditCard}
                  />
                </Field>
                {selectedCreditCard ? (
                  <p className="text-xs leading-5 text-muted-foreground">
                    매월 {selectedCreditCard.statementClosingDay}일 청구 마감 · {selectedCreditCard.paymentDay}일 결제
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="카드명/수단" id="loan-account">
                      <Input id="loan-account" name="account" required defaultValue={entry?.account} />
                    </Field>
                    <Field label="카드 결제일" id="loan-card-payment-day">
                      <Input
                        id="loan-card-payment-day"
                        name="cardPaymentDay"
                        type="number"
                        min="1"
                        max="31"
                        required
                        defaultValue={entry?.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY}
                      />
                    </Field>
                  </div>
                )}
              </div>
            )}
            <Field label="메모" id="loan-memo">
              <Textarea id="loan-memo" name="memo" defaultValue={entry?.memo ?? undefined} />
            </Field>
            <DialogFooter className="sm:justify-between">
              {entry ? (
                <AlertDialog
                  open={deleteOpen}
                  onOpenChange={(next) => {
                    if (!pending) setDeleteOpen(next);
                  }}
                >
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="destructive">
                      <Trash2 />삭제
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{entry.title} 대출 항목을 삭제할까요?</AlertDialogTitle>
                      <AlertDialogDescription>
                        이 대출과 연결된 과거·미래 발생 내역도 함께 삭제되며 되돌릴 수 없습니다.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        disabled={pending}
                        onClick={(event) => {
                          event.preventDefault();
                          remove();
                        }}
                      >
                        {pending ? <><Loader2 className="animate-spin" />삭제 중</> : "삭제"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : <span />}
              <Button type="submit" disabled={pending || paymentTooSmall}>
                {pending ? <Loader2 className="animate-spin" /> : entry ? <Pencil /> : <Plus />}
                {entry ? "수정" : "등록"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LoanCalculator() {
  const [principal, setPrincipal] = useState(100_000_000);
  const [annualRate, setAnnualRate] = useState(4.5);
  const [months, setMonths] = useState(360);
  const [method, setMethod] = useState<"equal-payment" | "equal-principal" | "maturity">("equal-payment");
  const result = useMemo(() => calculateLoan(principal, annualRate, months, method), [annualRate, method, months, principal]);
  return <Card><CardHeader><CardTitle>대출 상환 계산기</CardTitle><CardDescription>원리금균등·원금균등·만기일시 방식의 예상 금액입니다.</CardDescription></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Field label="원금" id="calc-principal"><Input id="calc-principal" type="number" min="1" value={principal} onChange={(event) => setPrincipal(Number(event.target.value))} /></Field><Field label="연 이율(%)" id="calc-rate"><Input id="calc-rate" type="number" min="0" step="0.001" value={annualRate} onChange={(event) => setAnnualRate(Number(event.target.value))} /></Field><Field label="상환개월" id="calc-months"><Input id="calc-months" type="number" min="1" value={months} onChange={(event) => setMonths(Number(event.target.value))} /></Field><Field label="상환 방식" id="calc-method"><Select value={method} onValueChange={(value) => setMethod(value as typeof method)}><SelectTrigger id="calc-method" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="equal-payment">원리금균등</SelectItem><SelectItem value="equal-principal">원금균등</SelectItem><SelectItem value="maturity">만기일시</SelectItem></SelectContent></Select></Field></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><LoanMetric label="첫 월 납입" value={result.firstPayment} /><LoanMetric label="마지막 납입" value={result.lastPayment} /><LoanMetric label="총 이자" value={result.totalInterest} /><LoanMetric label="총 납입" value={result.totalPayment} /></div></CardContent></Card>;
}

function calculateLoan(principal: number, annualRate: number, months: number, method: "equal-payment" | "equal-principal" | "maturity") {
  const normalizedPrincipal = Math.max(0, principal || 0);
  const normalizedMonths = Math.min(MAX_LOAN_PAYMENT_MONTHS, Math.max(1, Math.round(months || 1)));
  const normalizedRate = Math.min(100, Math.max(0, annualRate || 0));
  const rate = normalizedRate / 100 / 12;
  if (method === "maturity") {
    const interest = normalizedPrincipal * rate;
    return { firstPayment: interest, lastPayment: normalizedPrincipal + interest, totalInterest: interest * normalizedMonths, totalPayment: normalizedPrincipal + interest * normalizedMonths };
  }
  const terms = { principalAmount: normalizedPrincipal, annualInterestRate: normalizedRate, totalPaymentMonths: normalizedMonths, repaymentMethod: method };
  const schedule = buildLoanRepaymentSchedule({ ...terms, monthlyPaymentAmount: calculateLoanMonthlyAmount(terms) ?? 0 });
  return {
    firstPayment: schedule?.[0].totalAmount ?? 0,
    lastPayment: schedule?.at(-1)?.totalAmount ?? 0,
    totalInterest: schedule?.reduce((sum, payment) => sum + payment.interestAmount, 0) ?? 0,
    totalPayment: schedule?.reduce((sum, payment) => sum + payment.totalAmount, 0) ?? 0,
  };
}

function LoanMonthlyPaymentDetail({
  monthName,
  payment,
  today,
}: {
  monthName: string;
  payment: LoanMonthlyPayment | null;
  today: string;
}) {
  return (
    <div className="rounded-lg bg-muted/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">{monthName} 납입 상세</p>
          {payment ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {formatPaymentDate(payment.actualDate ?? payment.dueDate)}
              {payment.installmentNumber === null
                ? " · 월 이자/납입"
                : ` · ${payment.installmentNumber}회차`}
              <LedgerLoanDateNote contractualDate={payment.contractualDate} paymentDate={payment.actualDate ?? payment.dueDate} scheduledDate={payment.dueDate} />
            </p>
          ) : null}
        </div>
        {payment ? (
          <Badge
            variant="outline"
            className={payment.isPaid
              ? "border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              : "border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"}
          >
            {loanPaymentStatus(payment, today)}
          </Badge>
        ) : null}
      </div>
      {payment ? (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <LoanMetric label="원금" value={payment.principalAmount} />
            <LoanMetric label="이자" value={payment.interestAmount} />
            <LoanMetric label="합계" value={payment.totalAmount} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {payment.actualDate
              ? `${formatPaymentDate(payment.actualDate)} 실제 거래 ${formatCurrency(payment.totalAmount)}가 연결되었습니다.`
              : payment.paymentBasis === "schedule"
                ? payment.isPaid
                  ? "납입일을 기준으로 자동 반영했습니다. 다른 계좌에서 납입해도 거래 연결은 필요하지 않습니다."
                  : "납입일에 일정 기준으로 자동 반영됩니다."
                : payment.isPaid ? "직접 입력한 납입 회차를 기준으로 확인했습니다." : "직접 입력한 납입 회차에 포함되지 않았습니다."}
            {" 원금·이자 배분은 입력한 대출 조건에 따른 추정치입니다."}
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          대출 기간 또는 종료일 기준으로 이번 달 납입 내역이 없습니다.
        </p>
      )}
    </div>
  );
}

function loanPaymentStatus(payment: LoanMonthlyPayment, today: string) {
  if (payment.isPaid) return payment.paymentBasis === "schedule" ? "납입 반영(일정 기준)" : "납입 확인";
  return payment.dueDate <= today ? "납입 확인 필요" : "납입 예정";
}

function formatRate(rate: number) {
  return `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 3 }).format(rate)}%`;
}

function formatRepaymentRate(rate: number | null) {
  if (rate === null) return "계산 불가";
  return `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(rate * 100)}%`;
}

function formatPaymentDate(date: string) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일`;
}

function compareRecurringEntries(left: LedgerEntry, right: LedgerEntry) {
  const dayDifference = getRecurringOccurrenceDay(left) - getRecurringOccurrenceDay(right);
  if (dayDifference !== 0) return dayDifference;

  const titleDifference = left.title.localeCompare(right.title, "ko");
  return titleDifference || left.id.localeCompare(right.id);
}

function getRecurringOccurrenceDay(entry: LedgerEntry) {
  if (entry.repeat === "daily") return 0;
  return Math.max(1, entry.occurrenceDay ?? Number(entry.date.slice(8, 10)));
}

function RecurringMetric({ kind, value }: { kind: "income" | "expense"; value: number }) {
  const isIncome = kind === "income";
  const label = `고정 ${isIncome ? "수입" : "지출"}`;
  return (
    <div role="group" aria-label={`${label} 합계`} className="rounded-lg bg-muted p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 font-semibold tabular-nums ${isIncome ? "text-emerald-700 dark:text-emerald-300" : "text-orange-700 dark:text-orange-300"}`}>
        <span aria-hidden="true">{isIncome ? "+" : "−"}</span>
        {formatCurrency(value)}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">활성 항목 합계</p>
    </div>
  );
}

type LoanPlanItem = {
  id: string;
  title: string;
  date: string;
  contractualDate?: string;
  scheduledDate?: string;
  kind: "regular" | "prepayment";
  principalAmount: number;
  interestAmount: number;
  feeAmount: number;
  actual?: boolean;
};

type LoanPlanMetricKind = "total" | "principal" | "interest" | "costs";

function loanPlanItemAmount(item: LoanPlanItem, metric: LoanPlanMetricKind) {
  if (metric === "principal") return item.principalAmount;
  if (metric === "interest") return item.interestAmount;
  if (metric === "costs") return item.interestAmount + item.feeAmount;
  return item.principalAmount + item.interestAmount + item.feeAmount;
}

function LoanPlanMetric({ label, value, metric, items }: {
  label: string;
  value: number;
  metric: LoanPlanMetricKind;
  items: LoanPlanItem[];
}) {
  return (
    <Dialog>
      <LoanMetric label={label} value={value} action={
        <DialogTrigger asChild>
          <Button type="button" variant="ghost" size="xs" aria-label={`${label} 자세히보기`}>자세히보기</Button>
        </DialogTrigger>
      } />
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto sm:max-w-lg">
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle className="leading-snug [overflow-wrap:anywhere]">{label} 상세</DialogTitle>
          <DialogDescription>
            이 합계에 포함된 대출별 금액입니다. 정기 납입의 원금·이자 배분은 입력한 대출 조건에 따른 추정치이며, 실제 거래를 연결해도 동일합니다. 중도상환은 기록한 금액입니다.
          </DialogDescription>
        </DialogHeader>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">이번 달 합계에 포함된 납입 내역이 없습니다.</p>
        ) : (
          <div className="min-w-0 space-y-4">
            {(["regular", "prepayment"] as const).map((kind) => {
              const groupedItems = items.filter((item) => item.kind === kind);
              if (groupedItems.length === 0) return null;
              return (
                <section key={kind} className="min-w-0 space-y-2" aria-label={kind === "regular" ? "정기 납입" : "중도상환"}>
                  <h3 className="text-xs font-medium text-muted-foreground">{kind === "regular" ? "정기 납입" : "중도상환"}</h3>
                  {groupedItems.map((item) => (
                    <div key={item.id} role="group" aria-label={`${item.title} ${item.date}`} className="min-w-0 rounded-lg border p-3">
                      <p className="font-medium [overflow-wrap:anywhere]">{item.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{formatPaymentDate(item.date)}{item.actual ? " · 실제 거래 연결" : ""}</p>
                      <LedgerLoanDateNote contractualDate={item.contractualDate} paymentDate={item.date} scheduledDate={item.scheduledDate} />
                      <p className="mt-2 break-all font-semibold tabular-nums" aria-label="포함 금액">{formatCurrency(loanPlanItemAmount(item, metric))}</p>
                      {metric === "total" || metric === "costs" ? (
                        <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {metric === "total" ? <LoanPlanAmount label="원금" value={item.principalAmount} /> : null}
                          <LoanPlanAmount label="이자" value={item.interestAmount} />
                          {kind === "prepayment" ? <LoanPlanAmount label="수수료" value={item.feeAmount} /> : null}
                        </dl>
                      ) : null}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        )}
        <div className="min-w-0 border-t pt-3" role="group" aria-label="상세 합계">
          <p className="text-xs text-muted-foreground">합계</p>
          <p className="mt-1 break-all font-semibold tabular-nums">{formatCurrency(value)}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LoanPlanAmount({ label, value }: { label: string; value: number }) {
  return <div className="flex flex-wrap justify-between gap-x-3 gap-y-1"><dt>{label}</dt><dd className="min-w-0 break-all tabular-nums">{formatCurrency(value)}</dd></div>;
}

function LoanMetric({ label, value, action }: { label: string; value: number; action?: ReactNode }) {
  return <div role="group" aria-label={label} className="flex min-w-0 flex-col rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-all font-semibold tabular-nums">{formatCurrency(value)}</p>{action ? <div className="mt-auto flex justify-end pt-2">{action}</div> : null}</div>;
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
