"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { CreditCardCatalogId } from "@/modules/ledger/credit-card-catalog";
import type { CreditCard } from "@/modules/ledger/domain";

export function CatalogCreditCardDialog({
  creditCard,
  name,
  catalogCardId,
}: {
  creditCard?: CreditCard;
  name: string;
  catalogCardId: CreditCardCatalogId;
}) {
  const label = creditCard ? "결제 정보 수정" : "결제수단으로 등록";

  // Create the slotted trigger inside the client boundary, before RSC streaming can wrap it.
  return (
    <CreditCardDialog
      creditCard={creditCard}
      defaultName={name}
      catalogCardId={catalogCardId}
      trigger={<Button size="sm" aria-label={`${name} ${label}`}>{label}</Button>}
    />
  );
}

export function CreditCardDialog({
  creditCard,
  trigger,
  defaultName,
  catalogCardId,
  open: controlledOpen,
  onOpenChange,
  onSaved,
  onCloseAutoFocus,
}: {
  creditCard?: CreditCard;
  trigger?: ReactNode;
  defaultName?: string;
  catalogCardId?: CreditCardCatalogId;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSaved?: (creditCard: CreditCard) => void;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const id = useId();
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function setOpen(nextOpen: boolean) {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Registration can be opened inside an entry form through a dialog portal.
    event.stopPropagation();
    const data = new FormData(event.currentTarget);
    const payload = {
      name: String(data.get("name") || "").trim(),
      statementClosingDay: Number(data.get("statementClosingDay")),
      paymentDay: Number(data.get("paymentDay")),
      monthlyTargetAmount: String(data.get("monthlyTargetAmount") ?? "").trim()
        ? Number(data.get("monthlyTargetAmount")) : null,
      ...(catalogCardId ? { catalogCardId } : {}),
    };
    startTransition(async () => {
      const errorMessage = creditCard
        ? "신용카드 정보를 수정하지 못했습니다."
        : "신용카드를 등록하지 못했습니다.";
      try {
        const { creditCard: savedCard } = await requestJson<{ creditCard: CreditCard }>(
          creditCard
            ? `/api/v1/ledger/credit-cards/${creditCard.id}`
            : "/api/v1/ledger/credit-cards",
          {
            method: creditCard ? "PATCH" : "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          },
          errorMessage,
        );
        onSaved?.(savedCard);
        toast.success(creditCard ? "신용카드 정보를 수정했습니다." : "신용카드를 등록했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, errorMessage));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !pending && setOpen(nextOpen)}>
      {trigger !== null && <DialogTrigger asChild>
        {trigger ?? <Button><Plus />카드 등록</Button>}
      </DialogTrigger>}
      <DialogContent preventOutsideDismiss onCloseAutoFocus={onCloseAutoFocus}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{creditCard ? "신용카드 수정" : "신용카드 등록"}</DialogTitle>
            <DialogDescription>
              {defaultName && !creditCard
                ? "실제 청구 마감일과 결제일을 한 번 설정하면 원장·고정 항목·대출·가용현금에서 같은 카드를 사용할 수 있습니다."
                : "사용일이 청구 마감일을 지나면 다음 청구 주기의 결제일에 현금이 빠지는 것으로 계산합니다."}
            </DialogDescription>
          </DialogHeader>
          <Field label="카드명" id={`${id}-name`}>
            <Input
              id={`${id}-name`}
              name="name"
              maxLength={100}
              required
              autoFocus
              defaultValue={creditCard?.name ?? defaultName}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="청구 마감일" id={`${id}-closing-day`}>
              <Input
                id={`${id}-closing-day`}
                name="statementClosingDay"
                type="number"
                min="1"
                max="31"
                required
                defaultValue={creditCard?.statementClosingDay ?? (defaultName ? undefined : 31)}
              />
            </Field>
            <Field label="결제일" id={`${id}-payment-day`}>
              <Input
                id={`${id}-payment-day`}
                name="paymentDay"
                type="number"
                min="1"
                max="31"
                required
                defaultValue={creditCard?.paymentDay ?? (defaultName ? undefined : 14)}
              />
            </Field>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            29~31일은 해당 월의 마지막 날짜로 자동 보정합니다.
          </p>
          <Field label="월 사용 목표 (선택)" id={`${id}-monthly-target`}>
            <Input id={`${id}-monthly-target`} name="monthlyTargetAmount" type="number"
              min="0" max="2147483647" step="1" placeholder="예: 300000"
              defaultValue={creditCard?.monthlyTargetAmount ?? ""} />
            <p className="text-xs text-muted-foreground">매월 1일~말일 원장 사용액과 비교합니다. 카드사의 혜택 인정 실적과는 다를 수 있습니다.</p>
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : creditCard ? <Pencil /> : <Plus />}
              {creditCard ? "수정" : "등록"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
