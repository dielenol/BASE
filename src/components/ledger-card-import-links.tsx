"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { buildImportedCardGroups } from "@/modules/ledger/card-summary";
import type { CreditCard, LedgerState } from "@/modules/ledger/domain";

export function LedgerCardImportLinks({ state }: { state: Pick<LedgerState, "entries" | "creditCards"> }) {
  const groups = buildImportedCardGroups(state.entries, state.creditCards);
  if (groups.length === 0) return null;
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>동기화 카드 연결</CardTitle>
        <CardDescription>마스킹된 번호와 보유 카드를 한 번 연결하면 기존 내역과 다음 동기화에 같은 카드가 적용됩니다. 재발급 번호도 같은 카드에 연결할 수 있습니다.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {groups.map((group) => <ImportCardRow key={`${group.account}:${group.creditCardId ?? "none"}`} group={group} creditCards={state.creditCards} />)}
      </CardContent>
    </Card>
  );
}

function ImportCardRow({ group, creditCards }: {
  group: ReturnType<typeof buildImportedCardGroups>[number];
  creditCards: CreditCard[];
}) {
  const [card, setCard] = useState<CreditCard | null>(creditCards.find((item) => item.id === group.creditCardId) ?? null);
  const [pending, startTransition] = useTransition();
  const id = useId();
  const router = useRouter();
  const changed = (card?.id ?? null) !== group.creditCardId;

  function save() {
    startTransition(async () => {
      try {
        const result = await requestJson<{ updatedCount: number; skippedCount?: number }>("/api/v1/ledger/card-links", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ account: group.account, creditCardId: card?.id ?? null }),
        }, "동기화 카드 연결을 저장하지 못했습니다.");
        toast.success(card ? `${card.name}에 연결했습니다. ${result.updatedCount}개 내역 반영` : "동기화 카드 연결을 해제했습니다.");
        if (result.skippedCount) toast.info(`개별 결제 설정이 있는 ${result.skippedCount}개 내역은 기존 설정을 유지했습니다.`);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "동기화 카드 연결을 저장하지 못했습니다."));
      }
    });
  }

  return (
    <div className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <div className="min-w-0">
        <Label htmlFor={id} className="break-all leading-5">{group.account}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{group.count}건 · {group.lastDate ? `최근 사용 ${group.lastDate}` : "저장된 사용 내역 없음"}{group.creditCardId ? " · 연결됨" : " · 연결 필요"}</p>
        {group.conflictingCount > 0 && <p className="mt-1 text-xs text-muted-foreground">개별 결제 설정 {group.conflictingCount}건은 유지됩니다.</p>}
      </div>
      <CreditCardSelect id={id} creditCards={creditCards} value={card} onValueChange={setCard} disabled={pending} emptyLabel="카드 미연결" />
      <Button variant="outline" disabled={pending || !changed} onClick={save} aria-label={`${group.account} 연결 저장`}>{pending && <Loader2 className="animate-spin" />}연결 저장</Button>
    </div>
  );
}
