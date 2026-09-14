"use client";

import { Link2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { CreditCard } from "@/modules/ledger/domain";

export function LedgerCardAssignButton({ entryIds, creditCards, onSaved }: {
  entryIds: string[];
  creditCards: CreditCard[];
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<CreditCard | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useId();
  const router = useRouter();

  function save() {
    if (!card || entryIds.length === 0) return;
    startTransition(async () => {
      try {
        const result = await requestJson<{ updatedCount: number }>("/api/v1/ledger/bulk", {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ids: entryIds, patch: { paymentMethod: "credit-card", creditCardId: card.id } }),
        }, "카드에 연결하지 못했습니다.");
        toast.success(`${result.updatedCount}개 항목을 ${card.name}에 연결했습니다.`);
        setOpen(false);
        onSaved?.();
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "카드에 연결하지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !pending && setOpen(value)}>
      <DialogTrigger asChild><Button size="sm" variant="outline" disabled={entryIds.length === 0}><Link2 />선택 항목 카드 연결</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss>
        <DialogHeader>
          <DialogTitle>선택 항목 카드 연결</DialogTitle>
          <DialogDescription>{entryIds.length}개 항목의 결제 카드를 지정합니다. 고정 항목은 이후 반복 일정에도 같은 카드가 적용됩니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={id}>연결할 카드</Label>
          <CreditCardSelect id={id} creditCards={creditCards} value={card} onValueChange={setCard} disabled={pending} emptyLabel="카드를 선택하세요" />
        </div>
        <DialogFooter><Button onClick={save} disabled={pending || !card}>{pending && <Loader2 className="animate-spin" />}카드 연결 저장</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
