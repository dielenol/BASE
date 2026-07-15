import { addDays, addMonths, format, parseISO, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CalendarBoard } from "@/components/calendar-board";
import { CalendarEventDialog } from "@/components/calendar-event-dialog";
import { PageHeader } from "@/components/page-header";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { Button } from "@/components/ui/button";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listCalendarEvents, listCalendars } from "@/modules/calendar/repository";
import { getDateKey } from "@/modules/tasks/domain";
import { listTasks } from "@/modules/tasks/repository";
import { startOfZonedDay } from "@/lib/time-zone";

export const metadata: Metadata = { title: "캘린더" };

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const view = params.view === "day" || params.view === "month" ? params.view : "week";
  const today = parseISO(getDateKey(new Date(), user.timeZone));
  const requestedDate = typeof params.date === "string" ? parseISO(params.date) : today;
  const anchor = Number.isNaN(requestedDate.getTime()) ? today : requestedDate;
  const rangeStart = view === "day" ? startOfDay(anchor) : view === "month" ? startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }) : startOfWeek(anchor, { weekStartsOn: 1 });
  const daysCount = view === "day" ? 1 : view === "month" ? 42 : 7;
  const rangeEnd = addDays(rangeStart, daysCount);
  const queryStart = startOfZonedDay(format(rangeStart, "yyyy-MM-dd"), user.timeZone);
  const queryEnd = startOfZonedDay(format(rangeEnd, "yyyy-MM-dd"), user.timeZone);
  const [events, taskRows, calendarRows] = await Promise.all([
    listCalendarEvents(user.id, queryStart, queryEnd),
    listTasks(user.id, { view: "all", limit: 200 }),
    listCalendars(user.id),
  ]);
  const days = Array.from({ length: daysCount }, (_, index) => format(addDays(rangeStart, index), "yyyy-MM-dd"));
  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const previous = step ? addDays(anchor, -step) : addMonths(anchor, -1);
  const next = step ? addDays(anchor, step) : addMonths(anchor, 1);
  const title = view === "month" ? format(anchor, "yyyy년 M월") : view === "day" ? format(anchor, "M월 d일") : `${format(rangeStart, "M월 d일")} – ${format(addDays(rangeEnd, -1), "M월 d일")}`;

  return (
    <>
      <PageHeader eyebrow="Google Calendar" title={title} description="가족 일정은 분홍색, Life OS 시간 블록은 보라색입니다. 작업을 30분 단위 시간축으로 끌어 놓으세요." guide={pageGuides.calendar} actions={<><Button variant="outline" size="icon" asChild><Link href="/settings" aria-label="캘린더 설정"><Settings /></Link></Button><CalendarEventDialog calendars={calendarRows} timeZone={user.timeZone} /></>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1"><Button variant="outline" size="icon-sm" asChild><Link href={`/calendar?view=${view}&date=${format(previous, "yyyy-MM-dd")}`} aria-label="이전"><PendingLinkIndicator fallback={<ChevronLeft />} /></Link></Button><Button variant="outline" size="sm" asChild><Link href={`/calendar?view=${view}`}>오늘<PendingLinkIndicator className="size-3.5" /></Link></Button><Button variant="outline" size="icon-sm" asChild><Link href={`/calendar?view=${view}&date=${format(next, "yyyy-MM-dd")}`} aria-label="다음"><PendingLinkIndicator fallback={<ChevronRight />} /></Link></Button></div>
        <div className="flex rounded-lg border bg-card p-0.5">{(["day", "week", "month"] as const).map((item) => <Button key={item} size="sm" variant={view === item ? "default" : "ghost"} asChild><Link href={`/calendar?view=${item}&date=${format(anchor, "yyyy-MM-dd")}`}>{item === "day" ? "일" : item === "week" ? "주" : "월"}<PendingLinkIndicator className="size-3.5" /></Link></Button>)}</div>
      </div>
      <CalendarBoard
        view={view}
        days={days}
        events={events.map((event) => ({ ...event, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString() }))}
        tasks={taskRows.filter((task) => task.status !== "done" && task.status !== "canceled" && !task.deletedAt)}
        calendars={calendarRows.map((calendar) => ({ id: calendar.id, name: calendar.name, color: calendar.color, kind: calendar.kind, isSelected: calendar.isSelected }))}
        timeZone={user.timeZone}
      />
    </>
  );
}
