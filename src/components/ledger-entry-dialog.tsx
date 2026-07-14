"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORIES } from "@/modules/ledger/domain";

export function LedgerEntryDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const response = await fetch("/api/v1/ledger", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: data.get("title"),
          amount: Number(data.get("amount")),
          kind: data.get("kind"),
          cadence: data.get("cadence"),
          category: data.get("category"),
          date: data.get("date"),
          repeat: data.get("repeat"),
          account: data.get("account"),
          memo: data.get("memo") || null,
          settled: false,
          paymentMethod: data.get("paymentMethod"),
          aggregationStatus: "included",
          source: "manual",
        }),
      });
      if (!response.ok) {
        toast.error("원장 항목을 추가하지 못했습니다.");
        return;
      }
      toast.success("원장에 반영했습니다.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus />원장 항목</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>원장 항목 추가</DialogTitle><DialogDescription>금액은 원 단위 정수로 저장합니다.</DialogDescription></DialogHeader>
          <div className="grid grid-cols-2 gap-3"><Field label="구분" id="entry-kind"><Select name="kind" defaultValue="expense"><SelectTrigger id="entry-kind"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="expense">지출</SelectItem><SelectItem value="income">수입</SelectItem></SelectContent></Select></Field><Field label="고정/변동" id="entry-cadence"><Select name="cadence" defaultValue="variable"><SelectTrigger id="entry-cadence"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="variable">변동</SelectItem><SelectItem value="fixed">고정</SelectItem></SelectContent></Select></Field></div>
          <Field label="항목명" id="entry-title"><Input id="entry-title" name="title" required maxLength={200} autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="금액" id="entry-amount"><Input id="entry-amount" name="amount" type="number" min="0" step="1" required /></Field><Field label="날짜" id="entry-date"><Input id="entry-date" name="date" type="date" defaultValue={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date())} required /></Field></div>
          <Field label="분류" id="entry-category"><Select name="category" defaultValue="기타"><SelectTrigger id="entry-category"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent></Select></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="반복" id="entry-repeat"><Select name="repeat" defaultValue="none"><SelectTrigger id="entry-repeat"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">없음</SelectItem><SelectItem value="monthly">매월</SelectItem><SelectItem value="daily">매일</SelectItem></SelectContent></Select></Field><Field label="결제수단" id="entry-payment"><Select name="paymentMethod" defaultValue="credit-card"><SelectTrigger id="entry-payment"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="cash">현금</SelectItem><SelectItem value="bank-account">계좌</SelectItem><SelectItem value="credit-card">신용카드</SelectItem></SelectContent></Select></Field></div>
          <Field label="계좌/수단" id="entry-account"><Input id="entry-account" name="account" required /></Field>
          <Field label="메모" id="entry-memo"><Textarea id="entry-memo" name="memo" /></Field>
          <DialogFooter><Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}저장</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
