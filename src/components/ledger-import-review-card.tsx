"use client";

import { AlertTriangle, CheckCircle2, Loader2, RefreshCcw, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  buildLedgerSourceFreshness,
  formatCurrency,
  type LedgerState,
} from "@/modules/ledger/domain";

const SOURCE_LABELS = {
  "hyundai-card": "현대카드",
  "kb-bank": "KB국민은행",
} as const;

const TOMBSTONE_REASON_LABELS = {
  deleted: "사용자 삭제",
  ignored: "중복 무시",
  cancelled: "승인 취소",
  refunded: "환불",
} as const;

export function LedgerImportReviewCard({ state, today }: { state: LedgerState; today: string }) {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const freshness = buildLedgerSourceFreshness(state.cardSyncs, today);

  function mutate(actionKey: string, path: string, init: RequestInit, successMessage: string) {
    setPendingAction(actionKey);
    startTransition(async () => {
      try {
        await requestJson(path, init, "가져오기 검토 작업을 처리하지 못했습니다.");
        toast.success(successMessage);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "가져오기 검토 작업을 처리하지 못했습니다."));
        router.refresh();
      } finally {
        setPendingAction(null);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>가져오기 상태</CardTitle>
            <CardDescription>소스별 기준일과 중복·무시 항목 검토</CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => mutate("scan", "/api/v1/ledger/duplicates/scan", { method: "POST" }, "기존 원장의 중복 후보를 다시 검사했습니다.")}
          >
            {pendingAction === "scan" ? <Loader2 className="animate-spin" /> : <ScanSearch />}
            중복 검사
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          {freshness.map((item) => {
            const latestSync = state.cardSyncs.find((sync) => sync.source === item.source);
            return (
              <div key={item.source} className="rounded-lg bg-muted/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{SOURCE_LABELS[item.source]}</p>
                  <Badge variant={item.status === "stale" ? "destructive" : "outline"}>
                    {item.status === "never" ? "가져오기 없음" : item.elapsedDays === null ? "기준일 없음" : `${item.elapsedDays}일 경과`}
                  </Badge>
                </div>
                <dl className="mt-2 grid grid-cols-[74px_1fr] gap-x-2 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">마지막 실행</dt>
                  <dd>{formatImportedAt(item.lastImportedAt)}</dd>
                  <dt className="text-muted-foreground">데이터 기준</dt>
                  <dd>{item.latestApprovedDate ?? "확인 불가"}</dd>
                  {latestSync && (
                    <>
                      <dt className="text-muted-foreground">처리 결과</dt>
                      <dd>신규 {latestSync.importedCount} · 중복 {latestSync.skippedCount} · 정합성 {latestSync.reconciledCount ?? 0} · 미매칭 {latestSync.pendingReconciliationCount ?? 0}</dd>
                    </>
                  )}
                </dl>
              </div>
            );
          })}
        </div>

        {state.duplicateCandidates.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium"><AlertTriangle className="size-4 text-amber-500" />중복 의심 {state.duplicateCandidates.length}건</div>
            <div className="max-h-96 space-y-2 overflow-y-auto">
            {state.duplicateCandidates.map((candidate) => (
              <div key={candidate.id} className="rounded-lg bg-muted/50 p-3 text-xs">
                <p className="font-medium">{candidate.candidateEntry?.title ?? "삭제된 후보"} · {candidate.candidateEntry ? formatCurrency(candidate.candidateEntry.amount) : "-"}</p>
                <p className="mt-1 text-muted-foreground">{candidate.reason} · 비교 대상 {candidate.existingEntry?.title ?? "없음"}</p>
                <div className="mt-2 flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => mutate(`keep-${candidate.id}`, `/api/v1/ledger/duplicates/${candidate.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "keep" }) }, "두 거래를 모두 유지했습니다.")}>{pendingAction === `keep-${candidate.id}` && <Loader2 className="animate-spin" />}둘 다 유지</Button>
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => mutate(`ignore-${candidate.id}`, `/api/v1/ledger/duplicates/${candidate.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "ignore" }) }, "중복 후보를 무시 목록으로 옮겼습니다.")}>{pendingAction === `ignore-${candidate.id}` && <Loader2 className="animate-spin" />}후보 무시</Button>
                </div>
              </div>
            ))}
            </div>
          </section>
        )}

        {state.importTombstones.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="size-4 text-emerald-500" />재가져오기 무시 {state.importTombstones.length}건</div>
            <div className="max-h-96 space-y-2 overflow-y-auto">
            {state.importTombstones.map((item) => (
              <div key={item.id} className="flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.title} · {formatCurrency(item.amount)}</p>
                  <p className="mt-1 text-muted-foreground">{item.date} · {TOMBSTONE_REASON_LABELS[item.reason]}{item.reconciliationStatus === "pending" ? " · 원거래 미매칭" : item.reconciliationStatus === "matched" ? " · 매칭 완료" : ""}</p>
                </div>
                {(item.reason === "deleted" || item.reason === "ignored") && <Button type="button" size="icon-sm" variant="ghost" aria-label={`${item.title} 다시 가져오기 허용`} title="무시 목록에서 제거" disabled={pending} onClick={() => mutate(`restore-${item.id}`, `/api/v1/ledger/tombstones/${item.id}`, { method: "DELETE" }, "다음 파일 가져오기부터 이 거래를 다시 허용합니다.")}>{pendingAction === `restore-${item.id}` ? <Loader2 className="animate-spin" /> : <RefreshCcw />}</Button>}
              </div>
            ))}
            </div>
          </section>
        )}

        {state.duplicateCandidates.length === 0 && state.importTombstones.length === 0 && (
          <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">검토 대기 중인 중복이나 재가져오기 무시 항목이 없습니다.</p>
        )}
      </CardContent>
    </Card>
  );
}

function formatImportedAt(value: Date | string | null | undefined) {
  if (!value) return "실행 기록 없음";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "확인 불가";
  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}
