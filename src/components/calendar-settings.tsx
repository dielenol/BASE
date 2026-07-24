"use client";

import { CloudCog, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type CalendarSetting = {
  id: string;
  name: string;
  kind: "family" | "life_os" | "visible";
  accessRole: string;
  color: string;
  isSelected: boolean;
  syncState: string;
  syncError: string | null;
  lastSyncedAt: Date | null;
};

export function CalendarSettings({
  calendars,
  googleConnected,
  failedMutationCount,
  connectionAction,
}: {
  calendars: CalendarSetting[];
  googleConnected: boolean;
  failedMutationCount: number;
  connectionAction: ReactNode;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string>();
  const [pending, startTransition] = useTransition();

  function connect() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/v1/calendars", { method: "POST" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast.error(payload.message ?? "캘린더 목록을 가져오지 못했습니다.");
          return;
        }
        toast.success("캘린더 목록을 새로 가져왔습니다. 동기화는 자동으로 이어집니다.");
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      }
    });
  }

  function update(calendarId: string, isSelected: boolean) {
    setPendingId(calendarId);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/v1/calendars/${calendarId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ isSelected }),
        });
        if (!response.ok) {
          toast.error("캘린더 표시 설정을 바꾸지 못했습니다.");
          return;
        }
        toast.success(isSelected ? "표시를 켰습니다. 동기화를 시작합니다." : "표시를 껐습니다.");
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      } finally {
        setPendingId(undefined);
      }
    });
  }

  function sync(calendarId: string) {
    setPendingId(calendarId);
    startTransition(async () => {
      try {
        const response = await fetch("/api/v1/calendar/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ calendarId }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast.error(payload.message ?? "동기화에 실패했습니다.");
          return;
        }
        toast.success(`${payload.mode === "full" ? "전체" : "증분"} 동기화를 완료했습니다.`);
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      } finally {
        setPendingId(undefined);
      }
    });
  }

  function retryFailed() {
    startTransition(async () => {
      try {
        const response = await fetch("/api/v1/calendar/mutations/retry", {
          method: "POST",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast.error(payload.message ?? "실패한 변경을 다시 시도하지 못했습니다.");
          return;
        }
        toast.success(`${payload.retried ?? 0}개 변경을 다시 동기화합니다.`);
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      }
    });
  }

  return (
    <div className="space-y-4">
      {!googleConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
          <div>
            <p className="text-sm font-medium">Google Calendar 권한이 필요합니다</p>
            <p className="mt-1 text-xs text-muted-foreground">
              기존 일정은 남아 있지만 새 변경을 가져오거나 저장할 수 없습니다.
            </p>
          </div>
          {connectionAction}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-5 text-muted-foreground">
          가족은 공유 일정, 시간 블록은 Life OS 작업 일정입니다.
        </p>
        <div className="flex flex-wrap gap-2">
          {googleConnected && connectionAction}
          {failedMutationCount > 0 && (
            <Button variant="outline" onClick={retryFailed} disabled={pending || !googleConnected}>
              <RotateCcw />
              실패 {failedMutationCount}개 다시 시도
            </Button>
          )}
          <Button onClick={connect} disabled={pending || !googleConnected}>
            {pending ? <Loader2 className="animate-spin" /> : <CloudCog />}
            목록 새로고침
          </Button>
        </div>
      </div>
      {calendars.length === 0 ? <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">연결된 캘린더가 없습니다.</div> : (
        <div className="divide-y rounded-xl border">{calendars.map((calendar) => <div key={calendar.id} className="flex flex-wrap items-center gap-3 p-3"><span className="size-3 rounded-full" style={{ backgroundColor: calendar.color }} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-medium">{calendar.name}</p>{calendar.kind !== "visible" && <Badge variant="outline">{calendar.kind === "family" ? "가족" : "시간 블록"}</Badge>}<Badge variant={calendar.syncState === "synced" ? "secondary" : "outline"}>{syncStateLabel(calendar.syncState)}</Badge></div><p className="mt-1 truncate text-[11px] text-muted-foreground">{accessRoleLabel(calendar.accessRole)}{calendar.lastSyncedAt ? ` · ${new Date(calendar.lastSyncedAt).toLocaleString("ko-KR")}` : " · 동기화 전"}{calendar.syncError ? ` · ${calendar.syncError}` : ""}</p></div><Switch checked={calendar.isSelected} onCheckedChange={(checked) => update(calendar.id, checked)} disabled={!googleConnected || pendingId === calendar.id} aria-label={`${calendar.name} 표시`} /><Button size="icon-sm" variant="ghost" onClick={() => sync(calendar.id)} disabled={!googleConnected || pendingId === calendar.id} aria-label={`${calendar.name} 지금 동기화`}>{pendingId === calendar.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}</Button></div>)}</div>
      )}
    </div>
  );
}

function syncStateLabel(state: string) {
  if (state === "synced") return "동기화됨";
  if (state === "pending") return "대기 중";
  if (state === "conflict") return "충돌";
  if (state === "failed") return "실패";
  return state;
}

function accessRoleLabel(accessRole: string) {
  return accessRole === "writer" || accessRole === "owner" ? "편집 가능" : "읽기 전용";
}
