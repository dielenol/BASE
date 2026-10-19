"use client";

import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  CornerDownRight,
  Folder,
  History,
  Loader2,
  PanelRightOpen,
  Repeat2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskDetailSheet } from "@/components/task-detail-sheet";
import { useTaskHierarchyAction } from "@/components/task-hierarchy-action-provider";
import { MarkdownContent } from "@/components/markdown-content";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { showTaskCompletionToast } from "@/lib/task-completion-toast";
import { cn } from "@/lib/utils";
import { getDateKey } from "@/modules/tasks/domain";
import {
  buildTaskHierarchyBranches,
  type TaskHierarchyBranch,
  type TaskHierarchyContext,
  type TaskHierarchyRow,
} from "@/modules/tasks/hierarchy";
import type { TaskProjectOption, TaskStatus, TaskSummary } from "@/modules/tasks/types";

export type TaskListItem = TaskSummary;

const NO_COLLAPSED_GROUPS: readonly string[] = [];

type TaskListProps = {
  tasks: TaskSummary[];
  compact?: boolean;
  hierarchyContext?: TaskHierarchyContext;
  selectable?: boolean;
  completionInherited?: boolean;
  projects?: TaskProjectOption[];
  preloadDetails?: boolean;
  preSorted?: boolean;
  groupBy?: "none" | "project" | "status" | "planned" | "completed";
  collapsibleGroups?: boolean;
  defaultCollapsedGroups?: readonly string[];
  sortBy?: "priority" | "planned" | "due" | "created" | "title" | "completed";
  timeZone?: string;
};

export function TaskList({
  tasks,
  compact = false,
  hierarchyContext = {},
  selectable = false,
  completionInherited = false,
  projects = [],
  preloadDetails = false,
  preSorted = false,
  groupBy = "none",
  collapsibleGroups = false,
  defaultCollapsedGroups = NO_COLLAPSED_GROUPS,
  sortBy = "priority",
  timeZone,
}: TaskListProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<TaskStatus | "keep">("keep");
  const [bulkProjectId, setBulkProjectId] = useState("keep");
  const [bulkPlannedOn, setBulkPlannedOn] = useState("");
  const [bulkAction, setBulkAction] = useState<"apply" | "trash" | null>(null);
  const [recurringTrashOpen, setRecurringTrashOpen] = useState(false);
  const [stopRecurring, setStopRecurring] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(defaultCollapsedGroups),
  );
  const [pending, startTransition] = useTransition();
  const runHierarchyAction = useTaskHierarchyAction();
  const router = useRouter();
  const groupContentIdPrefix = useId();
  const minimumTaskDate = getDateKey(new Date(), timeZone);
  const completedLast = !preSorted && groupBy === "none" && sortBy === "priority";
  const serverOrder = useMemo(() => new Map(tasks.map((task, index) => [task.id, index])), [tasks]);
  const groupedTasks = useMemo(
    () => groupTaskBranches(
      buildTaskHierarchyBranches(
        tasks,
        (left, right) => preSorted ? serverOrder.get(left.id)! - serverOrder.get(right.id)! : compareTasks(left, right, sortBy, completedLast),
      ),
      groupBy,
      timeZone,
      completionInherited,
    ),
    [completedLast, completionInherited, groupBy, sortBy, tasks, timeZone, preSorted, serverOrder],
  );
  const groupsAreCollapsible = collapsibleGroups && groupBy !== "none";
  const navigableTasks = groupedTasks
    .flatMap(([, rows]) => rows.map((row) => row.task))
    .filter((task) => !task.deletedAt);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const activeTaskIndex = navigableTasks.findIndex((task) => task.id === activeTaskId);
  const activeTask = activeTaskIndex >= 0 ? navigableTasks[activeTaskIndex] : undefined;
  const detailTask = navigableTasks.find((task) => task.id === detailTaskId);
  const selectionEnabled = selectable && !completionInherited;
  const selectableIds = selectionEnabled
    ? tasks.filter((task) => !task.deletedAt).map((task) => task.id)
    : [];
  const selectableIdSet = new Set(selectableIds);
  const selectedTaskIds = selectedIds.filter((id) => selectableIdSet.has(id));
  const selectedIdSet = new Set(selectedTaskIds);
  const hasSelectedRecurringRoot = tasks.some((task) =>
    selectedIdSet.has(task.id) && task.seriesId && !task.parentTaskId,
  );
  const bulkBusy = pending || bulkAction !== null;

  if (selectedTaskIds.length !== selectedIds.length) {
    setSelectedIds(selectedTaskIds);
  }

  function resetBulkControls() {
    setSelectedIds([]);
    setBulkStatus("keep");
    setBulkProjectId("keep");
    setBulkPlannedOn("");
  }

  function updateTaskSelection(taskId: string, checked: boolean) {
    const branchIds = getSelectableTaskBranchIds(tasks, taskId);
    const branchIdSet = new Set(branchIds);
    setSelectedIds((current) => checked
      ? [...new Set([...current, ...branchIds])]
      : current.filter((id) => !branchIdSet.has(id)));
  }

  function applyBulk() {
    const patch = {
      ...(bulkStatus === "keep" ? {} : { status: bulkStatus }),
      ...(bulkProjectId === "keep"
        ? {}
        : { projectId: bulkProjectId === "none" ? null : bulkProjectId }),
      ...(bulkPlannedOn ? { plannedOn: bulkPlannedOn } : {}),
    };
    if (selectedTaskIds.length === 0 || Object.keys(patch).length === 0) {
      toast.error("선택한 작업과 변경할 항목을 확인해주세요.");
      return;
    }
    setBulkAction("apply");
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson<{ updatedCount: number }>("/api/v1/tasks/bulk", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ids: selectedTaskIds,
              patch,
              ...(cascade ? { cascade: true } : {}),
            }),
          }, "작업을 일괄 변경하지 못했습니다."),
        );
        if (!result.confirmed) return;
        toast.success(`${result.value.updatedCount}개 작업을 정리했습니다.`);
        resetBulkControls();
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 일괄 변경하지 못했습니다."));
      } finally {
        setBulkAction(null);
      }
    });
  }

  function moveSelectedToTrash(stopRecurring = false) {
    if (selectedTaskIds.length === 0) return;
    const selectedCount = selectedTaskIds.length;
    setBulkAction("trash");
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson<{ deletedCount: number }>("/api/v1/tasks/bulk", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ids: selectedTaskIds,
              ...(stopRecurring ? { stopRecurring: true } : {}),
              ...(cascade ? { cascade: true } : {}),
            }),
          }, "작업을 휴지통으로 이동하지 못했습니다."),
        );
        if (!result.confirmed) return;
        const count = result.value.deletedCount || selectedCount;
        toast.success(stopRecurring
          ? `${count}개 작업을 휴지통으로 이동하고 반복을 중지했습니다.`
          : `${count}개 작업을 휴지통으로 이동했습니다.`);
        resetBulkControls();
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(
          error,
          "작업을 휴지통으로 이동하지 못했습니다.",
        ));
      } finally {
        setBulkAction(null);
      }
    });
  }

  function toggleGroup(group: string) {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  return (
    <div className="@container/task-list">
      {selectionEnabled && selectableIds.length > 0 && (
        <div className="border-b py-3">
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox
              aria-label="일괄 작업 전체 선택"
              className="cursor-pointer"
              checked={
                selectableIds.length > 0 &&
                selectableIds.every((id) => selectedIdSet.has(id))
              }
              onCheckedChange={(checked) =>
                setSelectedIds(checked === true ? selectableIds : [])
              }
            />
            일괄 작업 전체 선택 · {selectedTaskIds.length}개 선택
          </div>
          {selectedTaskIds.length > 0 && (
            <div className="grid gap-2 rounded-lg bg-muted p-2 @sm/task-list:grid-cols-2 @3xl/task-list:grid-cols-[140px_180px_160px_auto]">
              <Select value={bulkStatus} onValueChange={(value) => setBulkStatus(value as TaskStatus | "keep")}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="keep">상태 유지</SelectItem><SelectItem value="active">진행</SelectItem><SelectItem value="someday">언젠가</SelectItem><SelectItem value="done">완료</SelectItem><SelectItem value="canceled">취소</SelectItem></SelectContent>
              </Select>
              <SearchableSelect
                ariaLabel="일괄 프로젝트"
                value={bulkProjectId}
                onValueChange={setBulkProjectId}
                searchPlaceholder="프로젝트 검색"
                emptyMessage="검색된 프로젝트가 없습니다."
                options={[
                  { value: "keep", label: "프로젝트 유지" },
                  { value: "none", label: "프로젝트 없음" },
                  ...projects.map((project) => ({ value: project.id, label: project.name })),
                ]}
              />
              <DatePicker ariaLabel="일괄 계획일" value={bulkPlannedOn} minValue={minimumTaskDate} todayValue={minimumTaskDate} onValueChange={setBulkPlannedOn} />
              <div className="flex gap-2">
                <Button size="sm" onClick={applyBulk} disabled={bulkBusy} className="flex-1">{bulkAction === "apply" && <Loader2 className="animate-spin" />}일괄 적용</Button>
                <Button
                  size="sm"
                  variant="destructive"
                  aria-label={`선택한 ${selectedTaskIds.length}개 작업을 휴지통으로 이동`}
                  onClick={() => {
                    if (hasSelectedRecurringRoot) {
                      setStopRecurring(true);
                      setRecurringTrashOpen(true);
                    } else {
                      moveSelectedToTrash();
                    }
                  }}
                  disabled={bulkBusy}
                >
                  {bulkAction === "trash" ? <Loader2 className="animate-spin" /> : <Trash2 />}휴지통
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <AlertDialog open={recurringTrashOpen} onOpenChange={setRecurringTrashOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>반복 작업을 어떻게 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              이번 회차만 삭제하면 같은 제목의 다음 반복 작업이 목록에 다시 나타납니다.
              반복도 중지하면 새 작업이 만들어지지 않습니다. 삭제한 작업은 휴지통에서 복원할 수 있습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <RadioGroup
            aria-label="반복 작업 삭제 범위"
            value={stopRecurring ? "stop" : "occurrence"}
            onValueChange={(value) => setStopRecurring(value === "stop")}
            disabled={bulkBusy}
          >
            <Label className="gap-3 leading-5">
              <RadioGroupItem value="stop" />반복도 중지하고 삭제
            </Label>
            <Label className="gap-3 leading-5">
              <RadioGroupItem value="occurrence" />이번 회차만 삭제
            </Label>
          </RadioGroup>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={bulkBusy || selectedTaskIds.length === 0}
              onClick={() => moveSelectedToTrash(stopRecurring)}
            >
              {stopRecurring ? "반복 중지하고 이동" : "이번 회차만 이동"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {groupedTasks.map(([group, groupRows], groupIndex) => {
        const collapsed = groupsAreCollapsible && collapsedGroups.has(group);
        const groupContentId = `${groupContentIdPrefix}-group-${groupIndex}`;
        return (
          <section key={group} data-task-group={group}>
            {groupBy !== "none" && (
              <div className={cn(
                "sticky top-0 z-10 border-b bg-card/95 text-xs font-semibold backdrop-blur",
                !groupsAreCollapsible && "py-2",
              )}>
                {groupsAreCollapsible ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-between rounded-none px-1 text-xs font-semibold"
                    aria-label={`${group} 카테고리 ${collapsed ? "펼치기" : "접기"}`}
                    aria-expanded={!collapsed}
                    aria-controls={groupContentId}
                    onClick={() => toggleGroup(group)}
                  >
                    <span>{group} <span className="font-normal text-muted-foreground">{groupRows.length}</span></span>
                    <span
                      aria-hidden="true"
                      className={cn("flex transition-transform", collapsed && "-rotate-90")}
                    >
                      <ChevronDown />
                    </span>
                  </Button>
                ) : (
                  <>{group} <span className="font-normal text-muted-foreground">{groupRows.length}</span></>
                )}
              </div>
            )}
            <div id={groupsAreCollapsible ? groupContentId : undefined} hidden={collapsed} className="divide-y">
              {groupRows.map(({ task, depth }) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  depth={depth}
                  compact={compact}
                  selectable={selectionEnabled}
                  selected={selectedIdSet.has(task.id)}
                  timeZone={timeZone}
                  completionInherited={completionInherited}
                  hierarchyContext={hierarchyContext[task.id]}
                  onSelectedChange={(checked) => updateTaskSelection(task.id, checked)}
                  onPreloadDetail={preloadDetails
                    ? () => setDetailTaskId(task.id)
                    : undefined}
                  onOpenDetail={() => {
                    setDetailTaskId(task.id);
                    setActiveTaskId(task.id);
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
      {detailTask && (
        <TaskDetailSheet
          task={detailTask}
          open={Boolean(activeTask)}
          preload={preloadDetails}
          completionInherited={completionInherited}
          onOpenChange={(next) => { if (!next) setActiveTaskId(null); }}
          previousTask={activeTask ? navigableTasks[activeTaskIndex - 1] : undefined}
          nextTask={activeTask ? navigableTasks[activeTaskIndex + 1] : undefined}
          onNavigate={(nextTask) => {
            setDetailTaskId(nextTask.id);
            setActiveTaskId(nextTask.id);
          }}
        />
      )}
    </div>
  );
}

function TaskRow({
  task,
  depth,
  compact,
  selectable,
  selected,
  timeZone,
  completionInherited,
  hierarchyContext,
  onSelectedChange,
  onPreloadDetail,
  onOpenDetail,
}: {
  task: TaskSummary;
  depth: number;
  compact: boolean;
  selectable: boolean;
  selected: boolean;
  timeZone?: string;
  completionInherited: boolean;
  hierarchyContext?: {
    parentTitle: string | null;
    completionDescendantCount: number;
  };
  onSelectedChange: (checked: boolean) => void;
  onPreloadDetail?: () => void;
  onOpenDetail: () => void;
}) {
  const router = useRouter();
  // Keep a confirmed local change until a different server status arrives.
  const [statusState, setStatusState] = useState({ source: task.status, value: task.status });
  const optimisticStatus = statusState.source === task.status ? statusState.value : task.status;
  const [pending, startTransition] = useTransition();
  const runHierarchyAction = useTaskHierarchyAction();
  const actuallyDone = optimisticStatus === "done";
  const inheritedDone = completionInherited && !actuallyDone;
  const done = completionInherited || actuallyDone;
  const completionAction = completionInherited
    ? "프로젝트 완료로 완료 표시됨"
    : actuallyDone
      ? "완료 취소"
      : "완료 처리";
  const showSubtaskRelationship = compact && Boolean(task.parentTaskId);
  const visualDepth = showSubtaskRelationship ? Math.max(depth, 1) : depth;

  if (statusState.source !== task.status) {
    setStatusState({ source: task.status, value: task.status });
  }

  function setOptimisticStatus(value: TaskStatus) {
    setStatusState((current) => ({ ...current, value }));
  }

  function patch(payload: Record<string, unknown>, message?: string) {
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
        if (message) toast.success(message);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 변경하지 못했습니다."));
      }
    });
  }

  function updateCompletion(status: "active" | "done") {
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson(`/api/v1/tasks/${task.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              status,
              ...(cascade === undefined ? {} : { cascade }),
            }),
          }, "작업을 변경하지 못했습니다."),
        );
        if (!result.confirmed) return;
        setOptimisticStatus(status);
        if (status === "done") {
          showTaskCompletionToast(undoCompletion);
        } else {
          toast.success("작업을 진행 상태로 되돌렸습니다.");
        }
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 변경하지 못했습니다."));
      }
    });
  }

  async function undoCompletion() {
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
      setOptimisticStatus("active");
      toast.success("작업을 진행 상태로 되돌렸습니다.");
      router.refresh();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "완료를 취소하지 못했습니다."));
    }
  }

  function remove(permanent = false) {
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) => {
          const searchParams = new URLSearchParams();
          if (permanent) searchParams.set("permanent", "true");
          if (cascade) searchParams.set("cascade", "true");
          const query = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
          return requestJson(
            `/api/v1/tasks/${task.id}${query}`,
            { method: "DELETE" },
            "작업을 삭제하지 못했습니다.",
          );
        });
        if (!result.confirmed) return;
        toast.success(permanent ? "작업을 영구 삭제했습니다." : "휴지통으로 이동했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 삭제하지 못했습니다."));
      }
    });
  }

  function toggleCompletion() {
    if (actuallyDone) {
      updateCompletion("active");
    } else {
      updateCompletion("done");
    }
  }

  return (
    <div
      className={cn("group flex gap-2 py-3", compact ? "px-0" : "px-1", pending && "opacity-60")}
      style={visualDepth > 0
        ? { paddingLeft: `${Math.min(visualDepth, 6) * 1.25}rem` }
        : undefined}
      data-task-depth={depth}
      data-task-visual-depth={visualDepth}
      onFocus={onPreloadDetail}
    >
      {selectable && !task.deletedAt && <Checkbox className="mt-0.5 cursor-pointer" checked={selected} aria-label={`${task.title} 일괄 작업 선택`} onCheckedChange={(checked) => onSelectedChange(checked === true)} />}
      <div
        className={cn(
          "min-w-0 flex-1",
          !task.deletedAt && "cursor-pointer rounded-md transition-colors hover:bg-muted/40",
          showSubtaskRelationship && "border-l-2 border-muted-foreground/30 pl-2",
        )}
        onClick={task.deletedAt ? undefined : onOpenDetail}
      >
        <div
          className={cn("flex min-w-0 items-start gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50", !task.deletedAt && "cursor-pointer")}
          role={task.deletedAt ? undefined : "button"}
          tabIndex={task.deletedAt ? undefined : 0}
          aria-label={task.deletedAt ? undefined : `${task.title} 상세 화면 열기`}
          onKeyDown={task.deletedAt ? undefined : (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onOpenDetail();
          }}
        >
          <p className={cn("min-w-0 flex-1 text-sm font-medium leading-5", done && "text-muted-foreground line-through")}>{task.title}</p>
          {task.priority > 0 && <span className="mt-1 flex gap-0.5" aria-label={`우선순위 ${task.priority}`}>{Array.from({ length: task.priority }, (_, index) => <span key={index} className="size-1 rounded-full bg-orange-500" />)}</span>}
        </div>
        {!compact && task.notes && <ExpandableTaskNote source={task.notes} label={`${task.title} 메모`} />}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {showSubtaskRelationship && (
            <Badge
              variant="secondary"
              className="h-5 gap-1 px-1.5 text-[10px] font-medium"
              data-task-relationship="subtask"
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
          {compact && Boolean(hierarchyContext?.completionDescendantCount) && (
            <Badge
              variant="outline"
              className="h-5 px-1.5 text-[10px]"
              data-task-completion-descendant-count={hierarchyContext?.completionDescendantCount}
            >
              함께 완료할 하위 작업 {hierarchyContext?.completionDescendantCount}개
            </Badge>
          )}
          {task.projectName && <span className="inline-flex items-center gap-1"><Folder className="size-3" style={{ color: task.projectColor ?? undefined }} />{task.projectName}</span>}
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
          {task.seriesId && (
            <Badge
              variant="outline"
              className="h-5 gap-1 px-1.5 text-[10px]"
              title="반복 작업"
              aria-label={`반복 일정 ${task.recurrenceSchedule ?? "정보 없음"}`}
            >
              <Repeat2 className="size-3" />{task.recurrenceSchedule ?? "반복"}
            </Badge>
          )}
          {task.carryoverDays > 0 && (
            <Badge className="h-5 gap-1 bg-amber-100 px-1.5 text-[10px] text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-200" title="이월된 반복 작업">
              <History className="size-3" />{task.carryoverDays}일 이월
            </Badge>
          )}
          {task.plannedOn && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" />{task.plannedOn}</span>}
          {task.dueOn && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">마감 {task.dueOn}</Badge>}
          {task.durationMinutes && <span>{task.durationMinutes}분</span>}
          {actuallyDone && task.completedAt && <span>{formatCompletedAt(task.completedAt, timeZone)}</span>}
          {inheritedDone && (
            <Badge
              variant="secondary"
              className="h-5 px-1.5 text-[10px]"
              title={`실제 상태는 ${statusLabel(optimisticStatus)}로 보존됩니다.`}
            >
              프로젝트 완료로 표시
            </Badge>
          )}
          {task.status === "waiting" && <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><CircleDashed className="size-3" />{task.waitingFor}</span>}
        </div>
      </div>
      <div className="flex shrink-0 items-start">
        {!task.deletedAt ? (
          <>
            <Button size="icon-sm" variant="ghost" aria-label={`${task.title} ${completionAction}`} title={completionAction} onClick={completionInherited ? undefined : toggleCompletion} disabled={pending || completionInherited} className={completionInherited ? "cursor-default" : "cursor-pointer"}>{completionInherited ? <Check /> : done ? <RotateCcw /> : <Check />}</Button>
            <Button variant="ghost" size="icon-sm" aria-label={`${task.title} 상세 열기`} title="상세 열기" onClick={onOpenDetail} className="cursor-pointer"><PanelRightOpen /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`${task.title} 휴지통으로 이동`} title="휴지통으로 이동" onClick={() => remove()} className="cursor-pointer opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"><Trash2 /></Button>
          </>
        ) : (
          <>
            <Button size="icon-sm" variant="ghost" aria-label={`${task.title} 복원`} title="복원" onClick={() => patch({ restore: true }, "작업을 복원했습니다.")} className="cursor-pointer"><RotateCcw /></Button>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={`${task.title} 영구 삭제`} title="영구 삭제" className="cursor-pointer"><Trash2 /></Button></AlertDialogTrigger>
              <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>작업을 영구 삭제할까요?</AlertDialogTitle><AlertDialogDescription>하위 작업과 연결 정보도 삭제되며 되돌릴 수 없습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => remove(true)}>영구 삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
    </div>
  );
}

function ExpandableTaskNote({ source, label }: { source: string; label: string }) {
  const [expanded, setExpanded] = useState(false);
  const nonEmptyLineCount = source.split(/\r?\n/).filter((line) => line.trim()).length;
  const canExpand = nonEmptyLineCount > 3 || source.length > 140;

  return (
    <div className="mt-1">
      <MarkdownContent source={source} compact expanded={expanded} label={label} />
      {canExpand && (
        <Button
          type="button"
          variant="link"
          size="content"
          className="gap-1 px-0 py-0.5 text-[11px] [&_svg:not([class*='size-'])]:size-3"
          aria-label={`${label} ${expanded ? "접기" : "자세히 보기"}`}
          aria-expanded={expanded}
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((current) => !current);
          }}
        >
          {expanded ? <ChevronUp /> : <ChevronDown />}
          {expanded ? "접기" : "자세히 보기"}
        </Button>
      )}
    </div>
  );
}

function compareTasks(
  left: TaskSummary,
  right: TaskSummary,
  sortBy: NonNullable<TaskListProps["sortBy"]>,
  completedLast: boolean,
) {
  if (completedLast) {
    const completionOrder =
      Number(left.status === "done") - Number(right.status === "done");
    if (completionOrder !== 0) return completionOrder;
  }
  if (sortBy === "title") return left.title.localeCompare(right.title, "ko-KR");
  if (sortBy === "planned") return compareNullable(left.plannedOn, right.plannedOn);
  if (sortBy === "due") return compareNullable(left.dueOn, right.dueOn);
  if (sortBy === "created") return String(right.createdAt).localeCompare(String(left.createdAt));
  if (sortBy === "completed") return compareDateDescending(left.completedAt, right.completedAt);
  return right.priority - left.priority || compareNullable(left.plannedOn, right.plannedOn);
}

function getSelectableTaskBranchIds(tasks: TaskSummary[], rootTaskId: string) {
  const selectableTaskIds = new Set(
    tasks.filter((task) => !task.deletedAt).map((task) => task.id),
  );
  const childrenByParentId = new Map<string, string[]>();
  for (const task of tasks) {
    if (
      task.deletedAt ||
      !task.parentTaskId ||
      !selectableTaskIds.has(task.parentTaskId)
    ) continue;
    childrenByParentId.set(task.parentTaskId, [
      ...(childrenByParentId.get(task.parentTaskId) ?? []),
      task.id,
    ]);
  }

  const branchIds: string[] = [];
  const visited = new Set<string>();
  function collect(taskId: string) {
    if (visited.has(taskId) || !selectableTaskIds.has(taskId)) return;
    visited.add(taskId);
    branchIds.push(taskId);
    for (const childId of childrenByParentId.get(taskId) ?? []) collect(childId);
  }
  collect(rootTaskId);
  return branchIds;
}

function groupTaskBranches(
  branches: TaskHierarchyBranch<TaskSummary>[],
  groupBy: NonNullable<TaskListProps["groupBy"]>,
  timeZone?: string,
  completionInherited = false,
) {
  if (groupBy === "none") {
    return [["all", branches.flatMap((branch) => branch.rows)]] as Array<
      [string, TaskHierarchyRow<TaskSummary>[]]
    >;
  }
  const resolvedTimeZone = timeZone ?? "Asia/Seoul";
  const now = new Date();
  const today = getDateKey(now, resolvedTimeZone);
  const yesterday = previousDateKey(today);
  const completedDateFormatter = new Intl.DateTimeFormat("ko-KR", {
    timeZone: resolvedTimeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
  const groups = new Map<string, TaskHierarchyRow<TaskSummary>[]>();
  for (const branch of branches) {
    const task = branch.root;
    const key =
      groupBy === "project"
        ? task.projectName ?? "프로젝트 없음"
        : groupBy === "status"
          ? completionInherited ? "완료" : statusLabel(task.status)
          : groupBy === "planned"
            ? task.plannedOn ?? "계획일 없음"
            : completionInherited
              ? "프로젝트 완료로 표시"
              : completedGroupLabel(
                  task.completedAt,
                  resolvedTimeZone,
                  today,
                  yesterday,
                  completedDateFormatter,
                );
    groups.set(key, [...(groups.get(key) ?? []), ...branch.rows]);
  }
  const entries = [...groups.entries()];
  if (groupBy !== "status") return entries;

  return entries.sort(([left], [right]) => {
    if (left === "완료") return right === "완료" ? 0 : 1;
    return right === "완료" ? -1 : 0;
  });
}

function completedGroupLabel(
  completedAt: Date | string | null,
  timeZone: string,
  today: string,
  yesterday: string,
  formatter: Intl.DateTimeFormat,
) {
  if (!completedAt) return "완료 시각 없음";
  const completedDate = new Date(completedAt);
  const completedDateKey = getDateKey(completedDate, timeZone);
  if (completedDateKey === today) return "오늘";
  if (completedDateKey === yesterday) return "어제";
  return formatter.format(completedDate);
}

function previousDateKey(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function statusLabel(status: TaskStatus) {
  return { inbox: "인박스", active: "진행", waiting: "대기", someday: "언젠가", done: "완료", canceled: "취소" }[status];
}

function compareNullable(left: string | null, right: string | null) {
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return left.localeCompare(right);
}

function compareDateDescending(
  left: Date | string | null,
  right: Date | string | null,
) {
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return new Date(right).getTime() - new Date(left).getTime();
}

function formatCompletedAt(value: Date | string, timeZone?: string) {
  return `완료 ${new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value))}`;
}
