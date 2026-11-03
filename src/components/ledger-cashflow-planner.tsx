"use client";

import { CalendarDays, CreditCard, Landmark, Loader2, Pencil, Plus, Trash2, TrendingUp, WalletCards } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type MouseEventHandler, type ReactNode } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { LedgerLoanDateNote } from "@/components/ledger-loan-date-note";
import { SearchableSelect } from "@/components/ui/searchable-select";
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
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  buildCashflowCalendarDays,
  buildCashflowProjection,
  type AvailableItem,
  type PlannedCashflowRow,
  normalizeAvailableItems,
} from "@/modules/ledger/cashflow";
import {
  CATEGORIES,
  getAccountingMonthKey,
  getEntryAggregationStatus,
  type LedgerEntry,
  type Category,
  DEFAULT_CARD_PAYMENT_DAY,
  formatCurrency,
  PAYMENT_METHOD_LABELS,
  type LedgerState,
} from "@/modules/ledger/domain";

type LedgerCashflowPlannerProps = {
  state: LedgerState;
  initialItems: AvailableItem[];
  today: string;
  defaultEndDate: string;
};

type AvailableResponse = { items: Parameters<typeof normalizeAvailableItems>[0]; entry?: LedgerEntry };
type ResolutionInput = { action: "cancel" } | { action: "link"; entryId: string } | { action: "convert"; category: Category; account: string; date: string; amount: number };

const CASHFLOW_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function LedgerCashflowPlanner({
  state,
  initialItems,
  today,
  defaultEndDate,
}: LedgerCashflowPlannerProps) {
  const [items, setItems] = useState(initialItems);
  const [createdEntries, setCreatedEntries] = useState<LedgerEntry[]>([]);
  const [addingItem, setAddingItem] = useState(false);
  const [resolutionTarget, setResolutionTarget] = useState<AvailableItem | null>(null);
  const router = useRouter();
  const currentState = useMemo(() => ({ ...state, entries: [...state.entries, ...createdEntries.filter((entry) => !state.entries.some((saved) => saved.id === entry.id))] }), [state, createdEntries]);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(defaultEndDate < today ? today : defaultEndDate);
  const [openingBalance, setOpeningBalance] = useState(state.cashReserve);
  const savedOpeningBalanceRef = useRef(state.cashReserve);
  const [savingOpeningBalance, setSavingOpeningBalance] = useState(false);
  const [includeLedger, setIncludeLedger] = useState(true);
  const [includeVariable, setIncludeVariable] = useState(true);
  const [editingItem, setEditingItem] = useState<AvailableItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AvailableItem | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [pending, startTransition] = useTransition();

  const projection = useMemo(
    () => buildCashflowProjection({
      state: currentState,
      items,
      startDate,
      endDate,
      openingBalance,
      includeLedger,
      includeVariableEntries: includeVariable,
    }),
    [endDate, includeLedger, includeVariable, items, openingBalance, startDate, currentState],
  );
  const {
    rows,
    summary,
    startDate: normalizedStart,
    endDate: normalizedEnd,
    openingCardOutstanding,
  } = projection;
  const calendarDays = useMemo(
    () => buildCashflowCalendarDays(
      rows,
      normalizedStart,
      normalizedEnd,
      openingBalance,
      openingCardOutstanding,
      today,
    ),
    [normalizedEnd, normalizedStart, openingBalance, openingCardOutstanding, rows, today],
  );

  function persist(url: string, method: string, body: unknown, successMessage: string, onSuccess?: () => void) {
    startTransition(async () => {
      try {
        const payload = await requestJson<AvailableResponse>(url, {
          method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        }, "가용현금 항목을 저장하지 못했습니다.");
        if (!payload.items) throw new Error("Missing available cash items");
        setItems(normalizeAvailableItems(payload.items, today));
        if (payload.entry) setCreatedEntries((current) => [...current.filter((entry) => entry.id !== payload.entry!.id), payload.entry!]);
        setEditingItem(null);
        setAddingItem(false);
        onSuccess?.();
        toast.success(successMessage);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "가용현금 항목을 저장하지 못했습니다."));
      }
    });
  }

  function saveItem(item: AvailableItem) {
    const exists = items.some((current) => current.id === item.id);
    persist(exists ? `/api/v1/ledger/available/${encodeURIComponent(item.id)}` : "/api/v1/ledger/available", exists ? "PUT" : "POST", item, exists ? "예정 항목을 수정했습니다." : "예정 항목을 추가했습니다.");
  }

  function resolveItem(item: AvailableItem, input: ResolutionInput) {
    persist(`/api/v1/ledger/available/${encodeURIComponent(item.id)}`, "PATCH", input, input.action === "cancel" ? "계획을 취소했습니다." : "실제 거래로 반영했습니다. 예정 금액은 중복 집계하지 않습니다.", () => { setResolutionTarget(null); setDeleteTarget(null); });
  }

  async function persistOpeningBalance() {
    const nextBalance = Math.max(0, Math.round(openingBalance));
    setOpeningBalance(nextBalance);
    if (nextBalance === savedOpeningBalanceRef.current || savingOpeningBalance) return;

    setSavingOpeningBalance(true);
    try {
      const payload = await requestJson<{ cashReserve?: number }>(
        "/api/v1/ledger/settings",
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ cashReserve: nextBalance }),
        },
        "기초 현금을 저장하지 못했습니다.",
      );
      if (typeof payload.cashReserve !== "number") throw new Error("Missing cash reserve");
      savedOpeningBalanceRef.current = payload.cashReserve;
      setOpeningBalance(payload.cashReserve);
      toast.success("기초 현금을 저장했습니다.");
    } catch (error) {
      toast.error(getClientRequestMessage(error, "기초 현금을 저장하지 못했습니다."));
    } finally {
      setSavingOpeningBalance(false);
    }
  }

  function removeItem(itemId: string, trigger: HTMLButtonElement) {
    const item = items.find((candidate) => candidate.id === itemId);
    if (item) {
      deleteTriggerRef.current = trigger;
      setDeleteTarget(item);
    }
  }

  function closeDeleteConfirmation() {
    setDeleteTarget(null);
    requestAnimationFrame(() => deleteTriggerRef.current?.focus());
  }

  function confirmRemoveItem() {
    if (!deleteTarget) return;
    resolveItem(deleteTarget, { action: "cancel" });
  }

  return (
    <>
      <PageHeader
        eyebrow="가계 · 현금흐름"
        title="가용현금"
        description="현금성 항목은 발생일에, 카드 항목은 결제일에 반영해 날짜별 보유현금과 가용현금을 계산합니다."
        guide={pageGuides.ledgerCashflow}
        actions={<><Button variant="outline" asChild><IntentPrefetchLink href="/ledger/cashflow/scenarios">시나리오 비교</IntentPrefetchLink></Button><Button disabled={pending} onClick={() => setAddingItem(true)}><Plus />예정 항목</Button></>}
      />
      <Card className="mb-4">
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="시작일" id="cashflow-start"><DatePicker id="cashflow-start" value={startDate} onValueChange={setStartDate} required /></Field>
          <Field label="종료일" id="cashflow-end"><DatePicker id="cashflow-end" value={endDate} onValueChange={setEndDate} required /></Field>
          <Field label="기초 현금" id="cashflow-opening"><Input id="cashflow-opening" type="number" min="0" step="1" value={openingBalance} disabled={savingOpeningBalance} onChange={(event) => setOpeningBalance(Number(event.target.value))} onBlur={() => void persistOpeningBalance()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></Field>
          <label className="flex items-end gap-2 pb-1 text-sm"><Checkbox checked={includeLedger} onCheckedChange={(value) => setIncludeLedger(value === true)} />원장 일정 포함</label>
          <label className="flex items-end gap-2 pb-1 text-sm"><Checkbox checked={includeVariable} disabled={!includeLedger} onCheckedChange={(value) => setIncludeVariable(value === true)} />1회·변동 포함</label>
        </CardContent>
      </Card>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryMetric icon={Landmark} label="최종 보유현금" value={summary.finalCashBalance} />
        <SummaryMetric icon={WalletCards} label="최종 가용현금" value={summary.finalAvailableBalance} detail={`미결제 카드 ${formatCurrency(summary.finalCardOutstanding)}`} />
        <SummaryMetric icon={TrendingUp} label="최저 보유현금" value={summary.minimumCashBalance} detail={summary.minimumCashDate ?? "기간 시작"} />
        <SummaryMetric icon={CreditCard} label="카드 결제 예정" value={summary.cardPayment} />
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>잔액 달력</CardTitle>
            <CardDescription>
              보유현금은 카드 결제일에 감소하고, 가용현금은 카드 사용일부터 미리 확보할 금액을 반영합니다. · 최대 366일
              <span className="sm:hidden"> · 좌우로 밀어 전체 요일 확인</span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              data-cashflow-calendar-scroll
              role="region"
              aria-label="날짜별 보유현금과 가용현금 달력"
              tabIndex={0}
              className="overflow-x-auto pb-2"
            >
              <div className="min-w-[49rem]">
                <div className="mb-2 grid grid-cols-7 text-center text-xs font-medium text-muted-foreground">
                  {CASHFLOW_WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.map((day) => day.isPadding ? (
                    <div key={day.key} className="min-h-20" />
                  ) : (
                    // Filled tiles instead of bordered boxes inside the card; only today gets an ink edge.
                    <div
                      key={day.key}
                      data-cashflow-calendar-cell
                      aria-current={day.isToday ? "date" : undefined}
                      className={`min-h-20 rounded-lg bg-muted/50 p-2.5 ${day.isToday ? "ring-1 ring-foreground ring-inset" : ""}`}
                    >
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{day.day}</span>
                        {day.rowCount > 0 && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">{day.rowCount}</Badge>}
                      </div>
                      <div className="mt-3 space-y-1">
                        <p
                          data-cashflow-calendar-balance
                          aria-label={`${day.key} 보유현금 ${formatCurrency(day.cashBalance)}`}
                          className={`flex items-baseline justify-between gap-1 whitespace-nowrap text-sm font-medium tabular-nums ${day.cashBalance < 0 ? "text-destructive" : "text-foreground"}`}
                        >
                          <span className="text-[10px] font-normal text-muted-foreground">보유</span>
                          <span>{formatCurrency(day.cashBalance)}</span>
                        </p>
                        <p
                          aria-label={`${day.key} 가용현금 ${formatCurrency(day.availableBalance)}`}
                          className={`flex items-baseline justify-between gap-1 whitespace-nowrap text-xs tabular-nums ${day.availableBalance < 0 ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          <span className="text-[10px]">가용</span>
                          <span>{formatCurrency(day.availableBalance)}</span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>계산표</CardTitle><CardDescription>{rows.length}개 현금 흐름 · 현금성 지출 {formatCurrency(summary.cashExpense)} · 카드 사용 {formatCurrency(summary.cardExpense)}</CardDescription></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>반영일</TableHead><TableHead>항목</TableHead><TableHead>구분</TableHead><TableHead>수단</TableHead><TableHead className="text-right">금액</TableHead><TableHead className="text-right">보유현금</TableHead><TableHead className="text-right">가용현금</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={8} className="h-32 text-center text-muted-foreground">계산할 예정 항목이 없습니다.</TableCell></TableRow> : rows.map((row) => <CashflowTableRow key={row.id} row={row} pending={pending} onResolve={() => { const item = items.find((candidate) => candidate.id === row.sourceId); if (item) setResolutionTarget(item); }} onEdit={() => { const item = items.find((candidate) => candidate.id === row.sourceId); if (item) setEditingItem(item); }} onDelete={(event) => removeItem(row.sourceId, event.currentTarget)} />)}</TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {items.some((item) => item.status === "linked" || item.status === "cancelled") && <Card className="mt-4"><CardHeader><CardTitle>예정 처리 이력</CardTitle><CardDescription>연결·전환·취소한 예정은 계산에서 제외됩니다. 연결한 실제 거래를 삭제하면 원래 예정으로 돌아갑니다.</CardDescription></CardHeader><CardContent className="divide-y">{items.filter((item) => item.status === "linked" || item.status === "cancelled").map((item) => {
        const entry = currentState.entries.find((candidate) => candidate.id === item.linkedEntryId);
        return <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.date} · 예정 {formatCurrency(item.amount)}</p></div>{entry ? <Button size="content" variant="outline" className="max-w-full text-left text-[0.8rem]" asChild><IntentPrefetchLink href={`/ledger?month=${getAccountingMonthKey(entry.date)}`}>연결 거래 · {entry.title} · {formatCurrency(entry.amount)}</IntentPrefetchLink></Button> : <Badge variant="outline">{item.status === "cancelled" ? "계획 취소" : "거래 연결"}</Badge>}</div>;
      })}</CardContent></Card>}
      {addingItem && <AvailableItemDialog creditCards={state.creditCards} today={today} open onOpenChange={setAddingItem} onSave={saveItem} pending={pending} />}
      {resolutionTarget && <AvailableResolutionDialog item={resolutionTarget} entries={currentState.entries} items={items} pending={pending} onOpenChange={(open) => !open && setResolutionTarget(null)} onResolve={(input) => resolveItem(resolutionTarget, input)} />}
      {editingItem && <AvailableItemDialog creditCards={state.creditCards} today={today} item={editingItem} open onOpenChange={(next) => !next && setEditingItem(null)} onSave={saveItem} onDelete={(event) => removeItem(editingItem.id, event.currentTarget)} pending={pending} />}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !pending) closeDeleteConfirmation(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTarget?.name} 계획을 취소할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              예정 처리 이력에 보관하고 가용현금 계산에서 제외합니다. 원장의 실제 거래에는 영향을 주지 않습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                confirmRemoveItem();
              }}
            >
              {pending ? <><Loader2 className="animate-spin" />처리 중</> : "계획 취소"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function AvailableItemDialog({ creditCards, today, item, trigger, open, onOpenChange, onSave, onDelete, pending }: { creditCards: LedgerState["creditCards"]; today: string; item?: AvailableItem; trigger?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; onSave: (item: AvailableItem) => void; onDelete?: MouseEventHandler<HTMLButtonElement>; pending: boolean }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<AvailableItem["paymentMethod"]>(
    item?.paymentMethod ?? "cash",
  );
  const [creditCard, setCreditCard] = useState<LedgerState["creditCards"][number] | null>(
    item ? creditCards.find((card) => card.id === item.creditCardId) ?? null : creditCards[0] ?? null,
  );
  const selectedCreditCard = paymentMethod === "credit-card"
    ? creditCards.find((card) => card.id === creditCard?.id) ?? creditCard
    : undefined;
  const controlled = open !== undefined;
  const actualOpen = controlled ? open : internalOpen;
  function setOpen(next: boolean) {
    if (!controlled) setInternalOpen(next);
    if (next) {
      setPaymentMethod(item?.paymentMethod ?? "cash");
      setCreditCard(item ? creditCards.find((card) => card.id === item.creditCardId) ?? null : creditCards[0] ?? null);
    }
    onOpenChange?.(next);
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({
      id: item?.id ?? `available-${crypto.randomUUID()}`,
      date: String(data.get("date")),
      name: String(data.get("name")).trim(),
      amount: Math.round(Number(data.get("amount"))),
      kind: data.get("kind") === "income" ? "income" : "expense",
      paymentMethod,
      cardPaymentDay:
        paymentMethod === "credit-card"
          ? selectedCreditCard
            ? null
            : Number(data.get("cardPaymentDay") || DEFAULT_CARD_PAYMENT_DAY)
          : null,
      creditCardId: selectedCreditCard?.id ?? null,
      memo: String(data.get("memo") || "").trim() || undefined,
    });
    if (!controlled) setInternalOpen(false);
  }
  return (
    <Dialog open={actualOpen} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>{trigger ?? <Button><Plus />예정 항목</Button>}</DialogTrigger>
      )}
      <DialogContent preventOutsideDismiss>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{item ? "예정 항목 수정" : "예정 항목 추가"}</DialogTitle>
            <DialogDescription>
              현금·계좌는 발생일에, 신용카드는 지정한 결제일에 보유현금에서 반영됩니다.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="구분" id="available-kind">
              <Select name="kind" defaultValue={item?.kind ?? "expense"}>
                <SelectTrigger id="available-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="expense">지출</SelectItem><SelectItem value="income">수입</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="발생일" id="available-date">
              <DatePicker id="available-date" name="date" required defaultValue={item?.date ?? today} />
            </Field>
          </div>
          <Field label="항목명" id="available-name">
            <Input id="available-name" name="name" required maxLength={100} defaultValue={item?.name} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="금액" id="available-amount">
              <Input id="available-amount" name="amount" type="number" min="0" step="1" required defaultValue={item?.amount} />
            </Field>
            <Field label="수단" id="available-payment">
              <Select
                name="paymentMethod"
                value={paymentMethod}
                onValueChange={(value) => setPaymentMethod(value as AvailableItem["paymentMethod"])}
              >
                <SelectTrigger id="available-payment" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          {paymentMethod === "credit-card" && (
            <div className="space-y-3 rounded-xl bg-muted/50 p-3">
              <Field label="등록 카드" id="available-credit-card">
                <CreditCardSelect
                  id="available-credit-card"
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
                <Field label="카드 결제일" id="available-card-payment-day">
                  <Input
                    id="available-card-payment-day"
                    name="cardPaymentDay"
                    type="number"
                    min="1"
                    max="31"
                    required
                    defaultValue={item?.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY}
                  />
                </Field>
              )}
            </div>
          )}
          <Field label="메모" id="available-memo">
            <Textarea id="available-memo" name="memo" maxLength={200} defaultValue={item?.memo} />
          </Field>
          <DialogFooter className="sm:justify-between">
            {item && onDelete ? <Button type="button" variant="destructive" onClick={onDelete}><Trash2 />계획 취소</Button> : <span />}
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : item ? <Pencil /> : <Plus />}{item ? "수정" : "추가"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CashflowTableRow({ row, onEdit, onDelete, onResolve, pending }: { row: PlannedCashflowRow; pending: boolean; onEdit: () => void; onDelete: MouseEventHandler<HTMLButtonElement>; onResolve: () => void }) {
  const cardSchedule = row.paymentMethod === "credit-card"
    ? row.creditCardName && row.cardStatementClosingDay
      ? `${row.creditCardName} · 마감 ${row.cardStatementClosingDay}일 · 결제 ${row.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY}일`
      : `직접 설정 · 결제 ${row.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY}일`
    : null;
  return <TableRow><TableCell>{row.date}{row.eventType === "transaction" ? <LedgerLoanDateNote contractualDate={row.contractualDate} paymentDate={row.date} scheduledDate={row.scheduledDate} /> : null}</TableCell><TableCell><p className="max-w-52 truncate font-medium">{row.name}</p><p className="max-w-52 truncate text-xs text-muted-foreground">{row.detail}</p></TableCell><TableCell><div className="flex flex-wrap gap-1"><Badge variant="outline">{row.sourceLabel}</Badge><Badge variant="secondary">{row.eventLabel}</Badge></div></TableCell><TableCell><p>{PAYMENT_METHOD_LABELS[row.paymentMethod]}</p>{cardSchedule ? <p className="mt-0.5 max-w-48 text-xs text-muted-foreground">{cardSchedule}</p> : null}</TableCell><TableCell className={`text-right tabular-nums ${row.displayImpact < 0 ? "text-destructive" : "text-emerald-600"}`}>{row.displayImpact > 0 ? "+" : ""}{formatCurrency(row.displayImpact)}</TableCell><TableCell className={`text-right font-medium tabular-nums ${row.runningCashBalance < 0 ? "text-destructive" : ""}`}>{formatCurrency(row.runningCashBalance)}</TableCell><TableCell className={`text-right font-medium tabular-nums ${row.runningAvailableBalance < 0 ? "text-destructive" : ""}`}>{formatCurrency(row.runningAvailableBalance)}</TableCell><TableCell>{row.source === "manual" && <div className="flex items-center"><Button variant="outline" size="sm" disabled={pending} onClick={onResolve} aria-label={`${row.name} 실제 거래 처리`}>거래 처리</Button><Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`${row.name} 수정`} onClick={onEdit}><Pencil /></Button><Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`${row.name} 계획 취소`} onClick={onDelete}><Trash2 /></Button></div>}</TableCell></TableRow>;
}

function SummaryMetric({ icon: Icon, label, value, detail }: { icon: typeof CalendarDays; label: string; value: number; detail?: string }) {
  return <Card data-summary-metric={label}><CardContent className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 break-words text-lg font-semibold tabular-nums ${value < 0 ? "text-destructive" : ""}`}>{formatCurrency(value)}</p>{detail ? <p className="mt-1 text-[11px] text-muted-foreground">{detail}</p> : null}</div><Icon className="size-5 shrink-0 text-muted-foreground" /></CardContent></Card>;
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function AvailableResolutionDialog({ item, entries, items, pending, onOpenChange, onResolve }: { item: AvailableItem; entries: LedgerEntry[]; items: AvailableItem[]; pending: boolean; onOpenChange: (open: boolean) => void; onResolve: (input: ResolutionInput) => void }) {
  const [action, setAction] = useState<"link" | "convert">("link");
  const [entryId, setEntryId] = useState("");
  const linkedIds = new Set(items.filter((planned) => planned.status === "linked").map((planned) => planned.linkedEntryId));
  const candidates = entries.filter((entry) => entry.repeat === "none" && !entry.loan && entry.settled && entry.kind === item.kind && getEntryAggregationStatus(entry) === "included" && !linkedIds.has(entry.id));
  const actual = candidates.find((entry) => entry.id === entryId);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (action === "link") {
      if (actual) onResolve({ action, entryId: actual.id });
    } else {
      onResolve({ action, category: String(data.get("category")) as Category, account: String(data.get("account")), date: String(data.get("date")), amount: Number(data.get("amount")) });
    }
  }
  return <Dialog open onOpenChange={onOpenChange}><DialogContent preventOutsideDismiss><form onSubmit={submit} className="space-y-4"><DialogHeader><DialogTitle>{item.name} 실제 거래 처리</DialogTitle><DialogDescription>예정 {formatCurrency(item.amount)}을 계산에서 빼고 실제 거래의 금액·날짜를 한 번 반영합니다.</DialogDescription></DialogHeader>
    <Field label="처리 방식" id="available-resolution-action"><Select value={action} onValueChange={(value) => setAction(value as typeof action)}><SelectTrigger id="available-resolution-action" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="link">기존 실제 거래에 연결</SelectItem><SelectItem value="convert">새 실제 거래로 전환</SelectItem></SelectContent></Select></Field>
    {action === "link" ? <><Field label="실제 거래" id="available-resolution-entry"><SearchableSelect id="available-resolution-entry" value={entryId} onValueChange={setEntryId} options={candidates.map((entry) => ({ value: entry.id, label: `${entry.date} · ${entry.title} · ${formatCurrency(entry.amount)}`, keywords: [entry.account, entry.memo ?? ""] }))} searchPlaceholder="항목·계좌·메모 검색" emptyMessage="연결할 정산 완료 거래가 없습니다." /></Field>{actual && <p className="text-sm text-muted-foreground">{actual.date} · 실제 {formatCurrency(actual.amount)} · 예정 대비 {formatCurrency(actual.amount - item.amount)}</p>}</> : <><div className="grid grid-cols-2 gap-3"><Field label="실제 거래일" id="available-convert-date"><DatePicker id="available-convert-date" name="date" defaultValue={item.date} required /></Field><Field label="실제 금액" id="available-convert-amount"><Input id="available-convert-amount" name="amount" type="number" min="0" max="2147483647" required defaultValue={item.amount} /></Field></div><Field label="거래 카테고리" id="available-convert-category"><Select name="category" defaultValue="기타"><SelectTrigger id="available-convert-category" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent></Select></Field><Field label="거래 계좌·수단" id="available-convert-account"><Input id="available-convert-account" name="account" required maxLength={200} defaultValue={PAYMENT_METHOD_LABELS[item.paymentMethod]} /></Field><p className="text-xs text-muted-foreground">실제 입출금이 확인된 거래로 원장에 저장합니다. 이미 가져온 거래가 있으면 연결을 선택하세요.</p></>}
    <DialogFooter><Button type="submit" disabled={pending || (action === "link" && !actual)}>{pending && <Loader2 className="animate-spin" />}{action === "link" ? "거래 연결 확정" : "거래 전환 확정"}</Button></DialogFooter>
  </form></DialogContent></Dialog>;
}
