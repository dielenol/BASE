"use client";

import { Landmark, Loader2, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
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
  PAYMENT_METHOD_LABELS,
  buildLoanSummary,
  formatCurrency,
  type LedgerEntry,
  type LedgerState,
  type LoanKind,
} from "@/modules/ledger/domain";

export function LedgerRecurringManager({ state, today }: { state: LedgerState; today: string }) {
  const recurring = state.entries.filter((entry) => entry.repeat !== "none" && !entry.loan);
  const loans = state.entries.filter((entry) => entry.loan);
  const [filter, setFilter] = useState("all");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const filtered = recurring.filter((entry) => filter === "all" || entry.kind === filter);

  function toggleActive(entry: LedgerEntry) {
    const active = !entry.endDate || entry.endDate >= today;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/ledger/${entry.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endDate: active ? today : null }),
        }, "반복 상태를 변경하지 못했습니다.");
        toast.success(active ? "오늘 날짜로 반복을 종료했습니다." : "반복을 다시 활성화했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "반복 상태를 변경하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <PageHeader
        eyebrow="Recurring & loans"
        title="반복·대출"
        description="고정 수입·지출의 발생일과 종료일, 대출 상환 진행을 관리합니다."
        guide={pageGuides.ledgerRecurring}
        actions={<><LoanDialog today={today} /><LedgerEntryDialog defaultCadence="fixed" defaultRepeat="monthly" /></>}
      />
      <Tabs defaultValue="recurring">
        <TabsList><TabsTrigger value="recurring">반복 항목</TabsTrigger><TabsTrigger value="loans">대출</TabsTrigger><TabsTrigger value="calculator">대출 계산기</TabsTrigger></TabsList>
        <TabsContent value="recurring" className="pt-3">
          <Card>
            <CardHeader><CardTitle>반복 수입·지출</CardTitle><CardDescription>{recurring.length}개 등록됨</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">전체</SelectItem><SelectItem value="income">반복 수입</SelectItem><SelectItem value="expense">반복 지출</SelectItem></SelectContent></Select>
              <div className="divide-y">
                {filtered.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">반복 항목이 없습니다.</p> : filtered.map((entry) => {
                  const active = !entry.endDate || entry.endDate >= today;
                  const occurrenceDay = Math.max(1, entry.occurrenceDay ?? Number(entry.date.slice(8, 10)));
                  return <div key={entry.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-medium">{entry.title}</p><Badge variant={active ? "default" : "outline"}>{active ? "활성" : "종료"}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{entry.kind === "income" ? "수입" : "지출"} · {entry.repeat === "monthly" ? `매월 ${occurrenceDay}일` : "매일"} · {entry.account}{entry.endDate ? ` · ${entry.endDate}까지` : ""}</p></div><p className="font-semibold tabular-nums">{formatCurrency(entry.amount)}</p><div className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label={active ? "반복 종료" : "반복 재개"} onClick={() => toggleActive(entry)} disabled={pending}>{active ? <PowerOff /> : <Power />}</Button><LedgerEntryDialog entry={entry} trigger={<Button variant="ghost" size="icon-sm" aria-label={`${entry.title} 수정`}><Pencil /></Button>} /></div></div>;
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="loans" className="grid gap-4 pt-3 lg:grid-cols-2">
          {loans.length === 0 ? <Card className="lg:col-span-2"><CardContent className="py-12 text-center text-sm text-muted-foreground">등록된 대출이 없습니다.</CardContent></Card> : loans.map((entry) => {
            const summary = buildLoanSummary(entry, today);
            if (!summary) return null;
            const active = !entry.endDate || entry.endDate >= today;
            return <Card key={entry.id}><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{entry.title}</CardTitle><CardDescription>{entry.loan?.loanKind === "credit-line" ? "한도대출" : "분할상환"} · {entry.account}</CardDescription></div><Badge variant={active ? "default" : "outline"}>{active ? "상환 중" : "종료"}</Badge></div></CardHeader><CardContent className="space-y-3"><div className="grid grid-cols-2 gap-2"><LoanMetric label="남은 원금" value={summary.remainingPrincipal} /><LoanMetric label="상환 원금" value={summary.paidPrincipal} /></div><Progress value={(summary.repaymentRate ?? 0) * 100} /><div className="flex justify-between text-xs text-muted-foreground"><span>{summary.paidMonths === null ? "직접 상환액 기준" : `${summary.paidMonths}/${entry.loan?.totalPaymentMonths}회 납입`}</span><span>월 {formatCurrency(entry.loan?.monthlyPaymentAmount ?? entry.amount)}</span></div><div className="flex justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => toggleActive(entry)} disabled={pending}>{active ? <PowerOff /> : <Power />}{active ? "종료" : "재개"}</Button><LoanDialog today={today} entry={entry} trigger={<Button variant="outline" size="sm"><Pencil />수정</Button>} /></div></CardContent></Card>;
          })}
        </TabsContent>
        <TabsContent value="calculator" className="pt-3"><LoanCalculator /></TabsContent>
      </Tabs>
    </>
  );
}

function LoanDialog({ today, entry, trigger }: { today: string; entry?: LedgerEntry; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [loanKind, setLoanKind] = useState<LoanKind>(entry?.loan?.loanKind ?? "amortized");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const monthlyPaymentAmount = Number(data.get("monthlyPaymentAmount"));
    const principalAmount = Number(data.get("principalAmount"));
    const totalPaymentMonths = Number(data.get("totalPaymentMonths"));
    const paidPrincipalAmount = Number(data.get("paidPrincipalAmount"));
    const payload = {
      title: data.get("title"),
      amount: monthlyPaymentAmount,
      kind: "expense",
      cadence: "fixed",
      category: "대출",
      date: data.get("date"),
      repeat: "monthly",
      occurrenceDay: Number(data.get("paymentDay")),
      endDate: data.get("endDate") || null,
      account: data.get("account"),
      memo: data.get("memo") || null,
      settled: true,
      paymentMethod: data.get("paymentMethod"),
      aggregationStatus: "included",
      ...(entry ? {} : { source: "manual" }),
      loan: {
        loanKind,
        principalAmount,
        annualInterestRate: Number(data.get("annualInterestRate")),
        ...(loanKind === "amortized" ? { totalPaymentMonths } : {}),
        monthlyPaymentAmount,
        paymentDay: Number(data.get("paymentDay")),
        ...(loanKind === "credit-line" ? { paidPrincipalAmount } : {}),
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
          if (next) setLoanKind(entry?.loan?.loanKind ?? "amortized");
          else setDeleteOpen(false);
        }}
      >
        <DialogTrigger asChild>
          {trigger ?? <Button variant="outline"><Landmark />대출 등록</Button>}
        </DialogTrigger>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{entry ? "대출 수정" : "대출 등록"}</DialogTitle>
              <DialogDescription>분할상환은 회차 기준, 한도대출은 직접 입력한 상환 원금 기준으로 진행률을 계산합니다.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="대출 종류" id="loan-kind">
                <Select value={loanKind} onValueChange={(value) => setLoanKind(value as LoanKind)}>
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
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="원금/사용액" id="loan-principal">
                <Input id="loan-principal" name="principalAmount" type="number" min="1" required defaultValue={entry?.loan?.principalAmount} />
              </Field>
              <Field label="연 이율(%)" id="loan-rate">
                <Input id="loan-rate" name="annualInterestRate" type="number" min="0" step="0.001" required defaultValue={entry?.loan?.annualInterestRate} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="월 납입/이자" id="loan-monthly">
                <Input id="loan-monthly" name="monthlyPaymentAmount" type="number" min="0" required defaultValue={entry?.loan?.monthlyPaymentAmount} />
              </Field>
              <Field label="총 상환개월" id="loan-months">
                <Input id="loan-months" name="totalPaymentMonths" type="number" min="1" required={loanKind === "amortized"} disabled={loanKind === "credit-line"} defaultValue={entry?.loan?.totalPaymentMonths} />
              </Field>
              <Field label="매월 납입일" id="loan-day">
                <Input id="loan-day" name="paymentDay" type="number" min="1" max="31" required defaultValue={entry?.loan?.paymentDay ?? 15} />
              </Field>
            </div>
            {loanKind === "credit-line" && (
              <Field label="상환한 원금" id="loan-paid">
                <Input id="loan-paid" name="paidPrincipalAmount" type="number" min="0" defaultValue={entry?.loan?.paidPrincipalAmount ?? 0} />
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="첫 납입일" id="loan-date">
                <DatePicker id="loan-date" name="date" required defaultValue={entry?.date ?? today} />
              </Field>
              <Field label="종료일" id="loan-end">
                <DatePicker id="loan-end" name="endDate" defaultValue={entry?.endDate} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="납입 계좌" id="loan-account">
                <Input id="loan-account" name="account" required defaultValue={entry?.account} />
              </Field>
              <Field label="결제수단" id="loan-payment">
                <Select name="paymentMethod" defaultValue={entry?.paymentMethod ?? "bank-account"}>
                  <SelectTrigger id="loan-payment" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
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
              <Button type="submit" disabled={pending}>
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
  const normalizedMonths = Math.max(1, Math.round(months || 1));
  const rate = Math.max(0, annualRate || 0) / 100 / 12;
  if (method === "maturity") {
    const interest = normalizedPrincipal * rate;
    return { firstPayment: interest, lastPayment: normalizedPrincipal + interest, totalInterest: interest * normalizedMonths, totalPayment: normalizedPrincipal + interest * normalizedMonths };
  }
  if (method === "equal-principal") {
    const monthlyPrincipal = normalizedPrincipal / normalizedMonths;
    const totalInterest = rate * normalizedPrincipal * (normalizedMonths + 1) / 2;
    return { firstPayment: monthlyPrincipal + normalizedPrincipal * rate, lastPayment: monthlyPrincipal + monthlyPrincipal * rate, totalInterest, totalPayment: normalizedPrincipal + totalInterest };
  }
  const payment = rate === 0 ? normalizedPrincipal / normalizedMonths : normalizedPrincipal * rate * (1 + rate) ** normalizedMonths / ((1 + rate) ** normalizedMonths - 1);
  const totalPayment = payment * normalizedMonths;
  return { firstPayment: payment, lastPayment: payment, totalInterest: totalPayment - normalizedPrincipal, totalPayment };
}

function LoanMetric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-semibold tabular-nums">{formatCurrency(value)}</p></div>;
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
