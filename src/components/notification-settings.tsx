"use client";

import { BellRing, Clock3, Loader2, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { PushSettings } from "@/components/push-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

const leadOptions = [5, 10, 15, 30, 60] as const;

type NotificationSettingsResponse = {
  preferences: {
    todayDigest: { enabled: boolean; localTime: string };
    timeBlockReminder: { enabled: boolean; leadMinutes: number };
  };
  diagnostics: {
    activeSubscriptions: number;
    dispatchOwner: "legacy" | "paused" | "worker";
    worker: {
      status: string;
      mode: string;
      lastScanAt: string | null;
      lastSuccessAt: string | null;
      lastErrorAt: string | null;
      lastErrorCode: string | null;
      sourceRevision: string | null;
    } | null;
    jobs: { pending: number; overdue: number; dead: number; partial: number };
    recentFailures: Array<{
      id: string;
      kind: string;
      status: "dead" | "partial";
      scheduledAt: string;
      lastErrorCode: string | null;
    }>;
  };
};

export function NotificationSettings({ timeZone }: { timeZone: string }) {
  const [settings, setSettings] = useState<NotificationSettingsResponse>();
  const [digestTime, setDigestTime] = useState("10:00");
  const [pendingAction, setPendingAction] = useState<string>();
  const [loading, startLoading] = useTransition();

  const loadSettings = useCallback(() => {
    startLoading(async () => {
      try {
        const next = await requestJson<NotificationSettingsResponse>(
          "/api/v1/notifications/preferences",
          undefined,
          "알림 설정을 불러오지 못했습니다.",
        );
        setSettings(next);
        setDigestTime(next.preferences.todayDigest.localTime);
      } catch (error) {
        toast.error(getClientRequestMessage(error, "알림 설정을 불러오지 못했습니다."));
      }
    });
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function updatePreference(
    action: string,
    body:
      | { kind: "today_digest"; enabled: boolean; localTime: string }
      | { kind: "time_block_reminder"; enabled: boolean; leadMinutes: number },
    successMessage: string,
  ) {
    setPendingAction(action);
    try {
      await requestJson("/api/v1/notifications/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }, "알림 설정을 저장하지 못했습니다.");
      toast.success(successMessage);
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "알림 설정을 저장하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  async function sendTest() {
    setPendingAction("test");
    try {
      await requestJson("/api/v1/notifications/test", { method: "POST" }, "테스트 알림을 예약하지 못했습니다.");
      toast.success("테스트 알림을 예약했습니다.");
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "테스트 알림을 예약하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  async function retry(jobId: string) {
    setPendingAction(`retry:${jobId}`);
    try {
      await requestJson(`/api/v1/notifications/jobs/${jobId}/retry`, { method: "POST" }, "알림을 다시 예약하지 못했습니다.");
      toast.success("실패한 알림을 다시 예약했습니다.");
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "알림을 다시 예약하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  const diagnostics = settings?.diagnostics;
  const workerHealthy =
    diagnostics?.dispatchOwner === "worker" &&
    diagnostics.worker?.mode === "active" &&
    diagnostics.worker.status === "healthy";

  return (
    <div className="space-y-5">
      <PushSettings onSubscriptionChange={loadSettings} />
      <Separator />
      {!settings ? (
        <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          알림 설정을 확인하고 있습니다.
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><BellRing className="size-4" /><p className="text-sm font-medium">시간 블록 리마인더</p></div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">Life OS 시간 블록이 시작되기 전에 알려줍니다.</p>
              </div>
              <Select
                value={String(settings.preferences.timeBlockReminder.leadMinutes)}
                onValueChange={(value) => updatePreference(
                  "time-block-lead",
                  { kind: "time_block_reminder", enabled: settings.preferences.timeBlockReminder.enabled, leadMinutes: Number(value) },
                  `${value}분 전 알림으로 변경했습니다.`,
                )}
                disabled={Boolean(pendingAction)}
              >
                <SelectTrigger aria-label="시간 블록 알림 시각"><SelectValue /></SelectTrigger>
                <SelectContent>{leadOptions.map((minutes) => <SelectItem key={minutes} value={String(minutes)}>{minutes}분 전</SelectItem>)}</SelectContent>
              </Select>
              <Switch
                checked={settings.preferences.timeBlockReminder.enabled}
                onCheckedChange={(enabled) => updatePreference(
                  "time-block-toggle",
                  { kind: "time_block_reminder", enabled, leadMinutes: settings.preferences.timeBlockReminder.leadMinutes },
                  enabled ? "시간 블록 알림을 켰습니다." : "시간 블록 알림을 껐습니다.",
                )}
                disabled={Boolean(pendingAction)}
                aria-label="시간 블록 리마인더 사용"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><Clock3 className="size-4" /><p className="text-sm font-medium">Today 요약</p></div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">오늘 할 일과 연체 작업을 현지 시각 기준으로 한 번 요약합니다.</p>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="notification-digest-time" className="sr-only">Today 요약 시각</Label>
                <Input id="notification-digest-time" className="w-28" type="time" step={300} value={digestTime} onChange={(event) => setDigestTime(event.target.value)} disabled={Boolean(pendingAction)} />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => updatePreference(
                    "digest-time",
                    { kind: "today_digest", enabled: settings.preferences.todayDigest.enabled, localTime: digestTime },
                    `Today 요약을 ${digestTime}에 보내도록 변경했습니다.`,
                  )}
                  disabled={Boolean(pendingAction) || digestTime === settings.preferences.todayDigest.localTime}
                >저장</Button>
              </div>
              <Switch
                checked={settings.preferences.todayDigest.enabled}
                onCheckedChange={(enabled) => updatePreference(
                  "digest-toggle",
                  { kind: "today_digest", enabled, localTime: digestTime },
                  enabled ? "Today 요약을 켰습니다." : "Today 요약을 껐습니다.",
                )}
                disabled={Boolean(pendingAction)}
                aria-label="Today 요약 사용"
              />
            </div>
          </div>
          <div className="rounded-xl bg-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">알림 실행 상태</p>
                <Badge variant={workerHealthy ? "secondary" : "outline"}>{workerStatusLabel(diagnostics?.worker?.status, diagnostics?.worker?.mode)}</Badge>
                <Badge variant="outline">{diagnostics?.dispatchOwner ?? "확인 중"}</Badge>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={loadSettings} disabled={loading || Boolean(pendingAction)}><RefreshCw className={loading ? "animate-spin" : undefined} />새로고침</Button>
                <Button size="sm" onClick={sendTest} disabled={Boolean(pendingAction) || (diagnostics?.activeSubscriptions ?? 0) === 0}>{pendingAction === "test" ? <Loader2 className="animate-spin" /> : <Send />}테스트 발송</Button>
              </div>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              브라우저 구독 {diagnostics?.activeSubscriptions ?? 0}개 · 대기 {diagnostics?.jobs.pending ?? 0} · 지연 {diagnostics?.jobs.overdue ?? 0} · 실패 {diagnostics?.jobs.dead ?? 0} · 부분 실패 {diagnostics?.jobs.partial ?? 0}
              {diagnostics?.worker?.lastSuccessAt ? ` · 최근 성공 ${formatDate(diagnostics.worker.lastSuccessAt, timeZone)}` : " · 성공 이력 없음"}
            </p>
            {diagnostics?.worker?.lastErrorCode && <p className="mt-1 text-xs text-destructive">최근 오류 코드: {diagnostics.worker.lastErrorCode}</p>}
          </div>
          {diagnostics && diagnostics.recentFailures.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">최근 실패</p>
              <div className="divide-y rounded-xl border">
                {diagnostics.recentFailures.map((job) => (
                  <div key={job.id} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-0 flex-1"><p className="text-sm">{notificationKindLabel(job.kind)} · {formatDate(job.scheduledAt, timeZone)}</p><p className="mt-1 text-xs text-muted-foreground">{job.status}{job.lastErrorCode ? ` · ${job.lastErrorCode}` : ""}</p></div>
                    <Button size="sm" variant="outline" onClick={() => retry(job.id)} disabled={Boolean(pendingAction)}>{pendingAction === `retry:${job.id}` ? <Loader2 className="animate-spin" /> : <RotateCcw />}다시 시도</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function workerStatusLabel(status: string | undefined, mode: string | undefined) {
  if (mode === "shadow") return "Shadow";
  if (status === "healthy") return "정상";
  if (status === "degraded") return "오류";
  if (status === "offline") return "연결 끊김";
  return "연결 전";
}

function notificationKindLabel(kind: string) {
  if (kind === "today_digest") return "Today 요약";
  if (kind === "time_block_reminder") return "시간 블록";
  if (kind === "test") return "테스트";
  return "알림";
}

function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(value));
}
