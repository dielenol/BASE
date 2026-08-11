import { isGoogleReauthorizationFailureMessage } from "@/modules/auth/errors";

export type CalendarHealthStatus =
  | "healthy"
  | "disconnected"
  | "permission_lost"
  | "sync_error"
  | "not_configured";

export type CalendarHealth = {
  status: CalendarHealthStatus;
  connected: boolean;
  canReadEvents: boolean;
  canScheduleTasks: boolean;
  title: string;
  message: string;
  lastSyncedAt: string | null;
};

type CalendarHealthInput = {
  googleConnected: boolean;
  failedMutationCount: number;
  calendars: Array<{
    kind: string;
    accessRole: string;
    isSelected: boolean;
    syncState: string;
    syncError: string | null;
    permissionLostAt: Date | string | null;
    lastSyncedAt: Date | string | null;
  }>;
};

export function buildCalendarHealth(input: CalendarHealthInput): CalendarHealth {
  const selectedCalendars = input.calendars.filter((calendar) => calendar.isSelected);
  const lastSyncedAt = input.calendars
    .flatMap((calendar) => calendar.lastSyncedAt ? [new Date(calendar.lastSyncedAt)] : [])
    .sort((left, right) => right.getTime() - left.getTime())[0]
    ?.toISOString() ?? null;
  const permissionLost = selectedCalendars.some(hasCalendarAuthorizationFailure);
  const syncFailed = input.failedMutationCount > 0 || selectedCalendars.some(
    (calendar) => calendar.syncState === "failed" || Boolean(calendar.syncError),
  );
  const canScheduleTasks = input.googleConnected && input.calendars.some(
    (calendar) => calendar.kind === "life_os"
      && calendar.isSelected
      && !hasCalendarAuthorizationFailure(calendar)
      && (calendar.accessRole === "owner" || calendar.accessRole === "writer"),
  );

  if (!input.googleConnected) {
    return {
      status: "disconnected",
      connected: false,
      canReadEvents: false,
      canScheduleTasks: false,
      title: "Google Calendar 연결이 필요합니다",
      message: "일정을 확인하거나 작업을 배치하려면 설정에서 Google Calendar를 연결해주세요.",
      lastSyncedAt,
    };
  }
  if (permissionLost) {
    return {
      status: "permission_lost",
      connected: true,
      canReadEvents: false,
      canScheduleTasks: false,
      title: "Calendar 권한을 다시 연결해주세요",
      message: "권한이 만료되어 최신 일정을 확인하거나 작업을 배치할 수 없습니다.",
      lastSyncedAt,
    };
  }
  if (syncFailed) {
    return {
      status: "sync_error",
      connected: true,
      canReadEvents: selectedCalendars.length > 0,
      canScheduleTasks,
      title: "일부 일정이 동기화되지 않았습니다",
      message: "표시된 일정이 최신이 아닐 수 있습니다. 설정에서 동기화 상태를 확인해주세요.",
      lastSyncedAt,
    };
  }
  if (selectedCalendars.length === 0) {
    return {
      status: "not_configured",
      connected: true,
      canReadEvents: false,
      canScheduleTasks: false,
      title: "표시할 캘린더를 선택해주세요",
      message: "연결은 완료됐지만 선택된 캘린더가 없어 일정을 표시할 수 없습니다.",
      lastSyncedAt,
    };
  }
  if (!canScheduleTasks) {
    return {
      status: "not_configured",
      connected: true,
      canReadEvents: true,
      canScheduleTasks: false,
      title: "작업 배치 캘린더를 선택해주세요",
      message: "일정은 확인할 수 있지만 작업 배치에는 쓰기 가능한 Life OS 캘린더가 필요합니다.",
      lastSyncedAt,
    };
  }
  return {
    status: "healthy",
    connected: true,
    canReadEvents: true,
    canScheduleTasks,
    title: "Calendar 연결 정상",
    message: "선택한 Google Calendar가 정상적으로 연결되어 있습니다.",
    lastSyncedAt,
  };
}

export function hasCalendarAuthorizationFailure(calendar: {
  permissionLostAt: Date | string | null;
  syncError: string | null;
}) {
  return Boolean(calendar.permissionLostAt)
    || needsGoogleCalendarReauthorization(calendar);
}

export function needsGoogleCalendarReauthorization(calendar: {
  syncError: string | null;
}) {
  return isGoogleReauthorizationFailureMessage(calendar.syncError);
}
