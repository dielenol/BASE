import {
  Bell,
  CalendarDays,
  Clock3,
  DatabaseBackup,
  Palette,
  ShieldCheck,
  SmilePlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { signIn } from "@/auth";
import { IntegrationSettings } from "@/components/agent/integration-settings";
import { BackupSettings } from "@/components/backup-settings";
import { CalendarSettings } from "@/components/calendar-settings";
import { CustomEmojiSettings } from "@/components/custom-emoji-settings";
import { DayWindowSettings } from "@/components/day-window-settings";
import { PageHeader } from "@/components/page-header";
import { NotificationSettings, type NotificationSettingsResponse } from "@/components/notification-settings";
import { SettingsHashScroll } from "@/components/settings-hash-scroll";
import { ThemeSettings } from "@/components/theme-settings";
import { TimeZoneSettings } from "@/components/time-zone-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { getServerEnv } from "@/lib/env";
import { measureServerOperation } from "@/lib/server-performance";
import { listAgentIntegrations } from "@/modules/agent-auth/integrations";
import { requirePageUser } from "@/modules/auth/page";
import { listBackups } from "@/modules/backups/service";
import { needsGoogleCalendarReauthorization } from "@/modules/calendar/health";
import { listCalendars } from "@/modules/calendar/repository";
import { listCustomEmojis } from "@/modules/knowledge/custom-emojis";
import { getNotificationOverview } from "@/modules/notifications/repository";
import { getSettingsDiagnostics } from "@/modules/settings/repository";

export const metadata: Metadata = { title: "설정" };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const [calendars, diagnostics, backups, customEmojis, notifications, integrations] = await Promise.all([
    listCalendars(user.id),
    getSettingsDiagnostics(user.id),
    listBackups(user.id, 8),
    listCustomEmojis(user.id),
    // A notification lookup failure falls back to the card's own client load instead of failing the whole page.
    measureServerOperation("settings.notifications", () => getNotificationOverview(user.id)).catch(() => null),
    measureServerOperation("settings.agent-integrations", () => listAgentIntegrations(user.id)).catch(() => null),
  ]);
  const initialNotifications = notifications ? toClientNotificationSettings(notifications) : undefined;
  const initialIntegrations = integrations ? {
    integrations: integrations.map((integration) => ({
      ...integration,
      createdAt: integration.createdAt.toISOString(),
      expiresAt: integration.expiresAt.toISOString(),
      revokedAt: integration.revokedAt?.toISOString() ?? null,
      lastUsedAt: integration.lastUsedAt?.toISOString() ?? null,
    })),
    mcpUrl: new URL("/api/agent/mcp", getServerEnv().APP_URL).href,
  } : undefined;
  const calendarErrors = calendars.filter((calendar) => calendar.syncError || calendar.permissionLostAt).length;
  const needsCalendarReauthorization = calendars.some(needsGoogleCalendarReauthorization);
  const latestCalendarSync = calendars
    .map((calendar) => calendar.lastSyncedAt)
    .filter((value): value is Date => Boolean(value))
    .sort((left, right) => right.getTime() - left.getTime())[0];
  const latestBackup = backups[0];
  const calendarNeedsAttention =
    calendarErrors > 0 ||
    diagnostics.failedCalendarMutations > 0 ||
    diagnostics.expiringCalendarChannels > 0 ||
    diagnostics.missingCalendarChannels > 0;
  const notificationHealthy =
    diagnostics.pushSubscriptions > 0 &&
    diagnostics.notificationDispatchOwner === "worker" &&
    diagnostics.notificationWorkerMode === "active" &&
    diagnostics.notificationWorkerStatus === "healthy" &&
    diagnostics.overdueNotificationJobs === 0 &&
    diagnostics.failedNotificationJobs === 0;
  const notificationStatus = diagnostics.pushSubscriptions === 0
    ? "꺼짐"
    : notificationHealthy
      ? "정상"
      : diagnostics.notificationDispatchOwner !== "worker"
        ? "전환 대기"
        : diagnostics.notificationWorkerMode !== "active"
          ? "활성화 대기"
          : diagnostics.failedNotificationJobs > 0
            ? "실패 확인"
            : diagnostics.overdueNotificationJobs > 0
              ? "전송 지연"
              : "Worker 확인";
  return (
    <>
      <PageHeader eyebrow="연결과 개인 설정" title="설정" description="캘린더·알림·시간대·화면·이모지·백업의 연결 상태와 설정을 관리합니다." guide={pageGuides.settings} />
      <div className="space-y-4">
        <Button asChild variant="outline"><Link href="/settings/recovery">복구함{diagnostics.failedCalendarMutations > 0 ? ` · 조치 필요 ${diagnostics.failedCalendarMutations}개` : ""}</Link></Button>
        <div className="grid gap-3 md:grid-cols-3">
          <StatusCard
            title="캘린더"
            status={!diagnostics.googleConnected ? "연결 필요" : needsCalendarReauthorization ? "권한 재연결" : calendarNeedsAttention ? "조치 필요" : "정상"}
            healthy={diagnostics.googleConnected && !calendarNeedsAttention}
            note={!diagnostics.googleConnected || needsCalendarReauthorization ? "Google Calendar 권한을 다시 연결해주세요." : `${calendars.length}개 · 동기화 대기 ${diagnostics.pendingCalendarMutations}개 · 변경 알림 ${diagnostics.activeCalendarChannels}/${diagnostics.selectedCalendars}${diagnostics.missingCalendarChannels ? ` · 미등록 ${diagnostics.missingCalendarChannels}` : ""}${diagnostics.expiringCalendarChannels ? ` · 갱신 예정 ${diagnostics.expiringCalendarChannels}` : ""}${latestCalendarSync ? ` · 최근 ${formatDate(latestCalendarSync, user.timeZone)}` : ""}`}
          />
          <StatusCard
            title="알림"
            status={notificationStatus}
            healthy={notificationHealthy}
            note={`${diagnostics.pushSubscriptions}개 브라우저 구독 · Worker ${workerStatusLabel(diagnostics.notificationWorkerStatus, diagnostics.notificationWorkerMode)} · 지연 ${diagnostics.overdueNotificationJobs} · 실패 ${diagnostics.failedNotificationJobs}${diagnostics.pushLastUsedAt ? ` · 최근 사용 ${formatDate(diagnostics.pushLastUsedAt, user.timeZone)}` : ""}`}
          />
          <StatusCard
            title="백업"
            status={latestBackup?.verifiedAt ? "검증됨" : latestBackup ? "미검증" : "이력 없음"}
            healthy={Boolean(latestBackup?.verifiedAt)}
            note={latestBackup ? `${formatDate(latestBackup.createdAt, user.timeZone)} · ${formatBytes(latestBackup.byteLength)}` : "수동 백업을 실행해 첫 복구 지점을 만드세요."}
          />
        </div>
        <SettingsCard id="settings-calendar" icon={CalendarDays} title="Google Calendar" description="표시할 캘린더와 연결 상태를 관리합니다. 동기화와 변경 감지는 자동으로 유지됩니다.">
          <CalendarSettings
            calendars={calendars.map((calendar) => ({
              id: calendar.id,
              name: calendar.name,
              kind: calendar.kind,
              accessRole: calendar.accessRole,
              color: calendar.color,
              isSelected: calendar.isSelected,
              syncState: calendar.syncState,
              syncError: calendar.syncError,
              lastSyncedAt: calendar.lastSyncedAt,
            }))}
            googleConnected={diagnostics.googleConnected}
            needsReauthorization={needsCalendarReauthorization}
            failedMutationCount={diagnostics.failedCalendarMutations}
            connectionAction={(
              <GoogleCalendarConnectionAction connected={diagnostics.googleConnected} />
            )}
          />
        </SettingsCard>
        {/* Independent columns: a shared grid row would stretch every short card to the notification card's height. */}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="grid gap-4">
            <SettingsCard id="settings-day-window" icon={Clock3} title="활동 시간" description="Today에서 계획할 수 있는 하루의 시작과 끝을 정합니다."><DayWindowSettings start={user.dayStartTime} end={user.dayEndTime} /></SettingsCard>
            <SettingsCard id="settings-time-zone-section" icon={Clock3} title="시간대" description="Calendar·Today·날짜 계산의 표시 기준입니다."><TimeZoneSettings currentTimeZone={user.timeZone} /></SettingsCard>
            <SettingsCard id="settings-appearance" icon={Palette} title="화면" description="PWA와 웹에서 같은 테마를 사용합니다."><ThemeSettings /></SettingsCard>
            <SettingsCard id="settings-emoji" icon={SmilePlus} title="커스텀 이모지" description="지식과 게임 문서의 : 이모지 메뉴에 내 이미지를 추가합니다."><CustomEmojiSettings initialEmojis={customEmojis} /></SettingsCard>
          </div>
          <div className="grid gap-4">
            <SettingsCard id="settings-notifications" icon={Bell} title="알림" description="Today 요약과 시간 블록 리마인더를 BASE Web Push로 보냅니다."><NotificationSettings timeZone={user.timeZone} initialSettings={initialNotifications} /></SettingsCard>
            <SettingsCard id="settings-backup" icon={DatabaseBackup} title="백업" description="AES-256-GCM 백업 이력, 수동 실행과 preview 기반 복원을 관리합니다."><BackupSettings backups={backups} timeZone={user.timeZone} /></SettingsCard>
            <SettingsCard id="settings-agent" icon={ShieldCheck} title="Codex 연결" description="읽기 전용 연결 토큰과 오늘 정리 실행을 관리합니다."><IntegrationSettings initialSettings={initialIntegrations} initialAsOf={new Date().getTime()} timeZone={user.timeZone} /></SettingsCard>
            <SettingsCard id="settings-security" icon={ShieldCheck} title="보안" description="운영 로그에는 제목, 설명, 금액이나 메모를 기록하지 않습니다."><p className="text-xs leading-5 text-muted-foreground">OAuth 토큰은 서버에서 암호화해 저장하고, API마다 사용자 소유권을 다시 확인합니다. 다른 Google 계정은 allowlist에서 거부됩니다.</p></SettingsCard>
          </div>
        </div>
      </div>
      <SettingsHashScroll />
    </>
  );
}

function GoogleCalendarConnectionAction({ connected }: { connected: boolean }) {
  return (
    <form
      action={async () => {
        "use server";
        await signIn("google", { redirectTo: "/settings" });
      }}
    >
      <Button type="submit" variant={connected ? "outline" : "default"}>
        {connected ? "Google 권한 다시 연결" : "Google Calendar 연결"}
      </Button>
    </form>
  );
}

function StatusCard({ title, status, healthy, note }: { title: string; status: string; healthy: boolean; note: string }) {
  return <Card className="py-0"><CardContent className="p-4"><div className="flex items-center justify-between"><p className="text-sm font-medium">{title}</p><Badge variant={healthy ? "secondary" : "outline"}>{status}</Badge></div><p className="mt-2 text-xs leading-5 text-muted-foreground">{note}</p></CardContent></Card>;
}

function SettingsCard({ id, icon: Icon, title, description, children }: { id: string; icon: typeof CalendarDays; title: string; description: string; children: React.ReactNode }) {
  return <Card id={id} className="scroll-mt-6"><CardHeader><div className="flex items-start gap-3"><div className="grid size-9 place-items-center rounded-xl bg-muted"><Icon className="size-4" /></div><div><CardTitle>{title}</CardTitle><CardDescription className="mt-1">{description}</CardDescription></div></div></CardHeader><CardContent>{children}</CardContent></Card>;
}

/** Matches the GET response's date format before crossing the client boundary, so the card renders complete on the server. */
function toClientNotificationSettings(notifications: Awaited<ReturnType<typeof getNotificationOverview>>): NotificationSettingsResponse {
  return {
    ...notifications,
    preferences: {
      ...notifications.preferences,
      todayDigest: {
        ...notifications.preferences.todayDigest,
        todayAcknowledgedAt: notifications.preferences.todayDigest.todayAcknowledgedAt?.toISOString() ?? null,
        schedules: notifications.preferences.todayDigest.schedules.map((schedule) => ({
          ...schedule,
          latestJob: schedule.latestJob ? {
            ...schedule.latestJob,
            scheduledAt: schedule.latestJob.scheduledAt.toISOString(),
            completedAt: schedule.latestJob.completedAt?.toISOString() ?? null,
          } : null,
        })),
      },
    },
    diagnostics: {
      ...notifications.diagnostics,
      worker: notifications.diagnostics.worker ? {
        ...notifications.diagnostics.worker,
        lastScanAt: notifications.diagnostics.worker.lastScanAt?.toISOString() ?? null,
        lastSuccessAt: notifications.diagnostics.worker.lastSuccessAt?.toISOString() ?? null,
        lastErrorAt: notifications.diagnostics.worker.lastErrorAt?.toISOString() ?? null,
      } : null,
      recentFailures: notifications.diagnostics.recentFailures.map((failure) => ({
        ...failure,
        status: failure.status === "dead" ? "dead" : "partial",
        scheduledAt: failure.scheduledAt.toISOString(),
      })),
    },
  };
}

function formatDate(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone }).format(value);
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))}KB`;
  return `${(value / 1024 / 1024).toFixed(1)}MB`;
}

function workerStatusLabel(status: string, mode: string | null) {
  if (mode === "shadow") return "Shadow";
  if (status === "healthy") return "정상";
  if (status === "degraded") return "오류";
  return "연결 전";
}
