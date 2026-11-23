"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ZodError } from "zod";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { addMonths, buildLoanSummary, formatCurrency, getLoanMonthlyPayment, LOAN_REPAYMENT_METHOD_LABELS, type LedgerEntry, type LoanRepaymentMethod } from "@/modules/ledger/domain";
import { prepareLoanPrepayment } from "@/modules/ledger/loan-prepayments";

export function LedgerLoanPrepaymentDialog({ entry, today }: { entry: LedgerEntry; today: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("partial");
  const [date, setDate] = useState(today);
  const [principal, setPrincipal] = useState("");
  const [interest, setInterest] = useState("0");
  const [fee, setFee] = useState("0");
  const [method, setMethod] = useState<LoanRepaymentMethod>(entry.loan?.repaymentMethod ?? entry.loan?.prepayments?.at(-1)?.repaymentMethod ?? "equal-payment");
  const [recordExpense, setRecordExpense] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);
  const router = useRouter();
  const balance = buildLoanSummary(entry, date)?.remainingPrincipal ?? 0;
  const principalAmount = mode === "full" ? balance : Number(principal);
  let validationMessage: string | null = null;
  let preview: { remaining: number; nextAmount: number | null } | null = null;
  if (principalAmount > 0) {
    try {
      const prepayment = prepareLoanPrepayment(entry, {
        id: "00000000-0000-4000-8000-000000000000", date, principalAmount,
        interestAmount: Number(interest), feeAmount: Number(fee), repaymentMethod: method, recordExpense,
      }, today);
      const updated = { ...entry, loan: { ...entry.loan!, prepayments: [...(entry.loan?.prepayments ?? []), prepayment] } };
      const nextMonth = addMonths(date.slice(0, 7), 1);
      const nextPayments = [date.slice(0, 7), nextMonth]
        .flatMap((month) => {
          const payment = getLoanMonthlyPayment(updated, month, date);
          return payment?.dueDate.startsWith(nextMonth) ? [payment] : [];
        });
      preview = {
        remaining: buildLoanSummary(updated, date)?.remainingPrincipal ?? 0,
        nextAmount: nextPayments.length ? nextPayments.reduce((sum, payment) => sum + payment.totalAmount, 0) : null,
      };
    } catch (failure) {
      validationMessage = failure instanceof ZodError ? failure.issues[0]?.message ?? "입력한 상환 정보를 확인해주세요." : failure instanceof Error ? failure.message : "입력한 상환 정보를 확인해주세요.";
    }
  }

  function resetRequest() {
    requestId.current = null;
    setError(null);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || validationMessage) return;
    requestId.current ??= crypto.randomUUID();
    const payload = { id: requestId.current, date, principalAmount, interestAmount: Number(interest), feeAmount: Number(fee), repaymentMethod: method, recordExpense };
    setError(null);
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/ledger/${entry.id}/prepayments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }, "중도상환을 저장하지 못했습니다.");
        toast.success("중도상환을 기록했습니다.");
        setOpen(false);
        router.refresh();
      } catch (failure) {
        setError(getClientRequestMessage(failure, "중도상환을 저장하지 못했습니다."));
      }
    });
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (pending) return;
    setOpen(next);
    if (next) { setMode("partial"); setDate(today); setPrincipal(""); setInterest("0"); setFee("0"); setRecordExpense(true); setMethod(entry.loan?.repaymentMethod ?? entry.loan?.prepayments?.at(-1)?.repaymentMethod ?? "equal-payment"); resetRequest(); }
  }}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={(buildLoanSummary(entry, today)?.remainingPrincipal ?? 0) <= 0 || entry.date > today}>중도상환</Button></DialogTrigger>
    <DialogContent preventOutsideDismiss showCloseButton={!pending} className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader><DialogTitle>중도상환 기록</DialogTitle><DialogDescription>{entry.title} · {mode === "full" ? "남은 원금을 모두 갚고 향후 납입을 종료합니다." : entry.loan?.loanKind === "credit-line" ? "한도대출의 사용 원금을 줄입니다." : "만기를 유지하고 남은 월 납입액을 줄입니다."}</DialogDescription></DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="prepayment-mode">상환 구분</Label><Select value={mode} disabled={pending} onValueChange={(value) => { setMode(value); resetRequest(); }}><SelectTrigger id="prepayment-mode" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="partial">일부 상환</SelectItem><SelectItem value="full">전액 상환</SelectItem></SelectContent></Select></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="prepayment-date">상환일</Label><DatePicker id="prepayment-date" value={date} todayValue={today} minValue={entry.loan?.prepayments?.at(-1)?.date ?? entry.date} required disabled={pending} onValueChange={(value) => { setDate(value); resetRequest(); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="prepayment-principal">상환 원금</Label><Input id="prepayment-principal" type="number" min="1" max={Math.max(1, balance)} step="1" required disabled={pending} readOnly={mode === "full"} value={mode === "full" ? balance : principal} onChange={(event) => { setPrincipal(event.target.value); resetRequest(); }} /><p className="text-xs text-muted-foreground">상환일 기준 남은 원금 {formatCurrency(balance)}</p></div>
          <div className="space-y-1.5"><Label htmlFor="prepayment-interest">정산 이자</Label><Input id="prepayment-interest" type="number" min="0" step="1" required disabled={pending} value={interest} onChange={(event) => { setInterest(event.target.value); resetRequest(); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="prepayment-fee">중도상환 수수료</Label><Input id="prepayment-fee" type="number" min="0" step="1" required disabled={pending} value={fee} onChange={(event) => { setFee(event.target.value); resetRequest(); }} /></div>
        </div>
        {entry.loan?.loanKind !== "credit-line" && !entry.loan?.repaymentMethod && mode === "partial" && <div className="space-y-1.5"><Label htmlFor="prepayment-method">향후 상환 방식</Label><Select value={method} disabled={pending} onValueChange={(value) => { setMethod(value as LoanRepaymentMethod); resetRequest(); }}><SelectTrigger id="prepayment-method" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(LOAN_REPAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">상환 방식이 없는 기존 대출입니다. 선택한 방식으로 남은 회차를 계산합니다.</p></div>}
        <div className="space-y-1.5"><div className="flex items-center gap-2"><Checkbox id="prepayment-record-expense" checked={recordExpense} disabled={pending} onCheckedChange={(value) => { setRecordExpense(value === true); resetRequest(); }} /><Label htmlFor="prepayment-record-expense">가계부 지출도 기록</Label></div><p className="text-xs text-muted-foreground">이미 은행 거래를 가져왔거나 직접 기록했다면 해제하세요. 원금 상환에는 그대로 반영됩니다.</p></div>
        <dl className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-3" aria-label="중도상환 미리보기" aria-live="polite">
          <PreviewAmount label="총 출금액" value={principalAmount + Number(interest) + Number(fee)} />
          <PreviewAmount label="상환 후 남은 원금" value={preview?.remaining ?? null} />
          <PreviewAmount label="다음 달 납입 예상" value={preview?.nextAmount ?? null} empty={preview ? "납입 없음" : "—"} />
        </dl>
        <div className="space-y-1 text-xs leading-5 text-muted-foreground"><p>정산 이자와 수수료는 금융기관의 실제 금액을 입력하세요. 같은 날 정기 납입이 있으면 정기 납입 후 원금에서 차감합니다.</p><p>{entry.loan?.loanKind === "credit-line" ? "한도대출의 월 이자는 자동 재계산하지 않습니다. 실제 이자는 금융기관에서 확인하세요." : "원금·이자 배분과 다음 납입액은 추정치입니다. 실제 청구액을 확인하세요."}</p><p>확인한 납입 회차를 직접 입력했다면 상환일까지의 회차와 일치하도록 대출 수정에서 먼저 정정하세요.</p></div>
        {(error || validationMessage) && <p role="alert" className="text-sm text-destructive">{error ?? validationMessage}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>취소</Button><Button type="submit" disabled={pending || !preview || Boolean(validationMessage)}>{pending && <Loader2 className="animate-spin" />}중도상환 저장</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function LoanPrepaymentHistory({ entry }: { entry: LedgerEntry }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const events = entry.loan?.prepayments ?? [];
  const latest = events.at(-1);
  if (!latest) return null;

  function cancel() {
    setError(null);
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/ledger/${entry.id}/prepayments`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: latest!.id }) }, "중도상환 기록을 취소하지 못했습니다.");
        toast.success("최근 중도상환 기록을 취소했습니다.");
        setOpen(false);
        router.refresh();
      } catch (failure) { setError(getClientRequestMessage(failure, "중도상환 기록을 취소하지 못했습니다.")); }
    });
  }

  return <section className="space-y-2 border-t pt-3" aria-label={`${entry.title} 중도상환 이력`}>
    <p className="text-xs font-medium">중도상환 이력</p>
    <ul className="space-y-2">{events.map((event) => <li key={event.id} className="rounded-lg bg-muted/50 p-3 text-xs"><p className="font-medium">{event.date} · 원금 {formatCurrency(event.principalAmount)}</p><p className="mt-1 text-muted-foreground">정산 이자 {formatCurrency(event.interestAmount)} · 수수료 {formatCurrency(event.feeAmount)}{event.recordExpense === false ? " · 지출 별도 기록" : ""}</p></li>)}</ul>
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending) { setOpen(next); setError(null); } }}><AlertDialogTrigger asChild><Button variant="ghost" size="sm">최근 중도상환 취소</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>최근 중도상환을 취소할까요?</AlertDialogTitle><AlertDialogDescription>{latest.date} 원금 {formatCurrency(latest.principalAmount)} 기록을 취소하고 이전 납입 일정으로 되돌립니다. 가장 최근 기록만 취소할 수 있습니다.</AlertDialogDescription></AlertDialogHeader>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<AlertDialogFooter><AlertDialogCancel disabled={pending}>돌아가기</AlertDialogCancel><AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); cancel(); }}>{pending && <Loader2 className="animate-spin" />}상환 기록 취소</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}

function PreviewAmount({ label, value, empty = "—" }: { label: string; value: number | null; empty?: string }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold tabular-nums">{value !== null && Number.isFinite(value) ? formatCurrency(value) : empty}</dd></div>;
}
