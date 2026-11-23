import { addDays } from "date-fns";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Inbox,
  Landmark,
  Sparkles,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { CalendarHealthBanner } from "@/components/calendar-health-banner";
import { LearningOverviewCard } from "@/components/learning-overview-card";
import { PageHeader } from "@/components/page-header";
import { TaskList } from "@/components/task-list";
import { TodayCheckIn } from "@/components/today-check-in";
import { TodayHabits } from "@/components/habits/today-habits";
import { TodayAgent } from "@/components/agent/today-agent";
import { TodayPlanner } from "@/components/today-planner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { pageGuides } from "@/content/page-guides";
import { measureServerOperation } from "@/lib/server-performance";
import { startOfZonedDay } from "@/lib/time-zone";
import { requirePageUser } from "@/modules/auth/page";
import { buildFreeTimeSlots, getBusyMinutes, getRemainingPlanningWindow } from "@/modules/calendar/layout";
import { getCalendarHealth, listCalendarEvents } from "@/modules/calendar/repository";
import {
  buildLedgerAnalytics,
  formatCurrency,
  getAccountingMonthKey,
  getMonthEnd,
} from "@/modules/ledger/domain";
import {
  buildCashflowProjection,
  normalizeAvailableItems,
} from "@/modules/ledger/cashflow";
import { getLedgerAnalyticsReadPeriod } from "@/modules/ledger/read-period";
import { readAvailableItems, readLedgerPeriodState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";
import { listTodayTaskOverview } from "@/modules/tasks/repository";
import { getTodayDigestAcknowledgement } from "@/modules/notifications/repository";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage({ searchParams }: PageProps<"/today">) {
  const [user, params] = await Promise.all([requirePageUser(), searchParams]);
  const now = new Date();
  const todayKey = getDateKey(now, user.timeZone);
  const tomorrowKey = getDateKey(addDays(now, 1), user.timeZone);
  const dayStart = startOfZonedDay(todayKey, user.timeZone);
  const dayEnd = startOfZonedDay(tomorrowKey, user.timeZone);
  const tasksPromise = measureServerOperation("today.tasks", () =>
    loadTodayTasks(user.id, todayKey, user.timeZone, now),
  );
  const calendarPromise = measureServerOperation("today.calendar", () =>
    loadTodayCalendar(user.id, dayStart, dayEnd),
  );
  const ledgerPromise = measureServerOperation("today.ledger", () =>
    loadTodayLedger(user.id, todayKey),
  );
  const acknowledgement = await getTodayDigestAcknowledgement(
    user.id,
    user.timeZone,
    now,
  );
  const notificationJobId = firstSearchParam(params.notificationJobId);
  const hour = Number(new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    hour12: false,
    timeZone: user.timeZone,
  }).format(now));
  const greeting = hour < 12
    ? "좋은 아침이에요"
    : hour < 18
      ? "좋은 오후예요"
      : "오늘도 수고했어요";
  const dayLabel = new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "full",
    timeZone: user.timeZone,
  }).format(now);

  return (
    <>
      <PageHeader
        eyebrow={dayLabel}
        title={`${greeting}, ${user.displayName?.split(" ")[0] ?? "오늘"}`}
        description="오늘의 할 일, 가족 일정, 시간 블록과 가계 흐름을 확인합니다."
        guide={pageGuides.today}
        actions={(
          <>
            <TodayCheckIn
              initialAcknowledgedAt={acknowledgement.acknowledgedAt?.toISOString() ?? null}
              notificationJobId={notificationJobId}
              timeZone={user.timeZone}
            />
            <Button variant="outline" asChild>
              <Link href="/review"><Sparkles />주간 리뷰</Link>
            </Button>
          </>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <div className="order-2 xl:order-1 xl:col-span-2">
          <Suspense fallback={<TodayStatsSkeleton />}>
            <TodayStats
              tasksPromise={tasksPromise}
              calendarPromise={calendarPromise}
              ledgerPromise={ledgerPromise}
            />
          </Suspense>
        </div>

        <div className="order-1 xl:order-2">
          <Suspense fallback={<TodayPlannerSkeleton />}>
            <TodayPlan
              tasksPromise={tasksPromise}
              calendarPromise={calendarPromise}
              now={now}
              dayStartTime={user.dayStartTime}
              dayEndTime={user.dayEndTime}
              today={todayKey}
              tomorrow={tomorrowKey}
              timeZone={user.timeZone}
            />
          </Suspense>
        </div>

        <div className="order-3 grid gap-4">
          <TodayAgent />
          <Suspense fallback={<TodaySideCardSkeleton rows={2} />}>
            <TodayHabits userId={user.id} timeZone={user.timeZone} now={now} />
          </Suspense>
          <Suspense fallback={null}>
            <TodayInbox tasksPromise={tasksPromise} />
          </Suspense>
          <div id="today-learning" className="grid scroll-mt-6">
            <Suspense fallback={<TodaySideCardSkeleton rows={2} />}>
              <LearningOverviewCard userId={user.id} timeZone={user.timeZone} />
            </Suspense>
          </div>
          <div id="today-calendar" className="grid scroll-mt-6">
            <Suspense fallback={<TodaySideCardSkeleton rows={3} />}>
              <TodayEvents calendarPromise={calendarPromise} timeZone={user.timeZone} />
            </Suspense>
          </div>
          <div id="today-ledger" className="grid scroll-mt-6">
            <Suspense fallback={<TodaySideCardSkeleton rows={2} />}>
              <TodayLedger ledgerPromise={ledgerPromise} today={todayKey} />
            </Suspense>
          </div>
        </div>
      </div>
    </>
  );
}

function firstSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function loadTodayCalendar(userId: string, dayStart: Date, dayEnd: Date) {
  const [events, health] = await Promise.all([
    listCalendarEvents(userId, dayStart, dayEnd),
    getCalendarHealth(userId),
  ]);
  return { events, health };
}

async function loadTodayTasks(
  userId: string,
  today: string,
  timeZone: string,
  now: Date,
) {
  return listTodayTaskOverview(userId, today, timeZone, now);
}

async function loadTodayLedger(userId: string, todayKey: string) {
  const [ledgerState, available] = await Promise.all([
    // Six months of analytics also cover the projection's 62-day card lookback.
    readLedgerPeriodState(userId, getLedgerAnalyticsReadPeriod(getAccountingMonthKey(todayKey)), {
      includeClassificationSuggestions: false,
    }),
    readAvailableItems(userId),
  ]);
  const analytics = buildLedgerAnalytics(ledgerState, getAccountingMonthKey(todayKey));
  const endDate = getMonthEnd(getAccountingMonthKey(todayKey));
  const { summary, excludedRows, excludedPendingCardPayments } = buildCashflowProjection({
    state: ledgerState,
    items: normalizeAvailableItems(available, todayKey),
    startDate: todayKey,
    endDate,
    includeVariableEntries: true,
  });

  // The figure follows the exclusions saved on the available-cash screen, so say so here.
  // Charges paid after the month end have no row in the range but still change the figure.
  const excludedCount = new Set([...excludedRows, ...excludedPendingCardPayments].map((row) => row.sourceId)).size;
  return { analytics, endDate, summary, excludedCount };
}

async function TodayStats({
  tasksPromise,
  calendarPromise,
  ledgerPromise,
}: {
  tasksPromise: ReturnType<typeof loadTodayTasks>;
  calendarPromise: ReturnType<typeof loadTodayCalendar>;
  ledgerPromise: ReturnType<typeof loadTodayLedger>;
}) {
  const [{ todayTaskTotal, completedTaskTotal }, { events, health }, { analytics, endDate, summary, excludedCount }] = await Promise.all([
    tasksPromise,
    calendarPromise,
    ledgerPromise,
  ]);

  return (
    // One strip split by hairlines (the 1px gaps show the border color) reads calmer than four boxes.
    <div data-today-stats className="grid grid-cols-1 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10 min-[380px]:grid-cols-2 xl:grid-cols-4">
      <StatCard
        icon={CheckCircle2}
        label="오늘 할 일"
        value={`${todayTaskTotal}개`}
        note={completedTaskTotal ? `오늘 완료 ${completedTaskTotal}개` : todayTaskTotal ? "하나씩 끝내기" : "깨끗한 하루"}
      />
      <StatCard
        icon={CalendarDays}
        label="오늘 일정"
        value={health.canReadEvents ? `${events.length}개` : "확인 불가"}
        note={health.status === "healthy" ? `${events.filter((event) => event.calendarKind === "family").length}개 가족 일정` : health.title}
      />
      <StatCard
        icon={CircleDollarSign}
        label="이번 회계월 지출"
        value={formatCurrency(analytics.monthlyExpense)}
        note={`수입 대비 ${analytics.monthlyIncome
          ? Math.round((analytics.monthlyExpense / analytics.monthlyIncome) * 100)
          : 0}%`}
      />
      <StatCard
        icon={Landmark}
        label="회계월 말 보유현금"
        value={formatCurrency(summary.finalCashBalance)}
        note={`카드 반영 가용 ${formatCurrency(summary.finalAvailableBalance)} · ${endDate} 기준${excludedCount > 0 ? ` · 원장 ${excludedCount}건 제외` : ""}`}
      />
    </div>
  );
}

async function TodayPlan({
  now,
  dayStartTime,
  dayEndTime,
  tasksPromise,
  calendarPromise,
  today,
  tomorrow,
  timeZone,
}: {
  now: Date;
  dayStartTime: string;
  dayEndTime: string;
  tasksPromise: ReturnType<typeof loadTodayTasks>;
  calendarPromise: ReturnType<typeof loadTodayCalendar>;
  today: string;
  tomorrow: string;
  timeZone: string;
}) {
  const [{ todayTasks, completedTasks, todayTaskHierarchy, completedTaskTotal, hiddenDemand }, { events, health }] = await Promise.all([tasksPromise, calendarPromise]);
  const busyEvents = health.canReadEvents ? events.filter((event) => event.busy) : [];
  const window = getRemainingPlanningWindow(today, timeZone, dayStartTime, dayEndTime, now);
  const busyMinutes = getBusyMinutes(busyEvents, today, timeZone, window.startMinute, window.endMinute);
  const freeSlots = buildFreeTimeSlots(busyEvents, today, timeZone, window.startMinute, window.endMinute, 5);

  return (
    <TodayPlanner
      key={today}
      tasks={todayTasks}
      completedTasks={completedTasks}
      completedTaskTotal={completedTaskTotal}
      hiddenDemand={hiddenDemand}
      hierarchyContext={todayTaskHierarchy}
      freeSlots={freeSlots}
      busyMinutes={busyMinutes}
      scheduledBlocks={health.canReadEvents
        ? events.flatMap((event) => event.taskId && event.timeBlockId && event.endsAt > now
          ? [{ taskId: event.taskId, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString() }]
          : [])
        : []}
      calendarAvailable={health.canReadEvents}
      canScheduleTasks={health.canScheduleTasks}
      workMinutes={window.workMinutes}
      workHoursLabel={`${dayStartTime}–${dayEndTime}`}
      today={today}
      tomorrow={tomorrow}
      timeZone={timeZone}
    />
  );
}

async function TodayEvents({
  calendarPromise,
  timeZone,
}: {
  calendarPromise: ReturnType<typeof loadTodayCalendar>;
  timeZone: string;
}) {
  const { events, health } = await calendarPromise;
  const timeFormatter = new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>오늘 일정</CardTitle>
        <CardDescription>Google Calendar 기준</CardDescription>
        <CardAction><Button variant="ghost" size="sm" asChild><Link href="/calendar">열기 <ArrowRight /></Link></Button></CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        <CalendarHealthBanner health={health} timeZone={timeZone} compact />
        {!health.canReadEvents
          ? <p className="px-3 py-4 text-center text-xs leading-5 text-muted-foreground">연결 상태를 해결하면 오늘 일정을 확인할 수 있습니다.</p>
          : events.length === 0
            ? <EmptyState icon={CalendarDays} title="오늘 일정이 없습니다" description="가족 일정 또는 시간 블록을 추가하세요." />
            : events.map((event) => (
              <div key={event.id} className="flex items-start gap-3 rounded-lg bg-muted/50 p-3">
                <div className="mt-0.5 h-9 w-1 rounded-full" style={{ backgroundColor: event.calendarColor }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-medium">{event.title}</p>
                    {event.calendarKind === "family" && <Users className="size-3.5 text-pink-500" />}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {event.allDay ? "종일" : timeFormatter.format(event.startsAt)} · {event.calendarName}
                  </p>
                </div>
                {event.syncState !== "synced" && <Badge variant="outline">{event.syncState}</Badge>}
              </div>
            ))}
      </CardContent>
    </Card>
  );
}

async function TodayLedger({
  ledgerPromise,
  today,
}: {
  ledgerPromise: ReturnType<typeof loadTodayLedger>;
  today: string;
}) {
  const { analytics } = await ledgerPromise;

  return (
    <Card>
      <CardHeader>
        <CardTitle>가계 스냅샷</CardTitle>
        <CardDescription>{getAccountingMonthKey(today)} 회계월 합계</CardDescription>
        <CardAction><Button variant="ghost" size="sm" asChild><Link href="/ledger">열기 <ArrowRight /></Link></Button></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="mb-2 flex justify-between text-xs">
            <span className="text-muted-foreground">수입 - 고정비</span>
            <span className="font-medium">{formatCurrency(analytics.freeCashAfterFixed)}</span>
          </div>
          <Progress value={analytics.monthlyIncome
            ? Math.max(0, Math.min(100, (analytics.freeCashAfterFixed / analytics.monthlyIncome) * 100))
            : 0}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MiniMetric label="수입" value={formatCurrency(analytics.monthlyIncome)} />
          <MiniMetric label="고정비" value={formatCurrency(analytics.fixedExpense)} />
        </div>
        <p className="text-[11px] leading-5 text-muted-foreground">
          반복지출·대출 포함 · 전체 지출 반영 후 {formatCurrency(analytics.monthlyCashFlow)}
        </p>
      </CardContent>
    </Card>
  );
}

async function TodayInbox({
  tasksPromise,
}: {
  tasksPromise: ReturnType<typeof loadTodayTasks>;
}) {
  const { inboxTasks, inboxTaskHierarchy } = await tasksPromise;
  if (inboxTasks.length === 0) return null;

  return (
    <Card className="border-amber-200/80 dark:border-amber-900/80">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>정리 대기</CardTitle>
          <Badge variant="outline" className="gap-1 border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <Inbox aria-hidden="true" className="size-3" />확인 필요 {inboxTasks.length}개
          </Badge>
        </div>
        <CardDescription>오늘 시작 전에 분류할 인박스</CardDescription>
        <CardAction><Button variant="ghost" size="sm" asChild><Link href="/inbox">정리하기 <ArrowRight /></Link></Button></CardAction>
      </CardHeader>
      <CardContent className="px-5">
        <TaskList
          tasks={inboxTasks}
          compact
          hierarchyContext={inboxTaskHierarchy}
        />
      </CardContent>
    </Card>
  );
}

function TodayStatsSkeleton() {
  return (
    <div
      data-today-stats-loading="true"
      aria-label="Today 요약 불러오는 중"
      className="grid grid-cols-1 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10 min-[380px]:grid-cols-2 xl:grid-cols-4"
    >
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="space-y-2 bg-card p-4 sm:p-5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function TodayPlannerSkeleton() {
  return (
    <Card data-today-planner-loading="true" aria-label="오늘 계획 불러오는 중">
      <CardHeader><Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-52" /></CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-64 w-full" />
      </CardContent>
    </Card>
  );
}

function TodaySideCardSkeleton({ rows }: { rows: number }) {
  return (
    <Card aria-label="Today 카드 불러오는 중">
      <CardHeader><Skeleton className="h-5 w-28" /><Skeleton className="h-4 w-36" /></CardHeader>
      <CardContent className="space-y-2">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-14 w-full" />
        ))}
      </CardContent>
    </Card>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof CheckCircle2;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="min-w-0 bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs leading-4 text-muted-foreground">{label}</p>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </div>
      <p className="mt-2 break-words text-xl font-semibold tracking-[-0.03em] tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/60 p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold">{value}</p>
    </div>
  );
}
