"use client";

import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { format } from "date-fns";
import { ko } from "date-fns/locale";
import { CalendarClock, GripVertical, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { CalendarEventDialog } from "@/components/calendar-event-dialog";
import type { TaskListItem } from "@/components/task-list";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import { eventOccursOnDay, layoutDayEvents } from "@/modules/calendar/layout";
import type { CalendarDisplayEvent } from "@/modules/calendar/types";

type CalendarFilter = {
  id: string;
  name: string;
  color: string;
  kind: "family" | "life_os" | "visible";
  isSelected: boolean;
};

type Placement = {
  type: "task" | "block";
  day: string;
  minute: number;
  taskId?: string;
  timeBlockId?: string;
  durationMinutes: number;
};

const GRID_START_MINUTE = 6 * 60;
const GRID_END_MINUTE = 24 * 60;
const GRID_HEIGHT = GRID_END_MINUTE - GRID_START_MINUTE;

export function CalendarBoard({
  view,
  days,
  events,
  tasks,
  calendars,
  timeZone,
}: {
  view: "day" | "week" | "month";
  days: string[];
  events: CalendarDisplayEvent[];
  tasks: TaskListItem[];
  calendars: CalendarFilter[];
  timeZone: string;
}) {
  const router = useRouter();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const [selectedCalendarIds, setSelectedCalendarIds] = useState(
    calendars.filter((calendar) => calendar.isSelected).map((calendar) => calendar.id),
  );
  const [conflict, setConflict] = useState<Placement | null>(null);
  const [pending, startTransition] = useTransition();
  const filteredEvents = useMemo(
    () => events.filter((event) => selectedCalendarIds.includes(event.calendarId)),
    [events, selectedCalendarIds],
  );

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    const target = event.over.data.current as { day?: string; minute?: number } | undefined;
    const active = event.active.data.current as
      | { type?: "task" | "block"; taskId?: string; timeBlockId?: string; durationMinutes?: number }
      | undefined;
    if (!target?.day || target.minute === undefined || !active?.type) return;
    mutatePlacement(
      {
        type: active.type,
        day: target.day,
        minute: target.minute,
        taskId: active.taskId,
        timeBlockId: active.timeBlockId,
        durationMinutes: active.durationMinutes ?? 60,
      },
      false,
    );
  }

  function mutatePlacement(placement: Placement, force: boolean) {
    startTransition(async () => {
      const startsAt = minuteToUtc(placement.day, placement.minute, timeZone);
      const endsAt = new Date(startsAt.getTime() + placement.durationMinutes * 60_000);
      const movingBlock = placement.type === "block";
      const response = await fetch(
        movingBlock
          ? `/api/v1/calendar/time-blocks/${placement.timeBlockId}`
          : "/api/v1/calendar/time-blocks",
        {
          method: movingBlock ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(movingBlock ? {} : { taskId: placement.taskId }),
            startsAt,
            endsAt,
            timeZone,
            force,
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409 && payload.error === "FAMILY_SCHEDULE_CONFLICT") {
        setConflict(placement);
        return;
      }
      if (!response.ok) {
        toast.error(payload.message ?? "시간 블록을 변경하지 못했습니다.");
        return;
      }
      setConflict(null);
      toast.success(
        response.status === 202
          ? "Google 동기화 대기열에 반영했습니다."
          : movingBlock
            ? "시간 블록을 이동했습니다."
            : "시간 블록을 만들었습니다.",
      );
      router.refresh();
    });
  }

  return (
    <DndContext id="calendar-board" sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="grid h-fit gap-4">
          <div className="rounded-xl border bg-card p-3">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">캘린더</h2><Badge variant="outline">{selectedCalendarIds.length}</Badge></div>
            <div className="space-y-2">{calendars.map((calendar) => <label key={calendar.id} className="flex items-center gap-2 text-xs"><Checkbox checked={selectedCalendarIds.includes(calendar.id)} onCheckedChange={(checked) => setSelectedCalendarIds((current) => checked === true ? [...new Set([...current, calendar.id])] : current.filter((id) => id !== calendar.id))} /><span className="size-2.5 rounded-full" style={{ backgroundColor: calendar.color }} /><span className="truncate">{calendar.name}</span></label>)}</div>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">배치할 작업</h2><Badge variant="outline">{tasks.length}</Badge></div>
            <div className="space-y-2">{tasks.slice(0, 30).map((task) => <DraggableTask key={task.id} task={task} />)}{tasks.length === 0 && <p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">활성 작업이 없습니다. 인박스를 정리한 뒤 여기로 드래그하세요.</p>}</div>
          </div>
        </aside>
        {view === "month" ? (
          <MonthGrid days={days} events={filteredEvents} pending={pending} timeZone={timeZone} />
        ) : (
          <TimeGrid days={days} events={filteredEvents} pending={pending} timeZone={timeZone} />
        )}
      </div>
      <AlertDialog open={Boolean(conflict)} onOpenChange={(open) => !open && setConflict(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>가족 일정과 겹칩니다</AlertDialogTitle><AlertDialogDescription>같은 시간에 가족 일정이 있습니다. 내용을 확인한 뒤에도 필요하면 이 시간에 강제로 배치할 수 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>다른 시간 선택</AlertDialogCancel><AlertDialogAction onClick={() => conflict && mutatePlacement(conflict, true)}>그래도 배치</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}

function DraggableTask({ task }: { task: TaskListItem }) {
  const durationMinutes = task.durationMinutes ?? 60;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `task:${task.id}`,
    data: { type: "task", taskId: task.id, durationMinutes },
  });
  return (
    <button ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} className={cn("flex w-full items-start gap-2 rounded-lg border bg-background p-2.5 text-left shadow-sm transition", isDragging && "z-50 opacity-70 shadow-xl")} {...listeners} {...attributes}>
      <GripVertical className="mt-0.5 size-3.5 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="line-clamp-2 text-xs font-medium leading-4">{task.title}</span><span className="mt-1 block text-[10px] text-muted-foreground">{durationMinutes}분</span></span>
    </button>
  );
}

function TimeGrid({ days, events, pending, timeZone }: { days: string[]; events: CalendarDisplayEvent[]; pending: boolean; timeZone: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border bg-card", pending && "opacity-70")}>
      <div className="min-w-[760px]">
        <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(100px, 1fr))` }}>
          <div className="sticky left-0 z-20 border-b bg-card" />
          {days.map((day) => <div key={day} className="border-b border-l p-3 text-center"><p className="text-xs font-semibold">{format(new Date(`${day}T12:00:00`), "E", { locale: ko })}</p><p className="mt-1 text-lg font-semibold">{Number(day.slice(8))}</p></div>)}
          <div className="sticky left-0 z-20 border-b bg-card px-2 py-2 text-[10px] text-muted-foreground">종일</div>
          {days.map((day) => <div key={`all-${day}`} className="min-h-12 space-y-1 border-b border-l p-1">{events.filter((event) => event.allDay && eventOccursOnDay(event, day, timeZone)).map((event) => <EventChip key={event.id} event={event} timeZone={timeZone} />)}</div>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(100px, 1fr))` }}>
          <TimeLabels />
          {days.map((day) => <DayColumn key={day} day={day} events={events} timeZone={timeZone} />)}
        </div>
      </div>
    </div>
  );
}

function TimeLabels() {
  return <div className="sticky left-0 z-20 bg-card" style={{ height: GRID_HEIGHT }}>{Array.from({ length: 19 }, (_, index) => index + 6).map((hour) => <div key={hour} className="absolute w-full border-t px-2 pt-1 text-[10px] text-muted-foreground" style={{ top: (hour - 6) * 60 }}>{String(hour).padStart(2, "0")}:00</div>)}</div>;
}

function DayColumn({ day, events, timeZone }: { day: string; events: CalendarDisplayEvent[]; timeZone: string }) {
  const dayEvents = events.filter((event) => !event.allDay && eventOccursOnDay(event, day, timeZone));
  const positions = layoutDayEvents(dayEvents, day, timeZone, GRID_START_MINUTE, GRID_END_MINUTE);
  return (
    <div className="relative border-l" style={{ height: GRID_HEIGHT }}>
      {Array.from({ length: (GRID_END_MINUTE - GRID_START_MINUTE) / 30 }, (_, index) => <DropSlot key={index} day={day} minute={GRID_START_MINUTE + index * 30} />)}
      {Array.from({ length: 19 }, (_, index) => <div key={index} className="pointer-events-none absolute w-full border-t" style={{ top: index * 60 }} />)}
      {positions.map((position) => {
        const event = dayEvents.find((item) => item.id === position.id);
        return event ? <PositionedEvent key={event.id} event={event} position={position} timeZone={timeZone} /> : null;
      })}
    </div>
  );
}

function DropSlot({ day, minute }: { day: string; minute: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot-${day}-${minute}`, data: { day, minute } });
  return <div ref={setNodeRef} className={cn("absolute z-0 w-full transition-colors", isOver && "bg-violet-100 dark:bg-violet-950")} style={{ top: minute - GRID_START_MINUTE, height: 30 }} />;
}

function PositionedEvent({ event, position, timeZone }: { event: CalendarDisplayEvent; position: ReturnType<typeof layoutDayEvents>[number]; timeZone: string }) {
  const duration = Math.max(15, Math.round((new Date(event.endsAt).getTime() - new Date(event.startsAt).getTime()) / 60_000));
  const width = 100 / position.columnCount;
  const left = position.column * width;
  if (event.timeBlockId) {
    return <DraggableEvent event={event} top={position.topMinutes} height={position.durationMinutes} left={left} width={width} duration={duration} timeZone={timeZone} />;
  }
  return <EventBox event={event} top={position.topMinutes} height={position.durationMinutes} left={left} width={width} timeZone={timeZone} />;
}

function DraggableEvent({ event, top, height, left, width, duration, timeZone }: { event: CalendarDisplayEvent; top: number; height: number; left: number; width: number; duration: number; timeZone: string }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `block:${event.timeBlockId}`, data: { type: "block", timeBlockId: event.timeBlockId, durationMinutes: duration } });
  return <div ref={setNodeRef} className={cn("absolute z-10", isDragging && "z-50 opacity-75")} style={{ top, height: Math.max(24, height), left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, transform: CSS.Translate.toString(transform) }}><CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="h-full w-full overflow-hidden rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white shadow-sm" style={{ backgroundColor: event.calendarColor }}><span className="block truncate font-medium">{event.title}</span><span className="mt-0.5 block truncate opacity-80">{formatTime(event.startsAt, timeZone)}–{formatTime(event.endsAt, timeZone)}</span></button>} /><button type="button" aria-label={`${event.title} 이동`} className="absolute right-0 top-0 grid size-5 cursor-grab place-items-center rounded-bl bg-black/20 text-white" {...listeners} {...attributes}><GripVertical className="size-3" /></button></div>;
}

function EventBox({ event, top, height, left, width, timeZone }: { event: CalendarDisplayEvent; top: number; height: number; left: number; width: number; timeZone: string }) {
  return <div className="absolute z-10" style={{ top, height: Math.max(24, height), left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }}><CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="h-full w-full overflow-hidden rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white shadow-sm" style={{ backgroundColor: event.calendarColor }}><span className="block truncate font-medium">{event.title}</span><span className="mt-0.5 block truncate opacity-80">{formatTime(event.startsAt, timeZone)}–{formatTime(event.endsAt, timeZone)}</span></button>} /></div>;
}

function MonthGrid({ days, events, pending, timeZone }: { days: string[]; events: CalendarDisplayEvent[]; pending: boolean; timeZone: string }) {
  return <div className={cn("overflow-hidden rounded-xl border bg-card", pending && "opacity-70")}><div className="grid grid-cols-7 border-b bg-muted/30">{["월", "화", "수", "목", "금", "토", "일"].map((day) => <div key={day} className="p-2 text-center text-[11px] font-medium text-muted-foreground">{day}</div>)}</div><div className="grid grid-cols-7">{days.map((day) => <MonthDay key={day} day={day} events={events.filter((event) => eventOccursOnDay(event, day, timeZone))} timeZone={timeZone} />)}</div></div>;
}

function MonthDay({ day, events, timeZone }: { day: string; events: CalendarDisplayEvent[]; timeZone: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}`, data: { day, minute: 9 * 60 } });
  return <div ref={setNodeRef} className={cn("min-h-28 border-b border-r p-1.5 transition-colors", isOver && "bg-violet-100 dark:bg-violet-950")}><p className="mb-1 text-xs font-medium">{Number(day.slice(8))}</p><div className="space-y-1">{events.slice(0, 3).map((event) => <EventChip key={event.id} event={event} timeZone={timeZone} />)}{events.length > 3 && <p className="px-1 text-[10px] text-muted-foreground">+{events.length - 3}개</p>}</div></div>;
}

function EventChip({ event, timeZone }: { event: CalendarDisplayEvent; timeZone: string }) {
  return <CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="flex w-full min-w-0 items-center gap-1 rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white" style={{ backgroundColor: event.calendarColor }} title={`${event.title} · ${event.calendarName}`}>{event.calendarKind === "family" ? <Users className="size-2.5" /> : <CalendarClock className="size-2.5" />}<span className="truncate">{event.title}</span>{event.syncState !== "synced" && <span aria-label={event.syncState}>•</span>}</button>} />;
}

function minuteToUtc(day: string, minute: number, timeZone: string) {
  const hour = Math.floor(minute / 60);
  const remainder = minute % 60;
  return zonedDateTimeToUtc(day, `${String(hour).padStart(2, "0")}:${String(remainder).padStart(2, "0")}:00`, timeZone);
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}
