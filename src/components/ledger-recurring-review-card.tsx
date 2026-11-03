"use client";

import { useRouter } from "next/navigation";
import { useMemo, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { LedgerLoanDateNote } from "@/components/ledger-loan-date-note";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  formatCurrency,
  getLedgerReconciliation,
  getRecurringOccurrenceDate,
  type LedgerOccurrence,
  type LedgerState,
} from "@/modules/ledger/domain";

type RecurringDecision = "matched" | "separate" | "clear";

const SUCCESS_MESSAGES: Record<RecurringDecision, string> = {
  matched: "실제 거래를 연결했습니다.",
  separate: "별도 거래로 구분했습니다.",
  clear: "별도 거래 구분을 해제했습니다.",
};

export function LedgerRecurringReviewCard({
  state,
  startDate,
  endDate,
}: {
  state: LedgerState;
  startDate: string;
  endDate: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { matches, reviews, separated } = useMemo(
    () => getLedgerReconciliation(state.entries, startDate, endDate, state.creditCards),
    [state.entries, state.creditCards, startDate, endDate],
  );

  function updateLink(
    scheduled: LedgerOccurrence,
    actual: LedgerOccurrence,
    decision: RecurringDecision,
  ) {
    startTransition(async () => {
      try {
        await requestJson("/api/v1/ledger/recurring-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            actualEntryId: actual.sourceId,
            recurringEntryId: scheduled.sourceId,
            occurrenceDate: getRecurringOccurrenceDate(scheduled),
            decision,
          }),
        }, "반복 항목과 실제 거래의 연결을 저장하지 못했습니다.");
        toast.success(SUCCESS_MESSAGES[decision]);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "반복 항목과 실제 거래의 연결을 저장하지 못했습니다."));
      }
    });
  }

  if (matches.length === 0 && reviews.length === 0 && separated.length === 0) return null;

  return (
    <Card className="min-w-0" aria-busy={pending}>
      <CardHeader>
        <CardTitle>반복 항목·실제 거래 대조</CardTitle>
        <CardDescription>
          연결된 항목은 실제 거래 금액만 합산합니다. 금액이나 날짜가 다른 후보는 직접 확인해 주세요.
        </CardDescription>
        {pending && <p role="status" className="text-xs text-muted-foreground">연결 정보를 저장 중입니다.</p>}
      </CardHeader>
      <CardContent className="max-h-[32rem] space-y-4 overflow-y-auto">
        {reviews.length > 0 && (
          <section aria-label="연결 확인이 필요한 반복 항목" className="space-y-2">
            <h3 className="text-sm font-medium">확인 필요 {reviews.length}건</h3>
            {reviews.map(({ scheduled, candidates }) => (
              <div key={`${scheduled.sourceId}:${scheduled.occurrenceDate}`} className="min-w-0 space-y-3 rounded-lg bg-muted/50 p-3">
                <OccurrenceDetails entry={scheduled} label="예정" />
                {candidates.map((actual, index) => {
                  const pairLabel = `${scheduled.title} ${scheduled.occurrenceDate} 예정의 후보 ${index + 1}, ${actual.title} ${actual.occurrenceDate} ${formatCurrency(actual.amount)}`;
                  return (
                    <div key={actual.sourceId} className="min-w-0 space-y-2 border-t pt-3">
                      <OccurrenceDetails entry={actual} label={`실제 후보 ${index + 1}`} />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={pending}
                          aria-label={`${pairLabel} 실제 거래로 연결`}
                          onClick={() => updateLink(scheduled, actual, "matched")}
                        >
                          실제 거래로 연결
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          aria-label={`${pairLabel} 별도 거래`}
                          onClick={() => updateLink(scheduled, actual, "separate")}
                        >
                          별도 거래
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </section>
        )}

        {matches.length > 0 && (
          <section aria-label="연결된 반복 항목" className="space-y-2">
            <h3 className="text-sm font-medium">연결됨 {matches.length}건</h3>
            {matches.map(({ scheduled, actual, automatic }) => (
              <div key={`${scheduled.sourceId}:${scheduled.occurrenceDate}`} className="min-w-0 space-y-3 rounded-lg bg-muted/50 p-3">
                <Badge variant={automatic ? "secondary" : "outline"}>
                  {automatic ? "자동 연결" : "확인 연결"}
                </Badge>
                <OccurrenceDetails entry={scheduled} label="예정" />
                <OccurrenceDetails entry={actual} label="실제" />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    aria-label={`${scheduled.title} ${scheduled.occurrenceDate} 예정과 ${actual.title} ${actual.occurrenceDate} ${formatCurrency(actual.amount)} 연결 해제`}
                    onClick={() => updateLink(scheduled, actual, "separate")}
                  >
                    연결 해제
                  </Button>
                </div>
              </div>
            ))}
          </section>
        )}

        {separated.length > 0 && (
          <section aria-label="별도 거래로 둔 항목" className="space-y-2">
            <h3 className="text-sm font-medium">별도 거래로 둔 항목 {separated.length}건</h3>
            <p className="text-xs text-muted-foreground">
              두 항목을 각각 합산합니다. 다시 검토하면 일치하는 거래는 자동 연결될 수 있습니다.
            </p>
            {separated.map(({ scheduled, actual }) => (
              <div key={`${scheduled.sourceId}:${scheduled.occurrenceDate}:${actual.sourceId}`} className="min-w-0 space-y-3 rounded-lg bg-muted/50 p-3">
                <OccurrenceDetails entry={scheduled} label="예정" />
                <OccurrenceDetails entry={actual} label="실제" />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    aria-label={`${scheduled.title} ${scheduled.occurrenceDate} 예정과 ${actual.title} ${actual.occurrenceDate} ${formatCurrency(actual.amount)} 다시 검토`}
                    onClick={() => updateLink(scheduled, actual, "clear")}
                  >
                    다시 검토
                  </Button>
                </div>
              </div>
            ))}
          </section>
        )}
      </CardContent>
    </Card>
  );
}

function OccurrenceDetails({ entry, label }: { entry: LedgerOccurrence; label: string }) {
  return (
    <div className="min-w-0 text-xs">
      <p className="break-words font-medium [overflow-wrap:anywhere]">
        <span className="mr-2 text-muted-foreground">{label}</span>
        {entry.title}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
        <time dateTime={entry.occurrenceDate}>{entry.occurrenceDate}</time>
        <span className="break-all tabular-nums">{formatCurrency(entry.amount)}</span>
      </p>
      <LedgerLoanDateNote contractualDate={entry.contractualDate} paymentDate={entry.occurrenceDate} scheduledDate={entry.scheduledDate} />
    </div>
  );
}
