"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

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
import {
  AGGREGATION_STATUS_LABELS,
  CATEGORIES,
  PAYMENT_METHOD_LABELS,
  type LedgerEntry,
} from "@/modules/ledger/domain";

type LedgerEntryDialogProps = {
  entry?: LedgerEntry;
  trigger?: ReactNode;
  defaultCadence?: LedgerEntry["cadence"];
  defaultRepeat?: LedgerEntry["repeat"];
};

export function LedgerEntryDialog({
  entry,
  trigger,
  defaultCadence = "variable",
  defaultRepeat = "none",
}: LedgerEntryDialogProps = {}) {
  const [open, setOpen] = useState(false);
  const [settled, setSettled] = useState(entry?.settled ?? false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) setSettled(entry?.settled ?? false);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const totalAmount = Number(data.get("installmentTotalAmount"));
    const totalMonths = Number(data.get("installmentTotalMonths"));
    const payload = {
      title: data.get("title"),
      amount: Number(data.get("amount")),
      kind: data.get("kind"),
      cadence: data.get("cadence"),
      category: data.get("category"),
      date: data.get("date"),
      repeat: data.get("repeat"),
      occurrenceDay: data.get("occurrenceDay") ? Number(data.get("occurrenceDay")) : null,
      endDate: data.get("endDate") || null,
      account: data.get("account"),
      memo: data.get("memo") || null,
      settled,
      paymentMethod: data.get("paymentMethod"),
      aggregationStatus: data.get("aggregationStatus"),
      ...(entry
        ? {}
        : {
            source: "manual",
          }),
      installment:
        totalAmount > 0 && totalMonths > 1 ? { totalAmount, totalMonths } : null,
    };

    startTransition(async () => {
      const response = await fetch(entry ? `/api/v1/ledger/${entry.id}` : "/api/v1/ledger", {
        method: entry ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        toast.error(entry ? "원장 항목을 수정하지 못했습니다." : "원장 항목을 추가하지 못했습니다.");
        return;
      }
      toast.success(entry ? "원장 항목을 수정했습니다." : "원장에 반영했습니다.");
      if (!entry) form.reset();
      setOpen(false);
      router.refresh();
    });
  }

  function deleteEntry() {
    if (!entry) return;
    startTransition(async () => {
      const response = await fetch(`/api/v1/ledger/${entry.id}`, { method: "DELETE" });
      if (!response.ok) {
        toast.error("원장 항목을 삭제하지 못했습니다.");
        return;
      }
      toast.success("원장 항목을 삭제했습니다.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus />원장 항목
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{entry ? "원장 항목 수정" : "원장 항목 추가"}</DialogTitle>
            <DialogDescription>
              반복·집계·할부 정보를 포함해 원 단위로 저장합니다.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="구분" id="entry-kind">
              <Select name="kind" defaultValue={entry?.kind ?? "expense"}>
                <SelectTrigger id="entry-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="expense">지출</SelectItem><SelectItem value="income">수입</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="고정/변동" id="entry-cadence">
              <Select name="cadence" defaultValue={entry?.cadence ?? defaultCadence}>
                <SelectTrigger id="entry-cadence" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="variable">변동</SelectItem><SelectItem value="fixed">고정</SelectItem></SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="항목명" id="entry-title">
            <Input id="entry-title" name="title" required maxLength={200} autoFocus defaultValue={entry?.title} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="금액" id="entry-amount"><Input id="entry-amount" name="amount" type="number" min="0" max="2147483647" step="1" required defaultValue={entry?.amount} /></Field>
            <Field label="시작/거래일" id="entry-date"><DatePicker id="entry-date" name="date" defaultValue={entry?.date ?? getToday()} required /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="분류" id="entry-category">
              <Select name="category" defaultValue={entry?.category ?? "기타"}>
                <SelectTrigger id="entry-category" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="집계" id="entry-aggregation">
              <Select name="aggregationStatus" defaultValue={entry?.aggregationStatus ?? "included"}>
                <SelectTrigger id="entry-aggregation" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(AGGREGATION_STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="반복" id="entry-repeat">
              <Select name="repeat" defaultValue={entry?.repeat ?? defaultRepeat}>
                <SelectTrigger id="entry-repeat" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">없음</SelectItem><SelectItem value="monthly">매월</SelectItem><SelectItem value="daily">매일</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="매월 발생일" id="entry-occurrence-day"><Input id="entry-occurrence-day" name="occurrenceDay" type="number" min="1" max="31" defaultValue={entry?.occurrenceDay ?? undefined} /></Field>
            <Field label="반복 종료일" id="entry-end-date"><DatePicker id="entry-end-date" name="endDate" defaultValue={entry?.endDate} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="결제수단" id="entry-payment">
              <Select name="paymentMethod" defaultValue={entry?.paymentMethod ?? "credit-card"}>
                <SelectTrigger id="entry-payment" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="계좌/수단" id="entry-account"><Input id="entry-account" name="account" required defaultValue={entry?.account} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="할부 총액" id="entry-installment-total"><Input id="entry-installment-total" name="installmentTotalAmount" type="number" min="0" step="1" defaultValue={entry?.installment?.totalAmount} /></Field>
            <Field label="할부 개월" id="entry-installment-months"><Input id="entry-installment-months" name="installmentTotalMonths" type="number" min="2" step="1" defaultValue={entry?.installment?.totalMonths} /></Field>
          </div>
          <Field label="메모" id="entry-memo"><Textarea id="entry-memo" name="memo" maxLength={2000} defaultValue={entry?.memo ?? undefined} /></Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={settled} onCheckedChange={(value) => setSettled(value === true)} />
            정산 완료
          </label>

          <DialogFooter className="items-center sm:justify-between">
            {entry ? (
              <AlertDialog>
                <AlertDialogTrigger asChild><Button type="button" variant="destructive"><Trash2 />삭제</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>원장 항목을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>반복 항목이면 과거와 미래 발생 내역이 모두 사라집니다.</AlertDialogDescription></AlertDialogHeader>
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
