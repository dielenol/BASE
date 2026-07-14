"use client";

import { DndContext, DragEndEvent, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { format } from "date-fns";
import { ko } from "date-fns/locale";
import { CalendarClock, GripVertical, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskListItem } from "@/components/task-list";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { zonedDateTimeToUtc } from "@/lib/time-zone";

type EventItem = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  calendarKind: "family" | "life_os" | "visible";
  calendarName: string;
  calendarColor: string;
  syncState: string;
  timeZone: string;
};

type Placement = { taskId: string; day: string; hour: number };

export function CalendarBoard({
  view,
  days,
  events,
  tasks,
  timeZone,
}: {
  view: "day" | "week" | "month";
  days: string[];
  events: EventItem[];
  tasks: TaskListItem[];
  timeZone: string;
}) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }));
  const [conflict, setConflict] = useState<Placement | null>(null);
  const [pending, startTransition] = useTransition();

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    const target = event.over.data.current as { day?: string; hour?: number } | undefined;
    if (!target?.day) return;
    place({ taskId: String(event.active.id), day: target.day, hour: target.hour ?? 9 }, false);
  }

  function place(placement: Placement, force: boolean) {
    const task = tasks.find((item) => item.id === placement.taskId);
    if (!task) return;
    startTransition(async () => {
      const startsAt = zonedDateTimeToUtc(
        placement.day,
        `${String(placement.hour).padStart(2, "0")}:00:00`,
        timeZone,
      );
      const endsAt = new Date(startsAt.getTime() + (task.durationMinutes ?? 60) * 60_000);
      const response = await fetch("/api/v1/calendar/time-blocks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: task.id, startsAt, endsAt, timeZone, force }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409 && payload.error === "FAMILY_SCHEDULE_CONFLICT") {
        setConflict(placement);
        return;
      }
      if (!response.ok) {
        toast.error(payload.message ?? "시간 블록을 만들지 못했습니다.");
        return;
      }
      setConflict(null);
      toast.success(response.status === 202 ? "시간 블록을 동기화 대기열에 넣었습니다." : "Life OS 캘린더에 시간 블록을 만들었습니다.");
      router.refresh();
    });
  }

  return (
    <DndContext id="calendar-board" sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="h-fit rounded-xl border bg-card p-3">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">배치할 작업</h2><Badge variant="outline">{tasks.length}</Badge></div>
          <div className="space-y-2">{tasks.slice(0, 30).map((task) => <DraggableTask key={task.id} task={task} />)}{tasks.length === 0 && <p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">활성 작업이 없습니다. 인박스를 정리한 뒤 여기로 드래그하세요.</p>}</div>
        </aside>
        {view === "month" ? <MonthGrid days={days} events={events} pending={pending} timeZone={timeZone} /> : <TimeGrid days={days} events={events} pending={pending} timeZone={timeZone} />}
      </div>
      <AlertDialog open={Boolean(conflict)} onOpenChange={(open) => !open && setConflict(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>가족 일정과 겹칩니다</AlertDialogTitle><AlertDialogDescription>같은 시간에 가족 일정이 있습니다. 내용을 확인한 뒤에도 필요하면 이 시간에 강제로 배치할 수 있습니다.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>다른 시간 선택</AlertDialogCancel><AlertDialogAction onClick={() => conflict && place(conflict, true)}>그래도 배치</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}

function DraggableTask({ task }: { task: TaskListItem }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id });
  return (
    <button
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn("flex w-full items-start gap-2 rounded-lg border bg-background p-2.5 text-left shadow-sm transition", isDragging && "z-50 opacity-70 shadow-xl")}
      {...listeners}
      {...attributes}
    >
      <GripVertical className="mt-0.5 size-3.5 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-xs font-medium leading-4">{task.title}</span><span className="mt-1 block text-[10px] text-muted-foreground">{task.durationMinutes ?? 60}분</span></span>
    </button>
  );
}

function TimeGrid({ days, events, pending, timeZone }: { days: string[]; events: EventItem[]; pending: boolean; timeZone: string }) {
  const hours = Array.from({ length: 13 }, (_, index) => index + 8);
  return (
    <div className={cn("overflow-x-auto rounded-xl border bg-card", pending && "pointer-events-none opacity-70")}>
      <div className="min-w-[760px]" style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(100px, 1fr))` }}>
        <div className="sticky left-0 z-20 border-b bg-card" />
        {days.map((day) => <div key={day} className="border-b border-l p-3 text-center"><p className="text-xs font-semibold">{format(new Date(`${day}T12:00:00`), "E", { locale: ko })}</p><p className="mt-1 text-lg font-semibold">{Number(day.slice(8))}</p></div>)}
        <div className="sticky left-0 z-20 border-b bg-card px-2 py-2 text-[10px] text-muted-foreground">종일</div>
        {days.map((day) => <div key={`all-${day}`} className="min-h-12 border-b border-l p-1">{events.filter((event) => event.allDay && eventDay(event, timeZone) === day).map((event) => <EventChip key={event.id} event={event} />)}</div>)}
        {hours.flatMap((hour) => [
          <div key={`label-${hour}`} className="sticky left-0 z-20 h-14 border-b bg-card px-2 pt-1 text-[10px] text-muted-foreground">{String(hour).padStart(2, "0")}:00</div>,
          ...days.map((day) => <TimeSlot key={`${day}-${hour}`} day={day} hour={hour} events={events.filter((event) => !event.allDay && eventDay(event, timeZone) === day && eventHour(event, timeZone) === hour)} />),
        ])}
      </div>
    </div>
  );
}

function TimeSlot({ day, hour, events }: { day: string; hour: number; events: EventItem[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot-${day}-${hour}`, data: { day, hour } });
  return <div ref={setNodeRef} className={cn("h-14 border-b border-l p-1 transition-colors", isOver && "bg-violet-100 dark:bg-violet-950")}>{events.map((event) => <EventChip key={event.id} event={event} />)}</div>;
}

function MonthGrid({ days, events, pending, timeZone }: { days: string[]; events: EventItem[]; pending: boolean; timeZone: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card", pending && "pointer-events-none opacity-70")}>
      <div className="grid grid-cols-7 border-b bg-muted/30">{["월", "화", "수", "목", "금", "토", "일"].map((day) => <div key={day} className="p-2 text-center text-[11px] font-medium text-muted-foreground">{day}</div>)}</div>
      <div className="grid grid-cols-7">{days.map((day) => <MonthDay key={day} day={day} events={events.filter((event) => eventDay(event, timeZone) === day)} />)}</div>
    </div>
  );
}

function MonthDay({ day, events }: { day: string; events: EventItem[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}`, data: { day, hour: 9 } });
  return <div ref={setNodeRef} className={cn("min-h-28 border-b border-r p-1.5 transition-colors", isOver && "bg-violet-100 dark:bg-violet-950")}><p className="mb-1 text-xs font-medium">{Number(day.slice(8))}</p><div className="space-y-1">{events.slice(0, 3).map((event) => <EventChip key={event.id} event={event} />)}{events.length > 3 && <p className="px-1 text-[10px] text-muted-foreground">+{events.length - 3}개</p>}</div></div>;
}

function EventChip({ event }: { event: EventItem }) {
  return (
    <div className="flex min-w-0 items-center gap-1 rounded px-1.5 py-1 text-[10px] leading-3 text-white" style={{ backgroundColor: event.calendarColor }} title={`${event.title} · ${event.calendarName}`}>
      {event.calendarKind === "family" ? <Users className="size-2.5" /> : <CalendarClock className="size-2.5" />}
      <span className="truncate">{event.title}</span>
      {event.syncState !== "synced" && <span aria-label={event.syncState}>•</span>}
    </div>
  );
}

function eventDay(event: EventItem, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(event.startsAt));
}

function eventHour(event: EventItem, timeZone: string) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date(event.startsAt)),
  );
}
