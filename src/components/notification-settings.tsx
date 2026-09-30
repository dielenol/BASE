"use client";

import {
  BellRing,
  CheckCircle2,
  Clock3,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { PushSettings } from "@/components/push-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { TimePicker } from "@/components/ui/time-picker";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

const leadOptions = [5, 10, 15, 30, 60] as const;
const workReminderOptions = [
  { kind: "task_due", key: "taskDue", label: "작업 마감", description: "마감일이 오늘이거나 지난 미완료 작업을 매일 알려줍니다." },
  { kind: "project_review", key: "projectReview", label: "프로젝트 검토", description: "진행 중·보류 프로젝트의 검토 주기가 지나면 매일 알려줍니다." },
] as const;

type DigestSchedule = {
  id: string;
  localTime: string;
  enabled: boolean;
  onlyIfUnacknowledged: boolean;
  latestJob: {
    id: string;
    status: string;
    scheduledAt: string;
    completedAt: string | null;
    lastErrorCode: string | null;
  } | null;
};

export type NotificationSettingsResponse = {
  preferences: {
    todayDigest: {
      enabled: boolean;
      localTime: string;
      todayLocalDate: string;
      todayAcknowledgedAt: string | null;
      schedules: DigestSchedule[];
    };
    timeBlockReminder: { enabled: boolean; leadMinutes: number };
    taskDue: { enabled: boolean; localTime: string };
    projectReview: { enabled: boolean; localTime: string };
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

export function NotificationSettings({ timeZone, initialSettings }: {
  timeZone: string;
  initialSettings?: NotificationSettingsResponse;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [digestTimes, setDigestTimes] = useState<Record<string, string>>(() => Object.fromEntries(
    (initialSettings?.preferences.todayDigest.schedules ?? []).map((schedule) => [schedule.id, schedule.localTime]),
  ));
  const [workReminderTimes, setWorkReminderTimes] = useState(() => ({
    task_due: initialSettings?.preferences.taskDue.localTime ?? "09:00",
    project_review: initialSettings?.preferences.projectReview.localTime ?? "10:00",
  }));
  const [newDigestTime, setNewDigestTime] = useState("14:00");
  const [newDigestOnlyIfUnacknowledged, setNewDigestOnlyIfUnacknowledged] =
    useState(true);
  const [pendingAction, setPendingAction] = useState<string>();
  const [loading, startLoading] = useTransition();

  const applySettings = useCallback((next: NotificationSettingsResponse) => {
    setSettings(next);
    setWorkReminderTimes({ task_due: next.preferences.taskDue.localTime, project_review: next.preferences.projectReview.localTime });
    setDigestTimes(Object.fromEntries(
      next.preferences.todayDigest.schedules.map((schedule) => [schedule.id, schedule.localTime]),
    ));
  }, []);

  const loadSettings = useCallback(() => {
    startLoading(async () => {
      try {
        const next = await requestJson<NotificationSettingsResponse>(
          "/api/v1/notifications/preferences",
          undefined,
          "알림 설정을 불러오지 못했습니다.",
        );
        applySettings(next);
      } catch (error) {
        toast.error(getClientRequestMessage(error, "알림 설정을 불러오지 못했습니다."));
      }
    });
  }, [applySettings]);

  useEffect(() => {
    if (!initialSettings) loadSettings();
  }, [initialSettings, loadSettings]);

  async function updatePreference(
    action: string,
    body:
      | { kind: "today_digest"; enabled: boolean; localTime: string }
      | { kind: "task_due" | "project_review"; enabled: boolean; localTime: string }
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

  async function createDigestSchedule() {
    if (settings?.preferences.todayDigest.schedules.some(
      (schedule) => schedule.localTime === newDigestTime,
    )) {
      toast.error("이미 같은 시각의 Today 요약이 있습니다.");
      return;
    }

    setPendingAction("digest-create");
    try {
      await requestJson("/api/v1/notifications/digest-schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          localTime: newDigestTime,
          enabled: true,
          onlyIfUnacknowledged: newDigestOnlyIfUnacknowledged,
        }),
      }, "Today 요약 시각을 추가하지 못했습니다.");
      toast.success(`${newDigestTime} Today 요약을 추가했습니다.`);
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "Today 요약 시각을 추가하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  async function updateDigestSchedule(
    schedule: DigestSchedule,
    updates: Partial<Pick<DigestSchedule, "localTime" | "enabled" | "onlyIfUnacknowledged">>,
    successMessage: string,
  ) {
    setPendingAction(`digest-update:${schedule.id}`);
    try {
      await requestJson(`/api/v1/notifications/digest-schedules/${schedule.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          localTime: digestTimes[schedule.id] ?? schedule.localTime,
          enabled: schedule.enabled,
          onlyIfUnacknowledged: schedule.onlyIfUnacknowledged,
          ...updates,
        }),
      }, "Today 요약 시각을 저장하지 못했습니다.");
      toast.success(successMessage);
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "Today 요약 시각을 저장하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  async function deleteDigestSchedule(scheduleId: string, localTime: string) {
    setPendingAction(`digest-delete:${scheduleId}`);
    try {
      await requestJson(`/api/v1/notifications/digest-schedules/${scheduleId}`, {
        method: "DELETE",
      }, "Today 요약 시각을 삭제하지 못했습니다.");
      toast.success(`${localTime} Today 요약을 삭제했습니다.`);
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "Today 요약 시각을 삭제하지 못했습니다."));
    } finally {
      setPendingAction(undefined);
    }
  }

  async function updateTodayAcknowledgement(acknowledged: boolean) {
    setPendingAction("digest-acknowledgement");
    try {
      await requestJson("/api/v1/notifications/today/acknowledge", {
        method: acknowledged ? "POST" : "DELETE",
        ...(acknowledged
          ? { headers: { "content-type": "application/json" }, body: "{}" }
          : {}),
      }, acknowledged
        ? "오늘 확인 상태를 저장하지 못했습니다."
        : "오늘 확인 상태를 되돌리지 못했습니다.");
      toast.success(acknowledged ? "오늘 확인을 완료했습니다." : "오늘 확인을 취소했습니다.");
      loadSettings();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "Today 확인 상태를 변경하지 못했습니다."));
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
          {/* Sections are divided by lines; the card is their only frame. */}
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
            <Separator />
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Clock3 className="size-4" /><p className="text-sm font-medium">Today 요약</p></div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    원하는 시각을 여러 개 추가하고 각 시각을 따로 켜거나 끌 수 있습니다. “오늘 확인 후 건너뛰기”를 선택한 시각은 오늘 확인을 마친 뒤 발송하지 않습니다.
                  </p>
                </div>
                <div className="flex h-11 items-center gap-2 sm:h-8">
                  <Label htmlFor="notification-today-digest-enabled" className="text-xs text-muted-foreground">
                    전체 알림
                  </Label>
                  <Switch
                    id="notification-today-digest-enabled"
                    checked={settings.preferences.todayDigest.enabled}
                    onCheckedChange={(enabled) => updatePreference(
                      "digest-toggle",
                      {
                        kind: "today_digest",
                        enabled,
                        localTime: settings.preferences.todayDigest.localTime,
                      },
                      enabled ? "Today 요약을 켰습니다." : "Today 요약을 껐습니다.",
                    )}
                    disabled={Boolean(pendingAction)}
                    aria-label="Today 요약 사용"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <div className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className={settings.preferences.todayDigest.todayAcknowledgedAt ? "size-4 text-emerald-600" : "size-4 text-muted-foreground"} />
                  <span>
                    {settings.preferences.todayDigest.todayAcknowledgedAt
                      ? `오늘 확인 완료 · ${formatTime(settings.preferences.todayDigest.todayAcknowledgedAt, timeZone)}`
                      : "오늘 아직 확인하지 않았습니다."}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateTodayAcknowledgement(
                    !settings.preferences.todayDigest.todayAcknowledgedAt,
                  )}
                  disabled={Boolean(pendingAction)}
                >
                  {pendingAction === "digest-acknowledgement"
                    ? <Loader2 className="animate-spin" />
                    : settings.preferences.todayDigest.todayAcknowledgedAt
                      ? <RotateCcw />
                      : <CheckCircle2 />}
                  {settings.preferences.todayDigest.todayAcknowledgedAt ? "확인 취소" : "오늘 확인 완료"}
                </Button>
              </div>

              <div className="space-y-2">
                {settings.preferences.todayDigest.schedules.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    등록된 요약 시각이 없습니다. 아래에서 첫 시각을 추가해주세요.
                  </p>
                ) : settings.preferences.todayDigest.schedules.map((schedule) => {
                  const draftTime = digestTimes[schedule.id] ?? schedule.localTime;
                  const saving = pendingAction === `digest-update:${schedule.id}`;
                  const deleting = pendingAction === `digest-delete:${schedule.id}`;
                  return (
                    <div key={schedule.id} className="space-y-2 rounded-lg bg-muted/50 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Label htmlFor={`digest-time-${schedule.id}`} className="sr-only">
                          {schedule.localTime} Today 요약 시각
                        </Label>
                        <TimePicker
                          id={`digest-time-${schedule.id}`}
                          ariaLabel={`${schedule.localTime} Today 요약 시각`}
                          className="w-36"
                          value={draftTime}
                          minuteStep={5}
                          onValueChange={(nextTime) => setDigestTimes((current) => ({
                            ...current,
                            [schedule.id]: nextTime,
                          }))}
                          disabled={Boolean(pendingAction)}
                          required
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => updateDigestSchedule(
                            schedule,
                            { localTime: draftTime },
                            `Today 요약을 ${draftTime}에 보내도록 변경했습니다.`,
                          )}
                          disabled={Boolean(pendingAction) || draftTime === schedule.localTime}
                          aria-label={`${schedule.localTime} 시각 저장`}
                        >
                          {saving ? <Loader2 className="animate-spin" /> : <Save />}
                          저장
                        </Button>
                        <div className="flex min-w-fit flex-1 flex-wrap items-center justify-start gap-x-4 gap-y-2 sm:justify-end">
                          <div className="flex h-11 items-center gap-2 sm:h-8">
                            <Label htmlFor={`digest-enabled-${schedule.id}`} className="text-xs text-muted-foreground">
                              알림 사용
                            </Label>
                            <Switch
                              id={`digest-enabled-${schedule.id}`}
                              checked={schedule.enabled}
                              onCheckedChange={(enabled) => updateDigestSchedule(
                                schedule,
                                { enabled },
                                enabled
                                  ? `${schedule.localTime} 알림을 켰습니다.`
                                  : `${schedule.localTime} 알림을 껐습니다.`,
                              )}
                              disabled={Boolean(pendingAction)}
                              aria-label={`${schedule.localTime} 알림 사용`}
                            />
                          </div>
                          <div className="flex h-11 items-center gap-2 sm:h-8">
                            <Checkbox
                              id={`digest-conditional-${schedule.id}`}
                              checked={schedule.onlyIfUnacknowledged}
                              onCheckedChange={(checked) => {
                                const onlyIfUnacknowledged = checked === true;
                                void updateDigestSchedule(
                                  schedule,
                                  { onlyIfUnacknowledged },
                                  onlyIfUnacknowledged
                                    ? `${schedule.localTime} 알림은 오늘 확인 후 건너뜁니다.`
                                    : `${schedule.localTime} 알림은 오늘 확인 여부와 관계없이 보냅니다.`,
                                );
                              }}
                              disabled={Boolean(pendingAction)}
                              aria-label={`${schedule.localTime} 오늘 확인 후 건너뛰기`}
                            />
                            <Label htmlFor={`digest-conditional-${schedule.id}`} className="text-xs text-muted-foreground">
                              오늘 확인 후 건너뛰기
                            </Label>
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => deleteDigestSchedule(schedule.id, schedule.localTime)}
                            disabled={Boolean(pendingAction)}
                            aria-label={`${schedule.localTime} 알림 삭제`}
                          >
                            {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                          </Button>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {schedule.latestJob
                          ? `${notificationJobStatusLabel(schedule.latestJob.status)} · ${formatDate(schedule.latestJob.scheduledAt, timeZone)}`
                          : "예약 이력 없음"}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-end">
                <div className="space-y-1">
                  <Label htmlFor="notification-new-digest-time" className="text-xs">추가할 Today 요약 시각</Label>
                  <TimePicker
                    id="notification-new-digest-time"
                    ariaLabel="추가할 Today 요약 시각"
                    className="w-full"
                    value={newDigestTime}
                    minuteStep={5}
                    onValueChange={setNewDigestTime}
                    disabled={Boolean(pendingAction)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <span className="block text-xs font-medium">발송 조건</span>
                  <div className="flex h-11 items-center gap-2 sm:h-8">
                    <Checkbox
                      id="notification-new-digest-conditional"
                      checked={newDigestOnlyIfUnacknowledged}
                      onCheckedChange={(checked) => setNewDigestOnlyIfUnacknowledged(checked === true)}
                      disabled={Boolean(pendingAction)}
                      aria-label="새 요약 오늘 확인 후 건너뛰기"
                    />
                    <Label htmlFor="notification-new-digest-conditional" className="text-xs text-muted-foreground">
                      오늘 확인 후 건너뛰기
                    </Label>
                  </div>
                </div>
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  onClick={createDigestSchedule}
                  disabled={
                    Boolean(pendingAction)
                    || !newDigestTime
                    || settings.preferences.todayDigest.schedules.length >= 12
                  }
                >
                  {pendingAction === "digest-create" ? <Loader2 className="animate-spin" /> : <Plus />}
                  시각 추가
                </Button>
                {settings.preferences.todayDigest.schedules.length >= 12 ? (
                  <p className="w-full text-xs text-muted-foreground">요약 시각은 최대 12개까지 추가할 수 있습니다.</p>
                ) : null}
              </div>
            </div>
          </div>
          <div className="divide-y border-t">
            {workReminderOptions.map(({ kind, key, label, description }) => {
              const preference = settings.preferences[key];
              const draftTime = workReminderTimes[kind];
              return (
                <div key={kind} className="space-y-3 py-5 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`notification-${kind}-enabled`} className="text-sm">{label}</Label>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
                    </div>
                    <Switch
                      id={`notification-${kind}-enabled`}
                      aria-label={`${label} 알림 사용`}
                      checked={preference.enabled}
                      disabled={Boolean(pendingAction)}
                      onCheckedChange={(enabled) => updatePreference(`${kind}-toggle`, { kind, enabled, localTime: draftTime }, `${label} 알림을 ${enabled ? "켰습니다" : "껐습니다"}.`)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`notification-${kind}-time`} className="text-xs">{label} 알림 시각</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <TimePicker
                        id={`notification-${kind}-time`}
                        ariaLabel={`${label} 알림 시각`}
                        className="w-36"
                        value={draftTime}
                        minuteStep={5}
                        onValueChange={(localTime) => setWorkReminderTimes((current) => ({ ...current, [kind]: localTime }))}
                        disabled={Boolean(pendingAction)}
                        required
                      />
                      <Button type="button" variant="outline" aria-label={`${label} 알림 시각 저장`}
                        disabled={Boolean(pendingAction) || draftTime === preference.localTime}
                        onClick={() => updatePreference(`${kind}-time`, { kind, enabled: preference.enabled, localTime: draftTime }, `${label} 알림 시각을 저장했습니다.`)}>
                        {pendingAction === `${kind}-time` ? <Loader2 className="animate-spin" /> : <Save />}
                        저장
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">항목마다 하루 한 번 알립니다. 변경한 시각은 아직 발송을 시작하지 않은 알림부터 적용됩니다.</p>
                </div>
              );
            })}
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
              <div className="divide-y border-y">
                {diagnostics.recentFailures.map((job) => (
                  <div key={job.id} className="flex flex-wrap items-center gap-3 py-3">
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
  if (kind === "task_due") return "작업 마감";
  if (kind === "project_review") return "프로젝트 검토";
  if (kind === "test") return "테스트";
  return "알림";
}

function notificationJobStatusLabel(status: string) {
  if (status === "pending") return "예약 대기";
  if (status === "processing") return "발송 중";
  if (status === "sent") return "발송 완료";
  if (status === "partial") return "일부 실패";
  if (status === "skipped") return "건너뜀";
  if (status === "canceled") return "취소됨";
  if (status === "dead") return "발송 실패";
  return status;
}

function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(value));
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}
