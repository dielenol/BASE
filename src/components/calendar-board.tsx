"use client";

import {
  DndContext,
  type CollisionDetection,
  type DragEndEvent,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  type Announcements,
  type KeyboardCoordinateGetter,
  closestCorners,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { format } from "date-fns";
import { ko } from "date-fns/locale";
import { CalendarClock, ChevronDown, Clock3, GripVertical, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { CalendarEventDialog } from "@/components/calendar-event-dialog";
import { TaskDurationPicker } from "@/components/task-duration-picker";
import type { TaskListItem } from "@/components/task-list";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TimePicker } from "@/components/ui/time-picker";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJsonResponse,
} from "@/lib/client-request";
import { cn } from "@/lib/utils";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import { eventOccursOnDay, layoutDayEvents } from "@/modules/calendar/layout";
import type { CalendarHealth } from "@/modules/calendar/health";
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

type TaskSchedulingRequest = {
  task: TaskListItem;
  droppedAt?: {
    day: string;
    minute: number;
  };
};

const GRID_START_MINUTE = 6 * 60;
const GRID_END_MINUTE = 24 * 60;
const GRID_HEIGHT = GRID_END_MINUTE - GRID_START_MINUTE;
const calendarCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
};
const calendarKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  if (
    ![
      KeyboardCode.Down,
      KeyboardCode.Right,
      KeyboardCode.Up,
      KeyboardCode.Left,
    ].includes(event.code as KeyboardCode)
  ) {
    return undefined;
  }
  event.preventDefault();
  const {
    active,
    collisionRect,
    droppableContainers,
    droppableRects,
    over,
  } = context;
  if (!active || !collisionRect) return undefined;

  const candidates = droppableContainers.getEnabled().filter((container) => {
    const rect = droppableRects.get(container.id);
    if (!rect) return false;
    if (event.code === KeyboardCode.Down) return rect.top > collisionRect.top;
    if (event.code === KeyboardCode.Up) return rect.top < collisionRect.top;
    if (event.code === KeyboardCode.Right) return rect.left > collisionRect.left;
    return rect.left < collisionRect.left;
  });
  const collisions = closestCorners({
    active,
    collisionRect,
    droppableRects,
    droppableContainers: candidates,
    pointerCoordinates: null,
  });
  const targetId =
    collisions.find((collision) => collision.id !== over?.id)?.id ??
    getFirstCollision(collisions, "id");
  const targetRect = targetId ? droppableRects.get(targetId) : null;
  return targetRect ? { x: targetRect.left, y: targetRect.top } : undefined;
};
const calendarAnnouncements: Announcements = {
  onDragStart({ active }) {
    return `${active.data.current?.title ?? "항목"} 이동을 시작했습니다.`;
  },
  onDragOver({ active, over }) {
    if (!over?.data.current?.day || over.data.current.minute === undefined) {
      return `${active.data.current?.title ?? "항목"}을 놓을 시간을 선택하세요.`;
    }
    return `${over.data.current.day} ${minuteLabel(over.data.current.minute)} 위치입니다.`;
  },
  onDragEnd({ active, over }) {
    return over
      ? `${active.data.current?.title ?? "항목"} 이동을 완료했습니다.`
      : `${active.data.current?.title ?? "항목"} 이동을 취소했습니다.`;
  },
  onDragCancel({ active }) {
    return `${active.data.current?.title ?? "항목"} 이동을 취소했습니다.`;
  },
};

export function CalendarBoard({
  view,
  days,
  events,
  tasks,
  calendars,
  timeZone,
  initialNow,
  health,
  initialEventId,
}: {
  view: "day" | "week" | "month";
  days: string[];
  events: CalendarDisplayEvent[];
  tasks: TaskListItem[];
  calendars: CalendarFilter[];
  timeZone: string;
  initialNow: string;
  health: CalendarHealth;
  initialEventId?: string;
}) {
  const linkedEvent = initialEventId ? events.find((event) => event.id === initialEventId && calendars.some((calendar) => calendar.id === event.calendarId && calendar.isSelected)) : undefined;
  const router = useRouter();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: calendarKeyboardCoordinates }),
  );
  const [selectedCalendarIds, setSelectedCalendarIds] = useState(
    calendars.filter((calendar) => calendar.isSelected).map((calendar) => calendar.id),
  );
  const [taskTrayOpen, setTaskTrayOpen] = useState(false);
  const [taskQuery, setTaskQuery] = useState("");
  const [taskProject, setTaskProject] = useState("");
  const [taskLimit, setTaskLimit] = useState(30);
  const matchingTasks = tasks.filter((task) => (!taskProject || task.projectId === taskProject) && `${task.title} ${task.notes ?? ""}`.toLocaleLowerCase("ko-KR").includes(taskQuery.trim().toLocaleLowerCase("ko-KR")));
  const visibleTasks = matchingTasks.slice(0, taskLimit);
  const taskProjects = [...new Map(tasks.filter((task) => task.projectId).map((task) => [task.projectId!, { value: task.projectId!, label: task.projectName ?? "프로젝트" }])).values()];
  const [conflict, setConflict] = useState<Placement | null>(null);
  const [schedulingTask, setSchedulingTask] = useState<TaskSchedulingRequest | null>(null);
  const [now, setNow] = useState(() => new Date(initialNow));
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const currentDay = dateKeyInTimeZone(now, timeZone);
  const canScheduleTasks = health.canScheduleTasks && calendars.some(
    (calendar) => calendar.kind === "life_os",
  );
  const filteredEvents = useMemo(
    () => {
      const selected = new Set(selectedCalendarIds);
      return events.filter((event) => selected.has(event.calendarId));
    },
    [events, selectedCalendarIds],
  );
  const eventsByDay = useMemo(
    () =>
      new Map(
        days.map((day) => [
          day,
          filteredEvents.filter((event) => eventOccursOnDay(event, day, timeZone)),
        ]),
      ),
    [days, filteredEvents, timeZone],
  );

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    const target = event.over.data.current as { day?: string; minute?: number } | undefined;
    const active = event.active.data.current as
      | { type?: "task" | "block"; taskId?: string; timeBlockId?: string; durationMinutes?: number }
      | undefined;
    if (!target?.day || target.minute === undefined || !active?.type) return;
    if (active.type === "task" && active.durationMinutes === undefined) {
      const task = tasks.find((item) => item.id === active.taskId);
      if (!task) return;
      setSchedulingTask({
        task,
        droppedAt: { day: target.day, minute: target.minute },
      });
      return;
    }
    if (active.durationMinutes === undefined) return;
    mutatePlacement(
      {
        type: active.type,
        day: target.day,
        minute: target.minute,
        taskId: active.taskId,
        timeBlockId: active.timeBlockId,
        durationMinutes: active.durationMinutes,
      },
      false,
    );
  }

  function mutatePlacement(placement: Placement, force: boolean) {
    startTransition(async () => {
      try {
        const startsAt = minuteToUtc(placement.day, placement.minute, timeZone);
        const endsAt = new Date(startsAt.getTime() + placement.durationMinutes * 60_000);
        const movingBlock = placement.type === "block";
        const { status } = await requestJsonResponse(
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
          "시간 블록을 변경하지 못했습니다.",
        );
        setConflict(null);
        toast.success(
          status === 202
            ? "Google 동기화 대기열에 반영했습니다."
            : movingBlock
              ? "시간 블록을 이동했습니다."
              : "시간 블록을 만들었습니다.",
        );
        router.refresh();
      } catch (error) {
        if (
          error instanceof ClientRequestError
          && error.status === 409
          && error.code === "FAMILY_SCHEDULE_CONFLICT"
        ) {
          setConflict(placement);
          return;
        }
        toast.error(getClientRequestMessage(error, "시간 블록을 변경하지 못했습니다."));
      }
    });
  }

  return (
    <>
      {initialEventId && (linkedEvent ? <CalendarEventDialog key={linkedEvent.id} event={linkedEvent} timeZone={timeZone} trigger={null} initialOpen /> : <p role="status" className="mb-4 text-sm text-muted-foreground">선택한 일정을 찾을 수 없습니다.</p>)}
    <DndContext
      id="calendar-board"
      sensors={sensors}
      collisionDetection={calendarCollisionDetection}
      onDragEnd={handleDragEnd}
      accessibility={{
        announcements: calendarAnnouncements,
        screenReaderInstructions: {
          draggable:
            "이동 버튼에서 Enter 또는 Space를 누르고, 방향키로 날짜와 시간을 고른 뒤 다시 Enter 또는 Space를 누르세요. Escape로 취소할 수 있습니다.",
        },
      }}
    >
      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="order-2 grid h-fit gap-4 xl:order-1" data-calendar-sidebar>
          <div className="min-w-0 rounded-xl border bg-card p-3">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">캘린더</h2><Badge variant="outline">{selectedCalendarIds.length}</Badge></div>
            <div className="space-y-2">{calendars.map((calendar) => <label key={calendar.id} className="flex min-h-10 items-center gap-2 text-xs sm:min-h-0"><Checkbox checked={selectedCalendarIds.includes(calendar.id)} onCheckedChange={(checked) => setSelectedCalendarIds((current) => checked === true ? [...new Set([...current, calendar.id])] : current.filter((id) => id !== calendar.id))} /><span className="size-2.5 rounded-full" style={{ backgroundColor: calendar.color }} /><span className="truncate">{calendar.name}</span></label>)}</div>
          </div>
          <div className="min-w-0 rounded-xl border bg-card p-3" data-calendar-task-tray>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 id="calendar-task-tray-title" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">배치할 작업</h2>
                <Badge variant="outline">{matchingTasks.length}/{tasks.length}</Badge>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="xl:hidden"
                aria-expanded={taskTrayOpen}
                aria-controls="calendar-task-tray-content"
                onClick={() => setTaskTrayOpen((open) => !open)}
              >
                {taskTrayOpen ? "접기" : "열기"}
                <ChevronDown className={cn("transition-transform", taskTrayOpen && "rotate-180")} />
              </Button>
            </div>
            <div
              id="calendar-task-tray-content"
              aria-labelledby="calendar-task-tray-title"
              className={cn("mt-3", taskTrayOpen ? "block" : "hidden xl:block")}
            >
              <div className="mb-3 space-y-2"><Label htmlFor="calendar-task-search">배치 작업 검색</Label><Input id="calendar-task-search" value={taskQuery} onChange={(event) => { setTaskQuery(event.target.value); setTaskLimit(30); }} placeholder="작업 제목 또는 메모" /><Label htmlFor="calendar-task-project">프로젝트</Label><SearchableSelect id="calendar-task-project" value={taskProject} onValueChange={(value) => { setTaskProject(value); setTaskLimit(30); }} options={[{ value: "", label: "전체 프로젝트" }, ...taskProjects]} /></div>
              {!canScheduleTasks && <p className="mb-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{health.title} <Link href="/settings" className="font-medium underline underline-offset-2">설정 열기</Link></p>}
              {tasks.length > 0 && canScheduleTasks && <p className="mb-2 text-[11px] leading-4 text-muted-foreground">작업을 누르면 시간을 직접 고를 수 있고, 이동 핸들로 끌어 놓을 수도 있습니다.</p>}
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">{visibleTasks.map((task) => <DraggableTask key={task.id} task={task} disabled={!canScheduleTasks} onSchedule={() => setSchedulingTask({ task })} />)}{matchingTasks.length === 0 && <p className="rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">조건에 맞는 배치 작업이 없습니다.</p>}</div>
              {visibleTasks.length < matchingTasks.length && <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => setTaskLimit((limit) => limit + 30)}>작업 더 보기 ({visibleTasks.length}/{matchingTasks.length})</Button>}
            </div>
          </div>
        </aside>
        <section className="order-1 min-w-0 xl:order-2" aria-label="캘린더 시간표" data-calendar-primary-grid>
          {view === "month" ? (
            <MonthGrid days={days} eventsByDay={eventsByDay} pending={pending} timeZone={timeZone} today={currentDay} />
          ) : (
            <TimeGrid days={days} eventsByDay={eventsByDay} pending={pending} timeZone={timeZone} today={currentDay} now={now} />
          )}
        </section>
      </div>
      {schedulingTask && (
        <TaskPlacementDialog
          key={schedulingTask.task.id}
          task={schedulingTask.task}
          days={days}
          defaultDay={schedulingTask.droppedAt?.day ?? (days.includes(currentDay) ? currentDay : days[0])}
          defaultMinute={schedulingTask.droppedAt?.minute}
          pending={pending}
          onClose={() => setSchedulingTask(null)}
          onPlace={(placement) => {
            setSchedulingTask(null);
            mutatePlacement(placement, false);
          }}
        />
      )}
      <AlertDialog open={Boolean(conflict)} onOpenChange={(open) => !open && setConflict(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>가족 일정과 겹칩니다</AlertDialogTitle><AlertDialogDescription>같은 시간에 가족 일정이 있습니다. 내용을 확인한 뒤에도 필요하면 이 시간에 강제로 배치할 수 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>다른 시간 선택</AlertDialogCancel><AlertDialogAction onClick={() => conflict && mutatePlacement(conflict, true)}>그래도 배치</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </DndContext>
    </>
  );
}

function DraggableTask({
  task,
  disabled,
  onSchedule,
}: {
  task: TaskListItem;
  disabled: boolean;
  onSchedule: () => void;
}) {
  const durationMinutes = task.durationMinutes;
  const canDrag = !disabled;
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: `task:${task.id}`,
    data: { type: "task", taskId: task.id, durationMinutes: durationMinutes ?? undefined, title: task.title },
    disabled: !canDrag,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn(
        // A filled chip inside the bordered tray; it lifts onto a card surface only while dragged.
        "flex w-full items-stretch rounded-lg bg-muted/50 transition",
        disabled && "opacity-50",
        isDragging && "z-50 bg-card opacity-90 shadow-xl ring-1 ring-foreground/10",
      )}
    >
      <button
        type="button"
        onClick={onSchedule}
        disabled={disabled}
        className="min-h-11 min-w-0 flex-1 rounded-l-lg p-2.5 text-left hover:bg-muted disabled:hover:bg-transparent"
        aria-label={`${task.title}, 시간 선택해 배치`}
      >
        <span className="line-clamp-2 text-xs font-medium leading-4">{task.title}</span>
        <span className="mt-1 block text-[10px] text-muted-foreground">{durationMinutes ? `${durationMinutes}분` : "시간 선택 필요"}</span>
      </button>
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={!canDrag}
        className="grid w-11 shrink-0 cursor-grab place-items-center rounded-r-lg text-muted-foreground hover:bg-muted active:cursor-grabbing disabled:cursor-not-allowed disabled:hover:bg-transparent sm:w-9"
        aria-label={
          canDrag && durationMinutes === null
            ? `${task.title}, 캘린더로 이동 후 배치 시간 선택`
            : `${task.title}, 캘린더로 이동`
        }
        {...listeners}
        {...attributes}
      >
        <GripVertical className="size-3.5" />
      </button>
    </div>
  );
}

function TimeGrid({
  days,
  eventsByDay,
  pending,
  timeZone,
  today,
  now,
}: {
  days: string[];
  eventsByDay: ReadonlyMap<string, CalendarDisplayEvent[]>;
  pending: boolean;
  timeZone: string;
  today: string;
  now: Date;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    const currentDay = container?.querySelector<HTMLElement>(`[data-calendar-day="${today}"]`);
    if (!container || !currentDay || container.scrollWidth <= container.clientWidth) return;
    const frame = requestAnimationFrame(() => {
      container.scrollTo({
        left: Math.max(0, currentDay.offsetLeft - (container.clientWidth - currentDay.offsetWidth) / 2),
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [days, today]);

  return (
    <div
      ref={scrollRef}
      className={cn("overflow-x-auto rounded-xl border bg-card", pending && "opacity-70")}
      data-calendar-time-scroll
    >
      <div className="min-w-[760px]">
        <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(100px, 1fr))` }}>
          <div className="sticky left-0 z-20 border-b bg-card" />
          {days.map((day) => <div key={day} data-calendar-day={day} className={cn("border-b border-l p-3 text-center", day === today && "bg-foreground/5 dark:bg-foreground/8")}><p className="text-xs font-semibold">{format(new Date(`${day}T12:00:00`), "E", { locale: ko })}</p><time dateTime={day} aria-current={day === today ? "date" : undefined} className={cn("mx-auto mt-1 block w-fit min-w-8 rounded-full px-2 text-lg font-semibold", day === today && "bg-primary text-primary-foreground")}>{Number(day.slice(8))}</time></div>)}
          <div className="sticky left-0 z-20 border-b bg-card px-2 py-2 text-[10px] text-muted-foreground">종일</div>
          {days.map((day) => <div key={`all-${day}`} className={cn("min-h-12 space-y-1 border-b border-l p-1", day === today && "bg-foreground/3 dark:bg-foreground/5")}>{(eventsByDay.get(day) ?? []).filter((event) => event.allDay).map((event) => <EventChip key={event.id} event={event} timeZone={timeZone} />)}</div>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `52px repeat(${days.length}, minmax(100px, 1fr))` }}>
          <TimeLabels />
          {days.map((day) => <DayColumn key={day} day={day} events={eventsByDay.get(day) ?? []} timeZone={timeZone} today={today} now={now} />)}
        </div>
      </div>
    </div>
  );
}

function TimeLabels() {
  return <div className="sticky left-0 z-20 bg-card" style={{ height: GRID_HEIGHT }}>{Array.from({ length: 19 }, (_, index) => index + 6).map((hour) => <div key={hour} className="absolute w-full border-t px-2 pt-1 text-[10px] text-muted-foreground" style={{ top: (hour - 6) * 60 }}>{String(hour).padStart(2, "0")}:00</div>)}</div>;
}

function DayColumn({
  day,
  events,
  timeZone,
  today,
  now,
}: {
  day: string;
  events: CalendarDisplayEvent[];
  timeZone: string;
  today: string;
  now: Date;
}) {
  const dayEvents = events.filter((event) => !event.allDay);
  const positions = layoutDayEvents(dayEvents, day, timeZone, GRID_START_MINUTE, GRID_END_MINUTE);
  const eventById = new Map(dayEvents.map((event) => [event.id, event]));
  return (
    <div className={cn("relative border-l", day === today && "bg-foreground/2 dark:bg-foreground/4")} style={{ height: GRID_HEIGHT }}>
      {Array.from({ length: (GRID_END_MINUTE - GRID_START_MINUTE) / 30 }, (_, index) => <DropSlot key={index} day={day} minute={GRID_START_MINUTE + index * 30} />)}
      {Array.from({ length: 19 }, (_, index) => <div key={index} className="pointer-events-none absolute w-full border-t" style={{ top: index * 60 }} />)}
      {positions.map((position) => {
        const event = eventById.get(position.id);
        return event ? <PositionedEvent key={event.id} event={event} position={position} timeZone={timeZone} /> : null;
      })}
      {day === today && <CurrentTimeLine now={now} timeZone={timeZone} />}
    </div>
  );
}

function DropSlot({ day, minute }: { day: string; minute: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot-${day}-${minute}`, data: { day, minute } });
  return <div ref={setNodeRef} data-calendar-drop-slot data-calendar-day={day} data-calendar-minute={minute} className={cn("absolute z-0 w-full transition-colors", isOver && "bg-foreground/10 dark:bg-foreground/15")} style={{ top: minute - GRID_START_MINUTE, height: 30 }} />;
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
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `block:${event.timeBlockId}`, data: { type: "block", timeBlockId: event.timeBlockId, durationMinutes: duration, title: event.title } });
  return <div ref={setNodeRef} className={cn("absolute z-10", isDragging && "z-50 opacity-75")} style={{ top, height: Math.max(24, height), left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, transform: CSS.Translate.toString(transform) }}><CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="h-full w-full overflow-hidden rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white shadow-sm" style={{ backgroundColor: event.calendarColor }}><span className="block truncate font-medium">{event.title}</span><span className="mt-0.5 block truncate opacity-80">{formatTime(event.startsAt, timeZone)}–{formatTime(event.endsAt, timeZone)}</span></button>} /><button type="button" aria-label={`${event.title} 이동`} className="absolute right-0 top-0 grid size-5 cursor-grab place-items-center rounded-bl bg-black/20 text-white after:absolute after:-inset-2.5 after:content-['']" {...listeners} {...attributes}><GripVertical className="size-3" /></button></div>;
}

function EventBox({ event, top, height, left, width, timeZone }: { event: CalendarDisplayEvent; top: number; height: number; left: number; width: number; timeZone: string }) {
  return <div className="absolute z-10" style={{ top, height: Math.max(24, height), left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }}><CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="h-full w-full overflow-hidden rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white shadow-sm" style={{ backgroundColor: event.calendarColor }}><span className="block truncate font-medium">{event.title}</span><span className="mt-0.5 block truncate opacity-80">{formatTime(event.startsAt, timeZone)}–{formatTime(event.endsAt, timeZone)}</span></button>} /></div>;
}

function MonthGrid({ days, eventsByDay, pending, timeZone, today }: { days: string[]; eventsByDay: ReadonlyMap<string, CalendarDisplayEvent[]>; pending: boolean; timeZone: string; today: string }) {
  return <div className={cn("overflow-x-auto rounded-xl border bg-card", pending && "opacity-70")}><div className="min-w-[700px]"><div className="grid grid-cols-7 border-b bg-muted/30">{["월", "화", "수", "목", "금", "토", "일"].map((day) => <div key={day} className="p-2 text-center text-[11px] font-medium text-muted-foreground">{day}</div>)}</div><div className="grid grid-cols-7">{days.map((day) => <MonthDay key={day} day={day} events={eventsByDay.get(day) ?? []} timeZone={timeZone} today={today} />)}</div></div></div>;
}

function MonthDay({ day, events, timeZone, today }: { day: string; events: CalendarDisplayEvent[]; timeZone: string; today: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}`, data: { day, minute: 9 * 60 } });
  // The grid's own frame closes the last column and row, so their inner lines would double it.
  return <div ref={setNodeRef} className={cn("min-h-28 border-b border-r p-1.5 transition-colors nth-[7n]:border-r-0 nth-last-[-n+7]:border-b-0", day === today && "bg-foreground/3 dark:bg-foreground/5", isOver && "bg-foreground/10 dark:bg-foreground/15")}><time dateTime={day} aria-current={day === today ? "date" : undefined} className={cn("mb-1 block w-fit rounded-full px-1.5 py-0.5 text-xs font-medium", day === today && "bg-primary text-primary-foreground")}>{Number(day.slice(8))}</time><div className="space-y-1">{events.slice(0, 3).map((event) => <EventChip key={event.id} event={event} timeZone={timeZone} />)}{events.length > 3 && <MonthOverflowDialog day={day} events={events} timeZone={timeZone} />}</div></div>;
}

function MonthOverflowDialog({ day, events, timeZone }: { day: string; events: CalendarDisplayEvent[]; timeZone: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="min-h-10 w-full rounded px-1 py-0.5 text-left text-[10px] text-muted-foreground hover:bg-muted sm:min-h-0" aria-label={`${day} 일정 ${events.length}개 모두 보기`}>
          +{events.length - 3}개 더 보기
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{format(new Date(`${day}T12:00:00`), "M월 d일 EEEE", { locale: ko })}</DialogTitle>
          <DialogDescription>이 날짜에 걸쳐 있는 일정 {events.length}개입니다.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-2 overflow-y-auto">
          {events.map((event) => <EventChip key={event.id} event={event} timeZone={timeZone} />)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EventChip({ event, timeZone }: { event: CalendarDisplayEvent; timeZone: string }) {
  return <CalendarEventDialog event={event} timeZone={timeZone} trigger={<button type="button" className="flex min-h-10 w-full min-w-0 items-center gap-1 rounded px-1.5 py-1 text-left text-[10px] leading-3 text-white sm:min-h-0" style={{ backgroundColor: event.calendarColor }} title={`${event.title} · ${event.calendarName}`}>{event.calendarKind === "family" ? <Users className="size-2.5" /> : <CalendarClock className="size-2.5" />}<span className="truncate">{event.title}</span>{event.syncState !== "synced" && <span aria-label={event.syncState}>•</span>}</button>} />;
}

function TaskPlacementDialog({
  task,
  days,
  defaultDay,
  defaultMinute,
  pending,
  onClose,
  onPlace,
}: {
  task: TaskListItem;
  days: string[];
  defaultDay: string;
  defaultMinute?: number;
  pending: boolean;
  onClose: () => void;
  onPlace: (placement: Placement) => void;
}) {
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState(() => defaultMinute === undefined ? "09:00" : minuteLabel(defaultMinute));
  const [durationMinutes, setDurationMinutes] = useState<number | null>(task.durationMinutes);
  const droppedOnGrid = defaultMinute !== undefined;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [hour, minute] = time.split(":").map(Number);
    const startMinute = hour * 60 + minute;
    if (!day || !Number.isFinite(startMinute) || startMinute < GRID_START_MINUTE || startMinute >= GRID_END_MINUTE) {
      toast.error("06:00부터 23:30 사이의 시간을 선택해주세요.");
      return;
    }
    if (!durationMinutes || durationMinutes < 5 || durationMinutes > 1_440) {
      toast.error("5분 이상 1,440분 이하의 배치 시간을 선택해주세요.");
      return;
    }
    onPlace({
      type: "task",
      taskId: task.id,
      day,
      minute: startMinute,
      durationMinutes,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent preventOutsideDismiss className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{droppedOnGrid ? "소요 시간을 선택" : "작업을 캘린더에 배치"}</DialogTitle>
            <DialogDescription>
              {droppedOnGrid
                ? `${task.title} · ${format(new Date(`${day}T12:00:00`), "M월 d일 EEE", { locale: ko })} ${time}`
                : `${task.title} · ${task.durationMinutes ? `${task.durationMinutes}분` : "배치 시간 선택 필요"}`}
            </DialogDescription>
          </DialogHeader>
          {droppedOnGrid ? (
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">배치 위치</p>
              <p className="mt-1 text-sm font-medium">
                {format(new Date(`${day}T12:00:00`), "M월 d일 EEEE", { locale: ko })} · {time}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="task-placement-day">날짜</Label>
                <Select value={day} onValueChange={setDay}>
                  <SelectTrigger id="task-placement-day" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {days.map((item) => (
                      <SelectItem key={item} value={item}>
                        {format(new Date(`${item}T12:00:00`), "M월 d일 EEE", { locale: ko })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-placement-time">시작 시간</Label>
                <TimePicker
                  id="task-placement-time"
                  ariaLabel="시작 시간"
                  value={time}
                  minValue="06:00"
                  maxValue="23:30"
                  minuteStep={30}
                  onValueChange={setTime}
                  required
                />
              </div>
            </div>
          )}
          <TaskDurationPicker
            id={`calendar-task-duration-${task.id}`}
            value={durationMinutes}
            onValueChange={setDurationMinutes}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>취소</Button>
            <Button type="submit" disabled={pending || durationMinutes === null}><Clock3 />{droppedOnGrid ? "이 위치에 배치" : "이 시간에 배치"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CurrentTimeLine({ now, timeZone }: { now: Date; timeZone: string }) {
  const minute = minuteInTimeZone(now, timeZone);
  if (minute < GRID_START_MINUTE || minute >= GRID_END_MINUTE) return null;
  return (
    <div
      data-current-time-line="true"
      className="pointer-events-none absolute inset-x-0 z-20 border-t border-rose-500"
      style={{ top: minute - GRID_START_MINUTE }}
      aria-label={`현재 시각 ${minuteLabel(minute)}`}
    >
      <span className="absolute -left-px -top-1 size-2 rounded-full bg-rose-500" />
    </div>
  );
}

function minuteToUtc(day: string, minute: number, timeZone: string) {
  const hour = Math.floor(minute / 60);
  const remainder = minute % 60;
  return zonedDateTimeToUtc(day, `${String(hour).padStart(2, "0")}:${String(remainder).padStart(2, "0")}:00`, timeZone);
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function minuteInTimeZone(value: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return Number(parts.hour) * 60 + Number(parts.minute);
}

function dateKeyInTimeZone(value: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function minuteLabel(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
