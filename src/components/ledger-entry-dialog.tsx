"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  AGGREGATION_STATUS_LABELS,
  CATEGORIES,
  DEFAULT_CARD_PAYMENT_DAY,
  PAYMENT_METHOD_LABELS,
  getRawOccurrences,
  getEntryAggregationStatus,
  getEntryCreditCard,
  getEntryPaymentMethod,
  type CreditCard,
  type LedgerEntry,
} from "@/modules/ledger/domain";

type LedgerEntryDialogProps = {
  entry?: LedgerEntry;
  occurrenceDate?: string;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultCadence?: LedgerEntry["cadence"];
  defaultRepeat?: LedgerEntry["repeat"];
  fixedMode?: boolean;
  creditCards?: CreditCard[];
};

export function LedgerEntryDialog({
  entry,
  occurrenceDate,
  trigger,
  open: controlledOpen,
  onOpenChange,
  defaultCadence = "variable",
  defaultRepeat = "none",
  fixedMode = false,
  creditCards = [],
}: LedgerEntryDialogProps = {}) {
  const isRecurringEdit = Boolean(entry && entry.repeat !== "none" && !entry.loan && !entry.installment);
  const defaultOccurrence = occurrenceDate ?? (entry ? getRawOccurrences([entry], getToday(), `${Number(getToday().slice(0, 4)) + 1}-12-31`)[0]?.occurrenceDate ?? entry.date : getToday());
  const [changeScope, setChangeScope] = useState<"once" | "future">(occurrenceDate ? "once" : "future");
  const [changeDate, setChangeDate] = useState(defaultOccurrence);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [cadence, setCadence] = useState<LedgerEntry["cadence"]>(fixedMode ? "fixed" : entry?.cadence ?? defaultCadence);
  const [repeat, setRepeat] = useState<LedgerEntry["repeat"]>(fixedMode ? entry?.repeat ?? "monthly" : entry?.repeat ?? defaultRepeat);
  const [paymentMethod, setPaymentMethod] = useState(
    entry ? getEntryPaymentMethod(entry) : "credit-card",
  );
  const [creditCard, setCreditCard] = useState<CreditCard | null>(
    entry ? getEntryCreditCard(entry, creditCards) ?? null : creditCards[0] ?? null,
  );
  const [settled, setSettled] = useState(entry?.settled ?? false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const isFixed = fixedMode || cadence === "fixed";
  const entityLabel = fixedMode ? "고정 항목" : "원장 항목";
  const selectedCreditCard = paymentMethod === "credit-card"
    ? creditCards.find((card) => card.id === creditCard?.id) ?? creditCard
    : undefined;

  function handleOpenChange(nextOpen: boolean) {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    if (nextOpen) {
      setChangeScope(occurrenceDate ? "once" : "future");
      setChangeDate(defaultOccurrence);
      setCadence(fixedMode ? "fixed" : entry?.cadence ?? defaultCadence);
      setRepeat(fixedMode ? entry?.repeat ?? "monthly" : entry?.repeat ?? defaultRepeat);
      setPaymentMethod(entry ? getEntryPaymentMethod(entry) : "credit-card");
      setCreditCard(entry ? getEntryCreditCard(entry, creditCards) ?? null : creditCards[0] ?? null);
      setSettled(entry?.settled ?? false);
    }
    onOpenChange?.(nextOpen);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const totalAmount = Number(data.get("installmentTotalAmount"));
    const totalMonths = Number(data.get("installmentTotalMonths"));
    const endDate = data.get("endDate") || null;
    const payload = {
      title: data.get("title"),
      amount: Number(data.get("amount")),
      kind: data.get("kind"),
      cadence: fixedMode ? "fixed" : cadence,
      category: data.get("category"),
      date: data.get("date"),
      repeat,
      occurrenceDay: data.get("occurrenceDay") ? Number(data.get("occurrenceDay")) : null,
      ...(isFixed
        ? entry?.cadence === "fixed" ? {} : { endDate: null }
        : { endDate }),
      account: selectedCreditCard?.name ?? data.get("account"),
      memo: data.get("memo") || null,
      settled: isFixed ? false : settled,
      paymentMethod,
      cardPaymentDay:
        paymentMethod === "credit-card"
          ? selectedCreditCard
            ? null
            : Number(data.get("cardPaymentDay") || DEFAULT_CARD_PAYMENT_DAY)
          : null,
      creditCardId: selectedCreditCard?.id ?? null,
      aggregationStatus: data.get("aggregationStatus"),
      ...(entry
        ? {}
        : {
            source: "manual",
          }),
      installment:
        !isFixed && totalAmount > 0 && totalMonths > 1
          ? { totalAmount, totalMonths }
          : null,
    };

    startTransition(async () => {
      const errorMessage = entry ? `${entityLabel}을 수정하지 못했습니다.` : `${entityLabel}을 추가하지 못했습니다.`;
      try {
        await requestJson(isRecurringEdit ? "/api/v1/ledger/recurring" : entry ? `/api/v1/ledger/${entry.id}` : "/api/v1/ledger", {
          method: entry ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(isRecurringEdit ? { entryId: entry!.id, occurrenceDate: changeDate, scope: changeScope, action: "update", patch: payload } : payload),
        }, errorMessage);
        toast.success(entry ? `${entityLabel}을 수정했습니다.` : `${entityLabel}을 추가했습니다.`);
        if (!entry) form.reset();
        handleOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, errorMessage));
      }
    });
  }

  function skipOccurrence() {
    if (!entry) return;
    startTransition(async () => {
      try {
        await requestJson("/api/v1/ledger/recurring", {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ entryId: entry.id, occurrenceDate: changeDate, scope: changeScope, action: "skip" }),
        }, "반복 회차를 건너뛰지 못했습니다.");
        toast.success(changeScope === "once" ? "이번 회차를 건너뛰었습니다." : "선택한 회차부터 예정을 종료했습니다.");
        handleOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "반복 회차를 건너뛰지 못했습니다."));
      }
    });
  }

  function deleteEntry() {
    if (!entry) return;
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/ledger/${entry.id}`,
          { method: "DELETE" },
          `${entityLabel}을 삭제하지 못했습니다.`,
        );
        toast.success(`${entityLabel}을 삭제했습니다.`);
        handleOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, `${entityLabel}을 삭제하지 못했습니다.`));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger !== null && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button>
              <Plus />{entityLabel}
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent preventOutsideDismiss className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{entry ? `${entityLabel} 수정` : `${entityLabel} 추가`}</DialogTitle>
            <DialogDescription>
              {fixedMode
                ? "매월 반복되는 수입·지출과 실제 현금 반영 방식을 저장합니다."
                : "반복·집계·할부 정보를 포함해 원 단위로 저장합니다."}
            </DialogDescription>
          </DialogHeader>

          {isRecurringEdit && <section className="space-y-3 rounded-lg border bg-muted/30 p-3">
            <div className="grid gap-3 sm:grid-cols-2"><Field label="변경할 회차" id="recurring-change-date"><DatePicker id="recurring-change-date" value={changeDate} onValueChange={setChangeDate} required /></Field><Field label="변경 범위" id="recurring-change-scope"><Select value={changeScope} onValueChange={(value) => setChangeScope(value as "once" | "future")}><SelectTrigger id="recurring-change-scope" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="once">이번 회차만</SelectItem><SelectItem value="future">이 회차 이후부터</SelectItem></SelectContent></Select></Field></div>
            <p className="text-xs text-muted-foreground">실제 발생일을 선택하세요. 선택한 회차 이전의 금액과 일정은 그대로 보존됩니다.</p>
            <Button type="button" variant="outline" disabled={pending} onClick={skipOccurrence}>{changeScope === "once" ? "이번 회차 건너뛰기" : "이후 회차 건너뛰기"}</Button>
          </section>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="구분" id="entry-kind">
              <Select name="kind" disabled={isRecurringEdit} defaultValue={entry?.kind ?? "expense"}>
                <SelectTrigger id="entry-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="expense">지출</SelectItem><SelectItem value="income">수입</SelectItem></SelectContent>
              </Select>
            </Field>
            {!fixedMode && <Field label="고정/변동" id="entry-cadence">
              <Select
                name="cadence"
                disabled={isRecurringEdit}
                value={cadence}
                onValueChange={(value) => setCadence(value as LedgerEntry["cadence"])}
              >
                <SelectTrigger id="entry-cadence" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="variable">변동</SelectItem><SelectItem value="fixed">고정</SelectItem></SelectContent>
              </Select>
            </Field>}
          </div>
          <Field label="항목명" id="entry-title">
            <Input id="entry-title" name="title" required maxLength={200} autoFocus defaultValue={entry?.title} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="금액" id="entry-amount">
              <Input id="entry-amount" name="amount" type="number" min="0" max="2147483647" step="1" required readOnly={entry?.loan?.repaymentMethod === "equal-principal"} defaultValue={entry?.amount} />
              {entry?.loan?.repaymentMethod === "equal-principal" && <p className="text-xs text-muted-foreground">원금균등상환은 회차별 자동 계산입니다. 대출 화면에서 원금·금리·기간을 수정해주세요.</p>}
            </Field>
            <Field label="시작/거래일" id="entry-date"><DatePicker key={isRecurringEdit ? changeDate : "entry"} id="entry-date" name="date" defaultValue={isRecurringEdit ? changeDate : entry?.date ?? getToday()} required /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="분류" id="entry-category">
              <Select name="category" defaultValue={entry?.category ?? "기타"}>
                <SelectTrigger id="entry-category" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="집계" id="entry-aggregation">
              <Select name="aggregationStatus" defaultValue={entry ? getEntryAggregationStatus(entry) : "included"}>
                <SelectTrigger id="entry-aggregation" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(AGGREGATION_STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="반복" id="entry-repeat">
              <Select
                name="repeat"
                disabled={isRecurringEdit}
                value={repeat}
                onValueChange={(value) => setRepeat(value as LedgerEntry["repeat"])}
              >
                <SelectTrigger id="entry-repeat" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{!fixedMode && <SelectItem value="none">없음</SelectItem>}<SelectItem value="monthly">매월</SelectItem><SelectItem value="daily">매일</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="매월 발생일" id="entry-occurrence-day"><Input id="entry-occurrence-day" name="occurrenceDay" type="number" min="1" max="31" defaultValue={entry?.occurrenceDay ?? undefined} /></Field>
            <Field label="반복 종료일" id="entry-end-date">
              <DatePicker id="entry-end-date" name="endDate" defaultValue={entry?.endDate} disabled={isFixed} />
              {isFixed && <p className="text-xs leading-5 text-muted-foreground">고정 항목의 종료·재개는 고정 항목 화면에서 관리합니다.</p>}
            </Field>
          </div>
          <div className={`grid gap-3 ${paymentMethod === "credit-card" ? "" : "sm:grid-cols-2"}`}>
            <Field label="결제수단" id="entry-payment">
              <Select
                name="paymentMethod"
                value={paymentMethod}
                onValueChange={(value) => setPaymentMethod(value as typeof paymentMethod)}
              >
                <SelectTrigger id="entry-payment" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            {paymentMethod !== "credit-card" && (
              <Field label="계좌/수단" id="entry-account"><Input id="entry-account" name="account" required defaultValue={entry?.account} /></Field>
            )}
          </div>
          {paymentMethod === "credit-card" && (
            <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
              <Field label="등록 카드" id="entry-credit-card">
                <CreditCardSelect
                  id="entry-credit-card"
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
                  <Field label="카드명/수단" id="entry-account">
                    <Input id="entry-account" name="account" required defaultValue={entry?.account} />
                  </Field>
                  <Field label="카드 결제일" id="entry-card-payment-day">
                    <Input
                      id="entry-card-payment-day"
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
          {!fixedMode && (<div className="grid gap-3 sm:grid-cols-2">
            <Field label="할부 총액" id="entry-installment-total">
              <Input id="entry-installment-total" name="installmentTotalAmount" type="number" min="0" step="1" defaultValue={entry?.installment?.totalAmount} disabled={isFixed} />
              {isFixed && <p className="text-xs leading-5 text-muted-foreground">할부 정보는 변동 지출에만 적용할 수 있습니다.</p>}
            </Field>
            <Field label="할부 개월" id="entry-installment-months"><Input id="entry-installment-months" name="installmentTotalMonths" type="number" min="2" step="1" defaultValue={entry?.installment?.totalMonths} disabled={isFixed} /></Field>
          </div>)}
          <Field label="메모" id="entry-memo"><Textarea id="entry-memo" name="memo" maxLength={2000} defaultValue={entry?.memo ?? undefined} /></Field>
          {!fixedMode && <div className="rounded-lg border bg-muted/30 p-3">
            <label htmlFor="entry-settled" className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                id="entry-settled"
                checked={isFixed ? false : settled}
                disabled={isFixed}
                aria-describedby="entry-settled-help"
                onCheckedChange={(value) => setSettled(value === true)}
              />
              정산 완료
            </label>
            <p id="entry-settled-help" className="mt-1.5 pl-6 text-xs leading-5 text-muted-foreground">
              {isFixed
                ? "고정 항목은 예정 회차를 만드는 템플릿이므로 정산 완료를 미리 표시하지 않습니다."
                : "계좌·카드에서 실제 입출금이 확인된 거래만 체크합니다. 집계 포함 여부와는 별개입니다."}
            </p>
          </div>}

          <DialogFooter className="items-center sm:justify-between">
            {entry ? (
              <AlertDialog>
                <AlertDialogTrigger asChild><Button type="button" variant="destructive"><Trash2 />삭제</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>{entityLabel}을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>반복 항목이면 과거와 미래 발생 내역이 모두 사라집니다.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={deleteEntry}>삭제</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : <span />}
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : entry ? <Pencil /> : <Plus />}{entry ? "수정" : "저장"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function getToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}
