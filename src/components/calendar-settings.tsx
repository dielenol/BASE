"use client";

import { CloudCog, Loader2, RefreshCw, RadioTower } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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

export function CalendarSettings({ calendars }: { calendars: CalendarSetting[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string>();
  const [pending, startTransition] = useTransition();

  function connect() {
    startTransition(async () => {
      const response = await fetch("/api/v1/calendars", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message ?? "Google Calendar를 연결하지 못했습니다. Google OAuth로 다시 로그인하세요.");
        return;
      }
      toast.success("캘린더 목록을 가져왔습니다.");
      router.refresh();
    });
  }

  function update(calendarId: string, isSelected: boolean) {
    setPendingId(calendarId);
    startTransition(async () => {
      const response = await fetch(`/api/v1/calendars/${calendarId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isSelected }),
      });
      setPendingId(undefined);
      if (!response.ok) {
        toast.error("캘린더 표시 설정을 바꾸지 못했습니다.");
        return;
      }
      router.refresh();
    });
  }

  function sync(calendarId: string) {
    setPendingId(calendarId);
    startTransition(async () => {
      const response = await fetch("/api/v1/calendar/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId }),
      });
      const payload = await response.json().catch(() => ({}));
      setPendingId(undefined);
      if (!response.ok) {
        toast.error(payload.message ?? "동기화에 실패했습니다.");
        return;
      }
      toast.success(`${payload.mode === "full" ? "전체" : "증분"} 동기화를 완료했습니다.`);
      router.refresh();
    });
  }

  function watch(calendarId: string) {
    setPendingId(calendarId);
    startTransition(async () => {
      const response = await fetch("/api/v1/calendar/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId }),
      });
      const payload = await response.json().catch(() => ({}));
      setPendingId(undefined);
      if (!response.ok) {
        toast.error(payload.message ?? "Webhook을 등록하지 못했습니다.");
        return;
      }
      toast.success("Google 변경 알림을 등록했습니다.");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs leading-5 text-muted-foreground">`가족`은 공유 일정, `Life OS`는 작업 시간 블록의 공식 원본입니다.</p><Button onClick={connect} disabled={pending}><CloudCog />Google 캘린더 찾기</Button></div>
      {calendars.length === 0 ? <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">연결된 캘린더가 없습니다.</div> : (
        <div className="divide-y rounded-xl border">{calendars.map((calendar) => <div key={calendar.id} className="flex flex-wrap items-center gap-3 p-3"><span className="size-3 rounded-full" style={{ backgroundColor: calendar.color }} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-medium">{calendar.name}</p>{calendar.kind !== "visible" && <Badge variant="outline">{calendar.kind === "family" ? "가족" : "시간 블록"}</Badge>}<Badge variant={calendar.syncState === "synced" ? "secondary" : "outline"}>{calendar.syncState}</Badge></div><p className="mt-1 truncate text-[11px] text-muted-foreground">{calendar.accessRole}{calendar.lastSyncedAt ? ` · ${new Date(calendar.lastSyncedAt).toLocaleString("ko-KR")}` : " · 동기화 전"}{calendar.syncError ? ` · ${calendar.syncError}` : ""}</p></div><Switch checked={calendar.isSelected} onCheckedChange={(checked) => update(calendar.id, checked)} aria-label={`${calendar.name} 표시`} /><Button size="icon-sm" variant="ghost" onClick={() => sync(calendar.id)} disabled={pendingId === calendar.id} aria-label={`${calendar.name} 동기화`}>{pendingId === calendar.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}</Button>{calendar.isSelected && <Button size="icon-sm" variant="ghost" onClick={() => watch(calendar.id)} disabled={pendingId === calendar.id} aria-label={`${calendar.name} webhook 등록`}><RadioTower /></Button>}</div>)}</div>
      )}
    </div>
  );
}
