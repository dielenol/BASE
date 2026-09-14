"use client";

import { CreditCard as CreditCardIcon, Loader2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { CreditCardDialog } from "@/components/ledger-credit-card-dialog";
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
        description="원장·고정 지출을 카드별로 연결하고 월 사용액과 결제 주기를 관리합니다."
        guide={pageGuides.ledgerCards}
        actions={<CreditCardDialog />}
      />
      <Card className="mb-4">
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
    </>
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
  const importAccountCount = creditCard.importAccounts?.length ?? 0;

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
            {usageCount > 0 || importAccountCount > 0
              ? `현재 ${usageCount}개 항목이 연결되어 있습니다.${importAccountCount > 0 ? ` 동기화 번호 ${importAccountCount}개도 연결되어 있습니다.` : ""} 먼저 항목과 동기화 번호의 카드 연결을 해제해주세요.`
              : "카드의 청구 마감일과 결제일 설정이 삭제됩니다."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || usageCount > 0 || importAccountCount > 0}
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
