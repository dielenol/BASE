import { addDays, addMonths, format, parseISO, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Loader2, Settings } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { CalendarBoard } from "@/components/calendar-board";
import { CalendarEventDialog } from "@/components/calendar-event-dialog";
import { CalendarHealthBanner } from "@/components/calendar-health-banner";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PageHeader } from "@/components/page-header";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { pageGuides } from "@/content/page-guides";
import { startOfZonedDay } from "@/lib/time-zone";
import { measureServerOperation } from "@/lib/server-performance";
import { requirePageUser } from "@/modules/auth/page";
import { getCalendarHealth, listCalendarEvents, listCalendars } from "@/modules/calendar/repository";
import { getDateKey } from "@/modules/tasks/domain";
import { listSchedulableTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "캘린더" };
type CalendarRows = Awaited<ReturnType<typeof listCalendars>>;

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const view = params.view === "day" || params.view === "month" ? params.view : "week";
  const now = new Date();
  const todayKey = getDateKey(now, user.timeZone);
  const today = parseISO(todayKey);
  const requestedDate = typeof params.date === "string" ? parseISO(params.date) : today;
  const anchor = Number.isNaN(requestedDate.getTime()) ? today : requestedDate;
  const rangeStart = view === "day"
    ? startOfDay(anchor)
    : view === "month"
      ? startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 })
      : startOfWeek(anchor, { weekStartsOn: 1 });
  const daysCount = view === "day" ? 1 : view === "month" ? 42 : 7;
  const rangeEnd = addDays(rangeStart, daysCount);
  const queryStart = startOfZonedDay(format(rangeStart, "yyyy-MM-dd"), user.timeZone);
  const queryEnd = startOfZonedDay(format(rangeEnd, "yyyy-MM-dd"), user.timeZone);
  const calendarsPromise = measureServerOperation("calendar.calendars", () =>
    listCalendars(user.id),
  );
  const healthPromise = measureServerOperation("calendar.health", () =>
    getCalendarHealth(user.id, calendarsPromise),
  );
  const boardDataPromise = measureServerOperation("calendar.board_data", () =>
    loadCalendarBoardData(user.id, queryStart, queryEnd),
  );
  const days = Array.from(
    { length: daysCount },
    (_, index) => format(addDays(rangeStart, index), "yyyy-MM-dd"),
  );
  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const previous = step ? addDays(anchor, -step) : addMonths(anchor, -1);
  const next = step ? addDays(anchor, step) : addMonths(anchor, 1);
  const title = view === "month"
    ? format(anchor, "yyyy년 M월")
    : view === "day"
      ? format(anchor, "M월 d일")
      : `${format(rangeStart, "M월 d일")} – ${format(addDays(rangeEnd, -1), "M월 d일")}`;
  const isToday = format(anchor, "yyyy-MM-dd") === todayKey;

  return (
    <>
      <PageHeader
        eyebrow="Google Calendar"
        title={title}
        description="가족 일정은 분홍색, Life OS 시간 블록은 보라색입니다. 작업을 눌러 시간을 고르거나 30분 단위 시간축으로 끌어 놓으세요."
        guide={pageGuides.calendar}
        actions={(
          <>
            <Button variant="outline" size="icon" asChild>
              <IntentPrefetchLink href="/settings" aria-label="캘린더 설정">
                <Settings />
              </IntentPrefetchLink>
            </Button>
            <Suspense fallback={<Button disabled><Loader2 className="animate-spin" />일정</Button>}>
              <CalendarCreateAction calendarsPromise={calendarsPromise} timeZone={user.timeZone} />
            </Suspense>
          </>
        )}
      />
      <Suspense fallback={null}>
        <CalendarHealthNotice healthPromise={healthPromise} timeZone={user.timeZone} />
      </Suspense>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" asChild>
            <IntentPrefetchLink
              href={`/calendar?view=${view}&date=${format(previous, "yyyy-MM-dd")}`}
              aria-label="이전"
            >
              <PendingLinkIndicator fallback={<ChevronLeft />} />
            </IntentPrefetchLink>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <IntentPrefetchLink href={`/calendar?view=${view}`} aria-current={isToday ? "date" : undefined}>
              오늘
              <PendingLinkIndicator className="size-3.5" />
            </IntentPrefetchLink>
          </Button>
          <Button variant="outline" size="icon-sm" asChild>
            <IntentPrefetchLink
              href={`/calendar?view=${view}&date=${format(next, "yyyy-MM-dd")}`}
              aria-label="다음"
            >
              <PendingLinkIndicator fallback={<ChevronRight />} />
            </IntentPrefetchLink>
          </Button>
        </div>
        <div className="flex rounded-lg border bg-card p-0.5">
          {(["day", "week", "month"] as const).map((item) => (
            <Button key={item} size="sm" variant={view === item ? "default" : "ghost"} asChild>
              <IntentPrefetchLink href={`/calendar?view=${item}&date=${format(anchor, "yyyy-MM-dd")}`} aria-current={view === item ? "page" : undefined}>
                {item === "day" ? "일" : item === "week" ? "주" : "월"}
                <PendingLinkIndicator className="size-3.5" />
              </IntentPrefetchLink>
            </Button>
          ))}
        </div>
      </div>
      <Suspense fallback={<CalendarBoardSkeleton view={view} />}>
        <CalendarContent
          boardDataPromise={boardDataPromise}
          calendarsPromise={calendarsPromise}
          healthPromise={healthPromise}
          days={days}
          timeZone={user.timeZone}
          view={view}
          initialNow={now.toISOString()}
          initialEventId={typeof params.eventId === "string" ? params.eventId : undefined}
        />
      </Suspense>
    </>
  );
}

async function CalendarHealthNotice({
  healthPromise,
  timeZone,
}: {
  healthPromise: ReturnType<typeof getCalendarHealth>;
  timeZone: string;
}) {
  const health = await healthPromise;
  if (health.status === "healthy") return null;
  return <div className="mb-4"><CalendarHealthBanner health={health} timeZone={timeZone} /></div>;
}

async function loadCalendarBoardData(userId: string, queryStart: Date, queryEnd: Date) {
  const [events, taskRows] = await Promise.all([
    listCalendarEvents(userId, queryStart, queryEnd),
    listSchedulableTasks(userId),
  ]);

  return { events, taskRows };
}

async function CalendarCreateAction({
  calendarsPromise,
  timeZone,
}: {
  calendarsPromise: Promise<CalendarRows>;
  timeZone: string;
}) {
  const calendarRows = await calendarsPromise;
  return (
    <CalendarEventDialog
      calendars={calendarRows.filter((calendar) => calendar.isSelected).map((calendar) => ({
        id: calendar.id,
        name: calendar.name,
        kind: calendar.kind,
        accessRole: calendar.accessRole,
      }))}
      timeZone={timeZone}
    />
  );
}

async function CalendarContent({
  boardDataPromise,
  calendarsPromise,
  healthPromise,
  days,
  timeZone,
  view,
  initialNow,
  initialEventId,
}: {
  boardDataPromise: ReturnType<typeof loadCalendarBoardData>;
  calendarsPromise: Promise<CalendarRows>;
  healthPromise: ReturnType<typeof getCalendarHealth>;
  days: string[];
  timeZone: string;
  view: "day" | "week" | "month";
  initialNow: string;
  initialEventId?: string;
}) {
  const [{ events, taskRows }, calendarRows, health] = await Promise.all([
    boardDataPromise,
    calendarsPromise,
    healthPromise,
  ]);

  return (
    <CalendarBoard
      view={view}
      days={days}
      events={events.map((event) => ({
        ...event,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
      }))}
      tasks={taskRows}
      calendars={calendarRows.filter((calendar) => calendar.isSelected).map((calendar) => ({
        id: calendar.id,
        name: calendar.name,
        color: calendar.color,
        kind: calendar.kind,
        isSelected: calendar.isSelected,
      }))}
      health={health}
      timeZone={timeZone}
      initialNow={initialNow}
      initialEventId={initialEventId}
    />
  );
}

function CalendarBoardSkeleton({ view }: { view: "day" | "week" | "month" }) {
  const columns = view === "day" ? 1 : 7;
  const rows = view === "month" ? 6 : 3;

  return (
    <div
      data-calendar-board-loading="true"
      aria-label="캘린더 데이터 불러오는 중"
      className="overflow-hidden rounded-xl border bg-card p-4"
    >
      <div className="mb-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-5" />
        ))}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns * rows }, (_, index) => (
          <Skeleton key={index} className={view === "month" ? "h-20" : "h-36"} />
        ))}
      </div>
    </div>
  );
}
