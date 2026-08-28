"use client";

import { CreditCard as CreditCardIcon, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { LedgerCreditCardBenefitGuide } from "@/components/ledger-credit-card-benefit-guide";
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
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { CreditCard } from "@/modules/ledger/domain";

export function LedgerCreditCardManager({
  creditCards,
  usageCounts,
}: {
  creditCards: CreditCard[];
  usageCounts: Record<string, number>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Credit cards"
        title="신용카드"
        description="카드별 청구 마감일과 실제 결제일을 한곳에서 관리합니다."
        guide={pageGuides.ledgerCards}
        actions={<CreditCardDialog />}
      />
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>등록 카드</CardTitle>
          <CardDescription>{creditCards.length}개 등록됨</CardDescription>
        </CardHeader>
        <CardContent>
          {creditCards.length === 0 ? (
            <div className="grid min-h-44 place-items-center rounded-xl border border-dashed p-6 text-center">
              <div>
                <CreditCardIcon className="mx-auto size-8 text-muted-foreground" />
                <p className="mt-3 font-medium">등록된 신용카드가 없습니다.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  카드를 등록하면 고정 항목과 가용현금에서 같은 청구 주기를 재사용할 수 있습니다.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {creditCards.map((card) => {
                const usageCount = usageCounts[card.id] ?? 0;
                return (
                  <div key={card.id} className="flex items-center gap-3 py-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                      <CreditCardIcon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{card.name}</p>
                        <Badge variant="outline">연결 {usageCount}개</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        매월 {card.statementClosingDay}일 청구 마감 · {card.paymentDay}일 결제
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <CreditCardDialog
                        creditCard={card}
                        trigger={<Button variant="ghost" size="icon-sm" aria-label={`${card.name} 수정`}><Pencil /></Button>}
                      />
                      <DeleteCreditCardButton creditCard={card} usageCount={usageCount} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <LedgerCreditCardBenefitGuide />
    </>
  );
}

function CreditCardDialog({
  creditCard,
  trigger,
}: {
  creditCard?: CreditCard;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = {
      name: String(data.get("name") || "").trim(),
      statementClosingDay: Number(data.get("statementClosingDay")),
      paymentDay: Number(data.get("paymentDay")),
    };
    startTransition(async () => {
      const errorMessage = creditCard
        ? "신용카드 정보를 수정하지 못했습니다."
        : "신용카드를 등록하지 못했습니다.";
      try {
        await requestJson(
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
      <DialogTrigger asChild>
        {trigger ?? <Button><Plus />카드 등록</Button>}
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{creditCard ? "신용카드 수정" : "신용카드 등록"}</DialogTitle>
            <DialogDescription>
              사용일이 청구 마감일을 지나면 다음 청구 주기의 결제일에 현금이 빠지는 것으로 계산합니다.
            </DialogDescription>
          </DialogHeader>
          <Field label="카드명" id="credit-card-name">
            <Input
              id="credit-card-name"
              name="name"
              maxLength={100}
              required
              autoFocus
              defaultValue={creditCard?.name}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="청구 마감일" id="credit-card-closing-day">
              <Input
                id="credit-card-closing-day"
                name="statementClosingDay"
                type="number"
                min="1"
                max="31"
                required
                defaultValue={creditCard?.statementClosingDay ?? 31}
              />
            </Field>
            <Field label="결제일" id="credit-card-payment-day">
              <Input
                id="credit-card-payment-day"
                name="paymentDay"
                type="number"
                min="1"
                max="31"
                required
                defaultValue={creditCard?.paymentDay ?? 14}
              />
            </Field>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            29~31일은 해당 월의 마지막 날짜로 자동 보정합니다.
          </p>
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

function DeleteCreditCardButton({
  creditCard,
  usageCount,
}: {
  creditCard: CreditCard;
  usageCount: number;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function remove() {
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/ledger/credit-cards/${creditCard.id}`,
          { method: "DELETE" },
          "신용카드를 삭제하지 못했습니다.",
        );
        toast.success("신용카드를 삭제했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "신용카드를 삭제하지 못했습니다."));
      }
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`${creditCard.name} 삭제`}>
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{creditCard.name} 카드를 삭제할까요?</AlertDialogTitle>
          <AlertDialogDescription>
            {usageCount > 0
              ? `현재 ${usageCount}개 항목이 연결되어 있어 먼저 각 항목에서 카드 연결을 해제해야 합니다.`
              : "카드의 청구 마감일과 결제일 설정이 삭제됩니다."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || usageCount > 0}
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
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
