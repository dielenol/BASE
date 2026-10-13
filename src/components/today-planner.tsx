"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, Check, CheckCircle2, CornerDownRight, Folder, GripVertical, History, Inbox, Loader2, MoonStar, Repeat2, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskDetailSheet } from "@/components/task-detail-sheet";
import { TaskDurationPicker } from "@/components/task-duration-picker";
import { useTaskHierarchyAction } from "@/components/task-hierarchy-action-provider";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { showTaskCompletionToast } from "@/lib/task-completion-toast";
import { cn } from "@/lib/utils";
import type { FreeTimeSlot } from "@/modules/calendar/layout";
import {
  buildTaskHierarchyBranches,
  reorderTaskHierarchyBranches,
  type TaskHierarchyContext,
  type TaskHierarchyRow,
} from "@/modules/tasks/hierarchy";
import type { TaskDetailChild, TaskSummary, TodayTaskSummary } from "@/modules/tasks/types";
import { canTransitionTask } from "@/modules/tasks/domain";
import { summarizeTodayCapacity, type TodayHiddenDemand } from "@/modules/tasks/today";

/** Matches the row strip's `mask-image` stop: the right 18% of the phone strip is faded. */
const STRIP_FADE_START = 0.82;

export function TodayPlanner({
  tasks: initialTasks,
  completedTasks: initialCompletedTasks,
  completedTaskTotal = initialCompletedTasks.length,
  hiddenDemand = [],
  hierarchyContext = {},
  freeSlots,
  busyMinutes,
  scheduledBlocks = [],
  calendarAvailable = true,
  canScheduleTasks = true,
  workMinutes,
  workHoursLabel = "08:00–20:00",
  today,
  tomorrow,
  timeZone,
}: {
  tasks: TodayTaskSummary[];
  completedTasks: TaskSummary[];
  completedTaskTotal?: number;
  hiddenDemand?: TodayHiddenDemand[];
  hierarchyContext?: TaskHierarchyContext;
  freeSlots: FreeTimeSlot[];
  busyMinutes: number;
  scheduledBlocks?: Array<{ taskId: string; startsAt: string; endsAt: string }>;
  calendarAvailable?: boolean;
  canScheduleTasks?: boolean;
  workMinutes: number;
  workHoursLabel?: string;
  today: string;
  tomorrow: string;
  timeZone: string;
}) {
  const [tasks, setTasks] = useState(
    [...initialTasks].sort((left, right) => left.position - right.position),
  );
  const [completedTasks, setCompletedTasks] = useState(initialCompletedTasks);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [schedulingTask, setSchedulingTask] = useState<TodayTaskSummary | null>(null);
  const [pending, startTransition] = useTransition();
  const [sourceTasks, setSourceTasks] = useState(initialTasks);
  const [sourceCompleted, setSourceCompleted] = useState(initialCompletedTasks);
  // Refresh authoritative same-ID fields without remounting the detail/duration dialogs.
  // In-flight local actions finish before accepting a new server snapshot.
  if (!pending && (sourceTasks !== initialTasks || sourceCompleted !== initialCompletedTasks)) {
    setSourceTasks(initialTasks);
    setSourceCompleted(initialCompletedTasks);
    setTasks([...initialTasks].sort((left, right) => left.position - right.position));
    setCompletedTasks(initialCompletedTasks);
  }
  const completedCount = completedTaskTotal + completedTasks.length - initialCompletedTasks.length;
  const runHierarchyAction = useTaskHierarchyAction();
  const router = useRouter();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const { taskBranches, taskRows } = useMemo(() => {
    const orderByTaskId = new Map(
      tasks.map((task, index) => [task.id, index]),
    );
    const branches = buildTaskHierarchyBranches(
      tasks,
      (left, right) =>
        (orderByTaskId.get(left.id) ?? 0) - (orderByTaskId.get(right.id) ?? 0),
    );
    return {
      taskBranches: branches,
      taskRows: branches.flatMap((branch) => branch.rows),
    };
  }, [tasks]);
  const detailTask = tasks.find((task) => task.id === detailTaskId);
  const detailSheetTask = detailTask ?? tasks[0];
  const carryoverTasks = tasks.filter(
    (task) => task.seriesId && task.carryoverDays > 0,
  );
  const scheduledBlockByTaskId = new Map(
    scheduledBlocks.map((block) => [block.taskId, block]),
  );
  const {
    plannedMinutes,
    remainingMinutes,
    unestimatedCount: unestimated,
  } = summarizeTodayCapacity(
    tasks,
    scheduledBlockByTaskId.keys(),
    busyMinutes,
    workMinutes,
    hiddenDemand,
  );

  function rememberCompletion(task: TaskSummary) {
    const completedTask: TaskSummary = {
      ...task,
      status: "done",
      completedAt: new Date().toISOString(),
    };
    setCompletedTasks((current) => [
      completedTask,
      ...current.filter((item) => item.id !== task.id),
    ]);
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const previous = tasks;
    const next = reorderTaskHierarchyBranches(
      taskBranches,
      String(event.active.id),
      String(event.over.id),
    )
      .flatMap((branch) => branch.rows.map((row) => row.task));
    if (next.every((task, index) => task.id === taskRows[index]?.task.id)) return;
    setTasks(next);
    startTransition(async () => {
      try {
        await requestJson("/api/v1/tasks/reorder", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ids: next.map((task) => task.id) }),
        }, "작업 순서를 저장하지 못했습니다.");
        router.refresh();
      } catch (error) {
        setTasks(previous);
        toast.error(getClientRequestMessage(error, "작업 순서를 저장하지 못했습니다."));
      }
    });
  }

  function patchTask(task: TodayTaskSummary, payload: Record<string, unknown>, message: string) {
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson(`/api/v1/tasks/${task.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ...payload,
              ...(cascade === undefined ? {} : { cascade }),
            }),
          }, "작업을 변경하지 못했습니다."),
        );
        if (!result.confirmed) return;
        if (payload.status === "done") {
          showTaskCompletionToast(() => reopenTaskImmediately(task));
        } else {
          toast.success(message);
        }
        if (payload.status === "done") rememberCompletion(task);
        if (
          (Object.hasOwn(payload, "plannedOn") && payload.plannedOn !== today) ||
          payload.status === "inbox" ||
          payload.status === "done"
        ) {
          setTasks((current) => current.filter((item) => item.id !== task.id));
        } else {
          const taskPatch = payload as Partial<TodayTaskSummary>;
          setTasks((current) => current.map((item) => item.id === task.id ? { ...item, ...taskPatch } : item));
        }
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 변경하지 못했습니다."));
      }
    });
  }

  function removeCarryovers() {
    startTransition(async () => {
      try {
        const result = await requestJson<{
          removedTaskIds: string[];
          removedCount: number;
        }>("/api/v1/tasks/carryovers", {
          method: "DELETE",
        }, "이월 업무를 제거하지 못했습니다.");
        const removedIds = new Set(result.removedTaskIds);
        setTasks((current) =>
          current.filter((task) => !removedIds.has(task.id)),
        );
        setDetailTaskId((current) =>
          current && removedIds.has(current) ? null : current,
        );
        if (result.removedCount > 0) {
          toast.success(`이월 업무 ${result.removedCount}개를 제거했습니다.`);
        } else {
          toast.info("제거할 이월 업무가 없습니다.");
        }
        router.refresh();
      } catch (error) {
        toast.error(
          getClientRequestMessage(error, "이월 업무를 제거하지 못했습니다."),
        );
      }
    });
  }

  function reopenTask(task: TaskSummary) {
    startTransition(() => reopenTaskImmediately(task));
  }

  async function reopenTaskImmediately(task: TaskSummary) {
    try {
      const result = await runHierarchyAction((cascade) =>
        requestJson(`/api/v1/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status: "active",
            ...(cascade === undefined ? {} : { cascade }),
          }),
        }, "완료를 취소하지 못했습니다."),
      );
      if (!result.confirmed) return;
      setCompletedTasks((current) =>
        current.filter((item) => item.id !== task.id),
      );
      toast.success("작업을 진행 상태로 되돌렸습니다.");
      router.refresh();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "완료를 취소하지 못했습니다."));
    }
  }

  function patchRoutineItem(
    task: TodayTaskSummary,
    child: TaskDetailChild,
    checked: boolean,
  ) {
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson(`/api/v1/tasks/${child.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              status: checked ? "done" : "active",
              ...(cascade === undefined ? {} : { cascade }),
            }),
          }, "루틴 항목을 변경하지 못했습니다."),
        );
        if (!result.confirmed) return;
        const children = updateChildStatus(
          task.children,
          child.id,
          checked ? "done" : "active",
        );
        setTasks((current) => current.map((item) =>
          item.id === task.id ? { ...item, children } : item,
        ));
        toast.success(checked ? "루틴 항목을 완료했습니다." : "루틴 항목을 다시 열었습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "루틴 항목을 변경하지 못했습니다."));
      }
    });
  }

  function requestSchedule(task: TodayTaskSummary) {
    if (!task.durationMinutes) {
      setSchedulingTask(task);
      return;
    }
    schedule(task, task.durationMinutes);
  }

  function schedule(task: TodayTaskSummary, duration: number) {
    const earliest = Math.ceil(Date.now() / 300_000) * 300_000;
    const slot = freeSlots.map((candidate) => {
      const startsAt = Math.max(earliest, new Date(candidate.startsAt).getTime());
      return { ...candidate, startsAt: new Date(startsAt).toISOString(), durationMinutes: (new Date(candidate.endsAt).getTime() - startsAt) / 60_000 };
    }).find((candidate) => candidate.durationMinutes >= duration);
    if (!slot) {
      toast.error("남은 빈 시간이 부족합니다. Calendar에서 직접 조정해주세요.");
      return;
    }
    startTransition(async () => {
      const startsAt = new Date(slot.startsAt);
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);
      try {
        await requestJson("/api/v1/calendar/time-blocks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ taskId: task.id, startsAt, endsAt, timeZone, force: false }),
        }, "시간 블록을 만들지 못했습니다.");
        setSchedulingTask(null);
        toast.success(`${formatTime(slot.startsAt, timeZone)}에 ${duration}분을 배치했습니다.`);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "시간 블록을 만들지 못했습니다."));
      }
    });
  }

  return (
    <div className="grid gap-4">
      <Card id="today-capacity" data-today-capacity className="order-2 scroll-mt-6 xl:order-1">
        <CardHeader>
          <CardTitle>오늘의 용량</CardTitle>
          <CardDescription>{calendarAvailable ? `${workHoursLabel} 중 현재 시각 이후 일정과 예상 작업 시간을 합산합니다.` : "Calendar 연결을 확인한 뒤 정확한 남은 시간을 계산합니다."}</CardDescription>
          <CardAction><Badge variant={calendarAvailable && remainingMinutes < 0 ? "destructive" : "outline"}>{calendarAvailable ? remainingMinutes < 0 ? `${Math.abs(remainingMinutes)}분 과부하` : `${remainingMinutes}분 여유` : "계산 보류"}</Badge></CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Hairline dividers without a frame of their own: the card already draws the edge. */}
          <div className="grid grid-cols-3 divide-x text-center"><CapacityMetric label="일정" value={calendarAvailable ? busyMinutes : null} /><CapacityMetric label="작업" value={plannedMinutes} /><CapacityMetric label="미산정" value={unestimated} suffix="개" /></div>
          {calendarAvailable ? <Progress value={Math.min(100, workMinutes > 0 ? ((busyMinutes + plannedMinutes) / workMinutes) * 100 : 100)} /> : <p role="status" className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-5 text-muted-foreground">일정이 확인되지 않아 여유 시간과 추천 빈 시간을 표시하지 않습니다.</p>}
          {calendarAvailable && <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">{freeSlots.slice(0, 4).map((slot) => <Badge key={slot.startsAt} variant="outline">{formatTime(slot.startsAt, timeZone)}–{formatTime(slot.endsAt, timeZone)} · {slot.durationMinutes}분</Badge>)}{freeSlots.length === 0 && <span>추천할 빈 시간이 없습니다.</span>}</div>}
        </CardContent>
      </Card>
      <Card id="today-actions" data-today-actions className="order-1 scroll-mt-6 xl:order-2">
        <CardHeader>
          <CardTitle>오늘의 다음 행동</CardTitle>
          <CardDescription className="col-start-1">순서를 정하고 빈 시간에 배치한 뒤 하루를 마감합니다.</CardDescription>
          {/* Phones stack the day actions under the description instead of squeezing the title. */}
          <CardAction className="flex flex-wrap justify-end gap-2 max-sm:col-span-2 max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-3 max-sm:justify-start max-sm:justify-self-stretch max-sm:pt-2">
            <CarryoverCleanupButton
              count={carryoverTasks.length}
              pending={pending}
              onRemove={removeCarryovers}
            />
            <DayCloseDialog
              taskRows={taskRows.filter(({ task }) => task.status !== "done")}
              hierarchyContext={hierarchyContext}
              completedCount={completedCount}
              hiddenCount={hiddenDemand.length}
              today={today}
              tomorrow={tomorrow}
              onPatch={patchTask}
              pending={pending}
            />
          </CardAction>
        </CardHeader>
        <CardContent className="px-5">
          {hiddenDemand.length > 0 && <p role="status" className="mb-3 rounded-lg bg-muted p-3 text-sm">목록 밖 오늘 작업 {hiddenDemand.length}개도 용량에 포함했습니다. <Link href="/tasks?view=today" className="underline">전체 작업 확인</Link></p>}
          {tasks.length === 0 && hiddenDemand.length === 0 ? (
            <div className="py-12 text-center"><Check className="mx-auto mb-2 size-8 text-emerald-600" /><p className="font-medium">{completedTasks.length ? "오늘의 열린 작업을 모두 마쳤습니다." : "오늘 계획한 작업이 없습니다."}</p><p className="mt-1 text-sm text-muted-foreground">{completedTasks.length ? "아래에서 오늘 완료한 기록을 다시 확인할 수 있습니다." : "Calendar에서 작업을 배치하거나 여유를 지키세요."}</p></div>
          ) : (
            <DndContext
              id="today-task-order"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={taskBranches
                  .filter((branch) => !branch.root.parentTaskId)
                  .map((branch) => branch.root.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="divide-y">
                  {taskRows.map(({ task, depth }) => (
                    <SortableTodayTask
                      key={task.id}
                      task={task}
                      depth={depth}
                      hierarchyContext={hierarchyContext[task.id]}
                      pending={pending}
                      today={today}
                      tomorrow={tomorrow}
                      timeZone={timeZone}
                      onOpenDetail={() => setDetailTaskId(task.id)}
                      onPatch={patchTask}
                      onSchedule={requestSchedule}
                      canScheduleTasks={canScheduleTasks}
                      onRoutineToggle={patchRoutineItem}
                      scheduledBlock={scheduledBlockByTaskId.get(task.id)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
          {detailSheetTask && (
            <TaskDetailSheet
              task={detailSheetTask}
              open={Boolean(detailTask)}
              onOpenChange={(open) => {
                if (!open) setDetailTaskId(null);
              }}
              onDeleted={(taskId) => {
                setTasks((current) => current.filter((item) => item.id !== taskId));
                setCompletedTasks((current) => current.filter((item) => item.id !== taskId));
                setDetailTaskId(null);
              }}
              onSubtasksChange={(children) => {
                setTasks((current) => current.map((item) =>
                  item.id === detailSheetTask.id ? { ...item, children } : item,
                ));
              }}
            />
          )}
          {completedTasks.length > 0 && (
            <details data-today-completed className="border-t py-3">
              <summary className="cursor-pointer py-1 text-sm font-medium">
                <span className="ml-1 inline-flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  오늘 완료
                  <Badge variant="secondary">{completedCount}개</Badge>
                </span>
              </summary>
              <div className="mt-2 divide-y rounded-lg bg-muted/50 px-3">
                {completedTasks.map((task) => (
                  <div key={task.id} className="flex items-start gap-2 py-3">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-medium">{task.title}</p>
                        {task.seriesId && <Badge variant="outline" className="h-5 gap-1 px-1.5 text-[10px]"><Repeat2 className="size-3" />반복 회차</Badge>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <TodayTaskClassification task={task} />
                        <span>{formatCompletionTime(task.completedAt, timeZone)}</span>
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      aria-label={`${task.title} 완료 취소`}
                      onClick={() => reopenTask(task)}
                      disabled={pending}
                    >
                      <RotateCcw />완료 취소
                    </Button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </CardContent>
      </Card>
      {schedulingTask && (
        <TodayDurationDialog
          key={schedulingTask.id}
          task={tasks.find((task) => task.id === schedulingTask.id) ?? schedulingTask}
          pending={pending}
          onClose={() => setSchedulingTask(null)}
          onPlace={(duration) => schedule(schedulingTask, duration)}
        />
      )}
    </div>
  );
}

function SortableTodayTask({
  task,
  depth,
  hierarchyContext,
  pending,
  today,
  tomorrow,
  timeZone,
  onOpenDetail,
  onPatch,
  onSchedule,
  canScheduleTasks,
  onRoutineToggle,
  scheduledBlock,
}: {
  task: TodayTaskSummary;
  depth: number;
  hierarchyContext?: TaskHierarchyContext[string];
  pending: boolean;
  today: string;
  tomorrow: string;
  timeZone: string;
  onOpenDetail: () => void;
  onPatch: (task: TodayTaskSummary, payload: Record<string, unknown>, message: string) => void;
  onSchedule: (task: TodayTaskSummary) => void;
  canScheduleTasks: boolean;
  onRoutineToggle: (task: TodayTaskSummary, child: TaskDetailChild, checked: boolean) => void;
  scheduledBlock?: { startsAt: string; endsAt: string };
}) {
  const showSubtaskRelationship = Boolean(task.parentTaskId);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    disabled: pending || showSubtaskRelationship,
  });
  const visualDepth = showSubtaskRelationship ? Math.max(depth, 1) : depth;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        ...(visualDepth > 0
          ? { paddingLeft: `${Math.min(visualDepth, 6) * 1.25}rem` }
          : {}),
      }}
      data-today-task-id={task.id}
      data-today-task-depth={depth}
      data-today-task-visual-depth={visualDepth}
      data-today-task-kind={task.seriesId ? "routine" : "task"}
      className={cn(
        "group relative flex items-start gap-2 py-3",
        isDragging && "z-10 bg-card opacity-70 shadow-sm",
      )}
    >
      <button
        type="button"
        className="absolute inset-0 z-0 rounded-md outline-none transition-colors hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/60"
        aria-label={`${task.title} 상세 열기`}
        onClick={onOpenDetail}
      />
      <Checkbox
        className="relative z-10 mt-1 size-5 rounded-full"
        checked={task.status === "done"}
        aria-label={`${task.title} 완료 상태`}
        onCheckedChange={(checked) => onPatch(
          task,
          { status: checked === true ? "done" : "active" },
          checked === true ? "작업을 완료했습니다." : "작업을 다시 열었습니다.",
        )}
      />
      <div className={cn(
        "pointer-events-none relative z-10 min-w-0 flex-1",
        showSubtaskRelationship && "border-l-2 border-muted-foreground/30 pl-2",
      )}>
        <div className="flex flex-wrap items-center gap-1.5">
          <p className={task.status === "done" ? "text-sm text-muted-foreground line-through" : "text-sm font-medium"}>{task.title}</p>
          {task.seriesId && <Badge variant="outline" className="h-5 gap-1 px-1.5 text-[10px]"><Repeat2 className="size-3" />루틴</Badge>}
          {task.carryoverDays > 0 && <Badge className="h-5 gap-1 bg-amber-100 px-1.5 text-[10px] text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-200"><History className="size-3" />{task.carryoverDays}일 이월</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <TodayTaskHierarchyMetadata
            task={task}
            hierarchyContext={hierarchyContext}
          />
          <TodayTaskClassification task={task} />
          <span>
            {scheduledBlock
              ? `일정 ${formatTime(scheduledBlock.startsAt, timeZone)}–${formatTime(scheduledBlock.endsAt, timeZone)}`
              : task.durationMinutes ? `${task.durationMinutes}분` : "예상 시간 미입력"}
          </span>
          {task.dueOn && <span>마감 {task.dueOn}</span>}
        </div>
        {task.seriesId && task.children.length > 0 && (
          <div className="pointer-events-auto mt-3 rounded-lg bg-muted/50 p-3">
            <RoutineChecklist items={task.children} pending={pending} onToggle={(child, checked) => onRoutineToggle(task, child, checked)} />
          </div>
        )}
        {/* Phones keep the row's secondary actions on one scrollable strip instead of three wrapped lines. */}
        {/* The trailing spacer lets the last control scroll clear of the fade instead of resting in it. */}
        <div onFocus={(event) => revealFocusedStripControl(event.currentTarget, event.target)} className="pointer-events-auto -mx-1 mt-1.5 flex items-center gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] max-sm:[mask-image:linear-gradient(90deg,#000_82%,transparent)] max-sm:after:block max-sm:after:w-10 max-sm:after:shrink-0 max-sm:after:content-[''] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
          {scheduledBlock ? (
            <Badge variant="secondary" className="gap-1"><CalendarClock />일정 배치됨</Badge>
          ) : canScheduleTasks ? (
            <Button size="xs" variant="outline" className="shrink-0" onClick={() => onSchedule(task)} disabled={pending || task.status === "done"}><CalendarClock />{task.durationMinutes ? "빈 시간 배치" : "시간 선택 후 배치"}</Button>
          ) : (
            <Button size="xs" variant="ghost" className="shrink-0 text-muted-foreground" asChild><Link href="/settings"><CalendarClock />Calendar 설정</Link></Button>
          )}
          {task.seriesId ? (
            <span className="pointer-events-none inline-flex shrink-0 items-center px-2 text-[11px] text-muted-foreground">미완료 시 다음 날 자동 이월</span>
          ) : (
            <>
              <Button size="xs" variant="ghost" className="shrink-0 text-muted-foreground" onClick={() => onPatch(task, { plannedOn: tomorrow, status: "active" }, "내일로 연기했습니다.")} disabled={pending}><RotateCcw />내일</Button>
              <DatePicker ariaLabel={`${task.title} 특정일로 연기`} className="h-10 w-32 shrink-0 text-xs sm:h-7" minValue={today} todayValue={today} onValueChange={(date) => date && onPatch(task, { plannedOn: date, status: "active" }, `${date}로 연기했습니다.`)} disabled={pending} />
              {canTransitionTask(task.status, "inbox") && <Button size="xs" variant="ghost" className="shrink-0 text-muted-foreground" onClick={() => onPatch(task, { plannedOn: null, status: "inbox" }, "인박스로 이동했습니다.")} disabled={pending}><Inbox />Inbox</Button>}
            </>
          )}
        </div>
      </div>
      {!showSubtaskRelationship && (
        <Button
          {...attributes}
          {...listeners}
          type="button"
          size="icon-lg"
          variant="ghost"
          className="relative z-10 mt-0.5 touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
          aria-label={`${task.title} 순서 변경`}
          title="끌어서 순서 변경"
          disabled={pending}
        >
          <GripVertical className="size-5" />
        </Button>
      )}
    </div>
  );
}

function TodayTaskClassification({ task }: { task: TaskSummary }) {
  return (
    <>
      {task.projectName && (
        <span className="inline-flex items-center gap-1">
          <Folder className="size-3" style={{ color: task.projectColor ?? undefined }} />
          {task.projectName}
        </span>
      )}
      {task.areaName && (
        <Badge
          variant="secondary"
          className="rounded-md px-1.5 text-[10px] text-muted-foreground"
          aria-label={`영역 ${task.areaName}`}
          title="영역"
        >
          {task.areaName}
        </Badge>
      )}
    </>
  );
}

function TodayTaskHierarchyMetadata({
  task,
  hierarchyContext,
}: {
  task: TaskSummary;
  hierarchyContext?: TaskHierarchyContext[string];
}) {
  const showSubtaskRelationship = Boolean(task.parentTaskId);

  return (
    <>
      {showSubtaskRelationship && (
        <Badge
          variant="secondary"
          className="h-5 gap-1 px-1.5 text-[10px] font-medium"
          data-today-task-relationship="subtask"
        >
          <CornerDownRight aria-hidden="true" className="size-3" />하위 작업
        </Badge>
      )}
      {showSubtaskRelationship && hierarchyContext?.parentTitle && (
        <span
          className="max-w-44 truncate"
          title={`상위 작업: ${hierarchyContext.parentTitle}`}
        >
          상위: {hierarchyContext.parentTitle}
        </span>
      )}
      {Boolean(hierarchyContext?.completionDescendantCount) && (
        <Badge
          variant="outline"
          className="h-5 px-1.5 text-[10px]"
          data-today-task-completion-descendant-count={hierarchyContext?.completionDescendantCount}
        >
          함께 완료할 하위 작업 {hierarchyContext?.completionDescendantCount}개
        </Badge>
      )}
    </>
  );
}

function TodayDurationDialog({
  task,
  pending,
  onClose,
  onPlace,
}: {
  task: TodayTaskSummary;
  pending: boolean;
  onClose: () => void;
  onPlace: (durationMinutes: number) => void;
}) {
  const [durationMinutes, setDurationMinutes] = useState<number | null>(
    task.durationMinutes,
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!durationMinutes || durationMinutes < 5 || durationMinutes > 1_440) {
      toast.error("5분 이상 1,440분 이하의 배치 시간을 선택해주세요.");
      return;
    }
    onPlace(durationMinutes);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent preventOutsideDismiss className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>빈 시간에 작업 배치</DialogTitle>
            <DialogDescription>{task.title} · 배치할 시간을 먼저 선택해주세요.</DialogDescription>
          </DialogHeader>
          <TaskDurationPicker
            id={`today-task-duration-${task.id}`}
            value={durationMinutes}
            onValueChange={setDurationMinutes}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>취소</Button>
            <Button type="submit" disabled={pending || durationMinutes === null}>
              <CalendarClock />가장 빠른 빈 시간에 배치
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DayCloseDialog({
  taskRows,
  hierarchyContext,
  completedCount,
  hiddenCount,
  today,
  tomorrow,
  onPatch,
  pending,
}: {
  taskRows: TaskHierarchyRow<TodayTaskSummary>[];
  hierarchyContext: TaskHierarchyContext;
  completedCount: number;
  hiddenCount: number;
  today: string;
  tomorrow: string;
  onPatch: (task: TodayTaskSummary, payload: Record<string, unknown>, message: string) => void;
  pending: boolean;
}) {
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const routineRows = taskRows.filter(({ task }) => task.seriesId);
  const manualRows = taskRows.filter(({ task }) => !task.seriesId);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setStep(0);
      }}
    >
      <DialogTrigger asChild><Button variant="outline"><MoonStar />하루 마감</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>하루 마감 · {step + 1}/3</DialogTitle>
          <DialogDescription>
            {step === 0
              ? "완료한 일과 남은 약속을 확인합니다."
              : step === 1
                ? "일반 작업을 재계획합니다. 미완료 루틴은 다음 날 자동으로 이월됩니다."
                : hiddenCount > 0 ? "목록 밖 작업도 확인한 뒤 하루를 마감하세요." : manualRows.length > 0 ? "남은 일반 작업을 확인합니다." : "오늘의 일반 작업을 모두 정리했습니다."}
          </DialogDescription>
        </DialogHeader>
        {hiddenCount > 0 && <p role="status" className="rounded-lg border p-3 text-sm">목록 밖에 오늘 작업 {hiddenCount}개가 남아 있습니다. <Link href="/tasks?view=today" className="underline">전체 작업에서 정리하기</Link></p>}
        {step === 0 && (
          <div className="grid grid-cols-3 gap-3">
            <CapacityMetric label="완료" value={completedCount} suffix="개" />
            <CapacityMetric label="직접 정리" value={manualRows.length} suffix="개" />
            <CapacityMetric label="자동 이월" value={routineRows.length} suffix="개" />
          </div>
        )}
        {step === 1 && (
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {routineRows.length > 0 && (
              <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                <History className="mr-1 inline size-3.5" />루틴 {routineRows.length}개는 체크 상태를 유지한 채 다음 날 Today로 자동 이월됩니다.
              </p>
            )}
            {manualRows.length === 0 ? (
              <p className="rounded-lg bg-muted p-6 text-center text-sm">직접 처리할 일반 작업이 없습니다.</p>
            ) : manualRows.map(({ task, depth }) => {
              const visualDepth = task.parentTaskId ? Math.max(depth, 1) : depth;
              return (
                <div
                  key={task.id}
                  style={visualDepth > 0
                    ? { paddingLeft: `${Math.min(visualDepth, 6) * 1.25}rem` }
                    : undefined}
                  data-day-close-task-id={task.id}
                  data-day-close-task-depth={depth}
                  data-day-close-task-visual-depth={visualDepth}
                >
                  <div className={cn(
                    "rounded-lg bg-muted/50 p-3",
                    task.parentTaskId && "rounded-l-none border-l-2 border-l-muted-foreground/40",
                  )}>
                    <p className="text-sm font-medium">{task.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <TodayTaskHierarchyMetadata
                        task={task}
                        hierarchyContext={hierarchyContext[task.id]}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => onPatch(task, { plannedOn: tomorrow, status: "active" }, "내일로 연기했습니다.")} disabled={pending}>내일</Button>
                      <DatePicker ariaLabel={`${task.title} 계획일 연기`} className="w-36" minValue={today} todayValue={today} onValueChange={(date) => date && onPatch(task, { plannedOn: date, status: "active" }, `${date}로 연기했습니다.`)} disabled={pending} />
                      {canTransitionTask(task.status, "inbox") && <Button size="sm" variant="outline" onClick={() => onPatch(task, { plannedOn: null, status: "inbox" }, "인박스로 이동했습니다.")} disabled={pending}>Inbox</Button>}
                      <Button size="sm" onClick={() => onPatch(task, { status: "done" }, "작업을 완료했습니다.")} disabled={pending}>완료</Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {step === 2 && (
          <div className="rounded-xl bg-muted/50 p-10 text-center">
            {manualRows.length === 0 && hiddenCount === 0 ? (
              <>
                <Check className="mx-auto mb-3 size-9 text-emerald-600" />
                <p className="font-medium">오늘을 닫을 준비가 됐습니다.</p>
                {routineRows.length > 0 && <p className="mt-1 text-sm text-muted-foreground">미완료 루틴은 내일 자동 이월됩니다.</p>}
              </>
            ) : (
              <>
                <Loader2 className="mx-auto mb-3 size-7 animate-spin text-muted-foreground" />
                <p className="font-medium">아직 표시된 일반 작업 {manualRows.length}개와 목록 밖 작업 {hiddenCount}개를 확인해야 합니다.</p>
              </>
            )}
          </div>
        )}
        <DialogFooter className="flex-row justify-between">
          <Button variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>이전</Button>
          {step < 2
            ? <Button onClick={() => setStep((current) => current + 1)}>다음</Button>
            : <Button onClick={() => setOpen(false)} disabled={pending || manualRows.length > 0 || hiddenCount > 0}>마감 완료</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CarryoverCleanupButton({ count, pending, onRemove }: { count: number; pending: boolean; onRemove: () => void }) {
  return <AlertDialog><AlertDialogTrigger asChild><Button variant="outline" disabled={pending || count === 0}><Trash2 />{pending ? "제거 중" : "이월업무 제거"}</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>이월 업무 {count}개를 제거할까요?</AlertDialogTitle><AlertDialogDescription>오늘로 넘어온 반복 업무만 건너뜀 처리하고 연결된 시간 블록도 함께 삭제합니다. 일반 업무와 반복 설정은 유지되며, 다음 예약 회차가 있으면 그때 다시 나타납니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={onRemove}>이월 업무 제거</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}

function RoutineChecklist({ items, pending, onToggle, depth = 0 }: { items: TaskDetailChild[]; pending: boolean; onToggle: (child: TaskDetailChild, checked: boolean) => void; depth?: number }) {
  return <div className="space-y-2">{items.map((child) => <div key={child.id}><label className="flex cursor-pointer items-center gap-2 text-sm" style={depth > 0 ? { paddingLeft: `${Math.min(depth, 6)}rem` } : undefined}><Checkbox checked={child.status === "done"} disabled={pending} aria-label={`${child.title} 루틴 완료 상태`} onCheckedChange={(checked) => onToggle(child, checked === true)} /><span className={child.status === "done" ? "text-muted-foreground line-through" : ""}>{child.title}</span></label>{child.children.length > 0 && <RoutineChecklist items={child.children} pending={pending} onToggle={onToggle} depth={depth + 1} />}</div>)}</div>;
}

function updateChildStatus(items: TaskDetailChild[], taskId: string, status: "active" | "done"): TaskDetailChild[] {
  return items.map((item) => item.id === taskId
    ? { ...item, status, children: status === "done" ? setTreeStatus(item.children, "done") : item.children }
    : { ...item, children: updateChildStatus(item.children, taskId, status) });
}

function setTreeStatus(items: TaskDetailChild[], status: "active" | "done"): TaskDetailChild[] {
  return items.map((item) => ({ ...item, status, children: setTreeStatus(item.children, status) }));
}

function CapacityMetric({ label, value, suffix = "분" }: { label: string; value: number | null; suffix?: string }) {
  return <div className="bg-card px-3 py-3"><p className="font-mono text-[11px] text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value === null ? "—" : value.toLocaleString()}{value !== null && <span className="ml-0.5 text-xs font-normal text-muted-foreground">{suffix}</span>}</p></div>;
}

/** Browsers skip scrolling for partly visible targets, so keyboard focus could stop inside the fade. */
function revealFocusedStripControl(strip: HTMLElement, target: EventTarget) {
  if (!(target instanceof HTMLElement) || strip.scrollWidth <= strip.clientWidth) return;
  const stripLeft = strip.getBoundingClientRect().left;
  const { left, right } = target.getBoundingClientRect();
  const fadeStart = stripLeft + strip.clientWidth * STRIP_FADE_START;
  if (right > fadeStart) strip.scrollLeft += right - fadeStart;
  else if (left < stripLeft + 4) strip.scrollLeft -= stripLeft + 4 - left;
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function formatCompletionTime(value: Date | string | null, timeZone: string) {
  if (!value) return "완료 시각 없음";
  return `완료 ${new Intl.DateTimeFormat("ko-KR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value))}`;
}
