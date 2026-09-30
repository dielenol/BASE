"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

import { LedgerCardAssignButton } from "@/components/ledger-card-assign-button";
import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { buildCreditCardMonthlySummary } from "@/modules/ledger/card-summary";
import { addMonths, formatCurrency, monthLabel, type LedgerEntry, type LedgerState } from "@/modules/ledger/domain";

export function LedgerCardMonthlyOverview({ state, today }: {
  state: Pick<LedgerState, "entries" | "creditCards">;
  today: string;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<LedgerEntry | null>(null);
  const summary = useMemo(() => buildCreditCardMonthlySummary(state, month, today), [state, month, today]);
  const groups = [...summary.cards, ...(summary.unlinked.fixedEntries.length || summary.unlinked.actualCount ? [summary.unlinked] : [])];
  const latestImportDate = state.entries.filter((entry) => entry.source === "hyundai-card")
    .map((entry) => entry.date).sort().at(-1);

  function changeMonth(delta: number) {
    setMonth(addMonths(month, delta));
    setSelectedIds([]);
  }

  return (
    <Card className="mb-4">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle role="heading" aria-level={2}>카드별 월 지출</CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" aria-label="카드 지출 이전 달" onClick={() => changeMonth(-1)}><ChevronLeft /></Button>
            <span className="min-w-28 text-center text-sm font-medium" aria-live="polite">{monthLabel(month)}</span>
            <Button variant="outline" size="icon-sm" aria-label="카드 지출 다음 달" onClick={() => changeMonth(1)}><ChevronRight /></Button>
          </div>
        </div>
        <CardDescription>{summary.startDate} ~ {summary.endDate} · 사용일 기준. 고정 예정과 실제 사용액은 각각 표시하며 합산하지 않습니다.</CardDescription>
        <p className="text-xs leading-5 text-muted-foreground">사용액은 오늘까지 원장에 기록된 확정 거래의 승인 금액입니다. 할부는 승인월 전체 금액을 반영하며 카드사의 혜택 인정 실적과 다를 수 있습니다.{latestImportDate && ` 현대카드 최근 이용 내역: ${latestImportDate}`}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {selectedIds.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
          <Badge>고정 지출 {selectedIds.length}개 선택</Badge>
          <LedgerCardAssignButton entryIds={selectedIds} creditCards={state.creditCards} onSaved={() => setSelectedIds([])} />
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>고정 지출 선택 해제</Button>
        </div>}
        {groups.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">카드를 등록하고 원장·고정 지출을 연결하면 월별 사용 현황이 표시됩니다.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {groups.map((group) => {
            const card = group.card;
            const name = card?.name ?? "카드 미연결";
            return <section key={card?.id ?? "unlinked"} aria-label={`${name} 월별 요약`} className="min-w-0 rounded-xl bg-muted/50 p-4">
              <h3 className="break-words font-semibold">{name}</h3>
              {card && <p className="mt-1 text-xs text-muted-foreground">마감 {card.statementClosingDay}일 · 결제 {card.paymentDay}일</p>}
              <dl className="mt-4 grid grid-cols-2 gap-3">
                <Amount label="월 고정 예정" value={group.fixedAmount} />
                <Amount label="기록된 사용액" value={group.actualAmount} />
                <Amount label="미확인 고정 예정" value={group.remainingFixedAmount} />
                <div><dt className="text-xs text-muted-foreground">확정 사용 내역</dt><dd className="mt-1 text-sm font-semibold">{group.actualCount}건</dd></div>
              </dl>
              {group.targetAmount !== null && group.targetAmount > 0 && <div className="mt-4 space-y-2">
                <p className="flex flex-wrap justify-between gap-1 text-xs"><span>월 사용 목표 {formatCurrency(group.targetAmount)}</span><span>{group.targetRemaining === 0 ? "목표 달성" : `${formatCurrency(group.targetRemaining ?? 0)} 남음`}</span></p>
                <Progress aria-label={`${name} 월 사용 목표 진행률`} value={Math.min(100, group.actualAmount / group.targetAmount * 100)} />
              </div>}
              <div className="mt-4 border-t pt-3">
                <p className="mb-2 text-xs font-medium">연결된 고정 지출 {group.fixedEntries.length}개</p>
                {group.fixedEntries.length === 0 ? <p className="text-xs text-muted-foreground">이 달에 예정된 고정 지출이 없습니다.</p> : <ul className="space-y-2">
                  {group.fixedEntries.map((entry) => <li key={entry.id} className="flex min-w-0 items-center gap-2">
                    <Checkbox aria-label={`${entry.title} 카드 연결 선택`} checked={selectedIds.includes(entry.id)} onCheckedChange={(checked) => setSelectedIds((current) => checked === true ? [...new Set([...current, entry.id])] : current.filter((id) => id !== entry.id))} />
                    <Button variant="ghost" size="content" className="flex-1 justify-between gap-2 px-1 py-1.5 text-left font-normal" onClick={() => setEditing(entry)} aria-label={`${entry.title} 카드 요약에서 수정`}>
                      <span className="min-w-0 truncate text-xs">{entry.title}</span><span className="shrink-0 text-xs tabular-nums">{entry.repeat === "daily" ? "매일 " : "매월 "}{formatCurrency(entry.amount)}</span>
                    </Button>
                  </li>)}
                </ul>}
              </div>
            </section>;
          })}
        </div>
      </CardContent>
      {editing && <LedgerEntryDialog entry={editing} creditCards={state.creditCards} trigger={null} fixedMode open onOpenChange={(open) => { if (!open) setEditing(null); }} />}
    </Card>
  );
}

function Amount({ label, value }: { label: string; value: number }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-all text-sm font-semibold tabular-nums">{formatCurrency(value)}</dd></div>;
}
