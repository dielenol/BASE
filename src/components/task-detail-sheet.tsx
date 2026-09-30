"use client";

import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  PanelRightOpen,
  Pencil,
  Plus,
  Repeat2,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import {
  createTaskSeriesAction,
  updateTaskSeriesAction,
} from "@/actions/task-series";
import { useTaskHierarchyAction } from "@/components/task-hierarchy-action-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { TaskTagManager } from "@/components/task-tag-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MarkdownNoteEditor } from "@/components/markdown-note-editor";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
} from "@/lib/client-request";
import { getDateKey } from "@/modules/tasks/domain";
import {
  endsOnFromRrule,
  formatRecurrenceSchedule,
  frequencyFromRrule,
  intervalFromRrule,
  recurrenceWeekdays,
  weekdayFromDateKey,
  weekdaysFromRrule,
  type RecurrenceFrequency,
  type RecurrenceWeekday,
} from "@/modules/tasks/recurrence-schedule";
import type {
  TaskDetail,
  TaskDetailChild,
  TaskEditorOptions,
  TaskEditorPayload,
  TaskStatus,
  TaskSummary,
} from "@/modules/tasks/types";

type AreaOption = { id: string; name: string; color: string };
type TagOption = { id: string; name: string; color: string };
const TASK_SAVE_ERROR_TITLE = "작업을 저장하지 못했습니다.";
const TASK_LOAD_ERROR_TITLE = "작업 상세를 불러오지 못했습니다.";
type TaskDetailPayload = { task: TaskDetail; timeZone: string };

const STATUS_LABELS: Record<TaskStatus, string> = {
  inbox: "인박스",
  active: "진행",
  waiting: "대기",
  someday: "언젠가",
  done: "완료",
  canceled: "취소",
};

const WEEKDAY_OPTIONS: Array<{ value: RecurrenceWeekday; label: string }> = [
  { value: "MO", label: "월" },
  { value: "TU", label: "화" },
  { value: "WE", label: "수" },
  { value: "TH", label: "목" },
  { value: "FR", label: "금" },
  { value: "SA", label: "토" },
  { value: "SU", label: "일" },
];

export function TaskDetailSheet({
  task,
  trigger,
  open: controlledOpen,
  onOpenChange,
  previousTask,
  nextTask,
  onNavigate,
  onDeleted,
  onSubtasksChange,
  preload = false,
  completionInherited = false,
}: {
  task: TaskSummary;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  previousTask?: TaskSummary;
  nextTask?: TaskSummary;
  onNavigate?: (task: TaskSummary) => void;
  onDeleted?: (taskId: string) => void;
  onSubtasksChange?: (children: TaskDetailChild[]) => void;
  preload?: boolean;
  completionInherited?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadContext, setLoadContext] = useState({ taskId: task.id, open });
  const [projects, setProjects] = useState<TaskEditorOptions["projects"]>([]);
  const [areas, setAreas] = useState<AreaOption[]>([]);
  const [tags, setTags] = useState<TagOption[]>([]);
  const [candidateTasks, setCandidateTasks] = useState<TaskEditorOptions["parentCandidates"]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [tagQuery, setTagQuery] = useState("");
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  const [pending, startTransition] = useTransition();
  const runHierarchyAction = useTaskHierarchyAction();
  const formRef = useRef<HTMLFormElement>(null);
  const editorOptionsRef = useRef<TaskEditorOptions | null>(null);
  const editorRequestRef = useRef<{
    taskId: string;
    promise: Promise<TaskEditorPayload>;
  } | null>(null);
  const prefetchedPayloadRef = useRef<TaskEditorPayload | null>(null);
  const router = useRouter();
  const minimumTaskDate = getDateKey(new Date(), timeZone);
  const normalizedTagQuery = tagQuery.trim().toLocaleLowerCase("ko-KR");
  const visibleTags = normalizedTagQuery
    ? tags.filter((tag) => tag.name.toLocaleLowerCase("ko-KR").includes(normalizedTagQuery))
    : tags;
  const descendantCount = detail ? flattenChildren(detail.children).length : 0;

  if (loadContext.taskId !== task.id || loadContext.open !== open) {
    setLoadContext({ taskId: task.id, open });
    setDetail(null);
    setLoadError(null);
  }

  const requestEditor = useCallback((taskId: string) => {
    const existing = editorRequestRef.current;
    if (existing?.taskId === taskId) return existing.promise;

    const promise = requestJson<TaskEditorPayload>(`/api/v1/tasks/${taskId}/editor`);
    const request = { taskId, promise };
    editorRequestRef.current = request;
    void promise.then(
      (payload) => {
        if (editorRequestRef.current !== request) return;
        editorOptionsRef.current = payload.options;
        editorRequestRef.current = null;
      },
      () => {
        if (editorRequestRef.current === request) editorRequestRef.current = null;
      },
    );
    return promise;
  }, []);

  function setOpen(next: boolean) {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  }

  useEffect(() => {
    if (!preload || open || editorOptionsRef.current) return;
    let canCacheDetail = true;
    void requestEditor(task.id)
      .then((payload) => {
        if (canCacheDetail) prefetchedPayloadRef.current = payload;
      })
      .catch(() => undefined);
    return () => {
      canCacheDetail = false;
    };
  }, [open, preload, requestEditor, task.id]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const cachedOptions = editorOptionsRef.current;
    const prefetchedPayload = prefetchedPayloadRef.current?.task.id === task.id
      ? prefetchedPayloadRef.current
      : null;
    if (prefetchedPayload) prefetchedPayloadRef.current = null;
    let detailRequest: Promise<TaskDetailPayload | TaskEditorPayload>;

    if (prefetchedPayload) {
      detailRequest = Promise.resolve(prefetchedPayload);
    } else if (cachedOptions) {
      detailRequest = requestJson<TaskDetailPayload>(`/api/v1/tasks/${task.id}`);
    } else {
      detailRequest = requestEditor(task.id);
    }
    detailRequest
      .then((payload) => {
        if (!active) return;
        const nextDetail = payload.task;
        const nextOptions = isTaskEditorPayload(payload)
          ? payload.options
          : cachedOptions;
        setDetail(nextDetail);
        if (nextOptions) {
          editorOptionsRef.current = nextOptions;
          setProjects(nextOptions.projects);
          setAreas(nextOptions.areas);
          setTags(nextOptions.tags);
          setCandidateTasks(nextOptions.parentCandidates);
        }
        setSelectedTagIds(nextDetail.tags.map((tag) => tag.id));
        setTagQuery("");
        setStatus(nextDetail.status);
        setTimeZone(payload.timeZone || "Asia/Seoul");
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(getClientRequestMessage(error, TASK_LOAD_ERROR_TITLE));
      });
    return () => {
      active = false;
    };
  }, [loadAttempt, open, requestEditor, task.id]);

  useEffect(() => {
    if (!open || !onNavigate) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.altKey) return;
      const target = event.key === "ArrowUp" ? previousTask : event.key === "ArrowDown" ? nextTask : undefined;
      if (!target) return;
      event.preventDefault();
      onNavigate?.(target);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [nextTask, onNavigate, open, previousTask]);

  useEffect(() => {
    if (!open) return;
    function handleSaveShortcut(event: KeyboardEvent) {
      if (event.key !== "Enter" || (!event.metaKey && !event.ctrlKey)) return;
      if (event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      if (event.repeat || pending || completionInherited) return;
      formRef.current?.requestSubmit();
    }
    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  }, [completionInherited, open, pending]);

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (completionInherited) return;
    const form = new FormData(event.currentTarget);
    const duration = Number(form.get("durationMinutes"));
    const payload = {
      title: String(form.get("title") ?? "").trim(),
      notes: String(form.get("notes") ?? "").trim() || null,
      status,
      priority: Number(form.get("priority")),
      plannedOn: nullableValue(form.get("plannedOn")),
      dueOn: nullableValue(form.get("dueOn")),
      durationMinutes: duration > 0 ? duration : null,
      waitingFor: status === "waiting" ? nullableValue(form.get("waitingFor")) : null,
      projectId: selectNullable(form.get("projectId")),
      areaId: selectNullable(form.get("areaId")),
      parentTaskId: selectNullable(form.get("parentTaskId")),
      tagIds: selectedTagIds,
    };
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
          }, TASK_SAVE_ERROR_TITLE),
        );
        if (!result.confirmed) return;
        toast.success("작업 상세를 저장했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(TASK_SAVE_ERROR_TITLE, {
          description: getTaskSaveErrorDescription(error),
        });
      }
    });
  }

  function removeTask() {
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) => {
          const shouldCascade = cascade || descendantCount > 0;
          return requestJson(
            `/api/v1/tasks/${task.id}${shouldCascade ? "?cascade=true" : ""}`,
            { method: "DELETE" },
            "작업을 삭제하지 못했습니다.",
          );
        });
        if (!result.confirmed) return;
        setOpen(false);
        onDeleted?.(task.id);
        toast.success("작업을 휴지통으로 이동했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "작업을 삭제하지 못했습니다."));
      }
    });
  }

  function createSubtask() {
    const title = subtaskTitle.trim();
    if (!title || !detail) return;
    startTransition(async () => {
      try {
        await requestJson("/api/v1/tasks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title,
            status: "active",
            parentTaskId: detail.id,
            projectId: detail.projectId,
            areaId: detail.areaId,
          }),
        }, "하위 작업을 추가하지 못했습니다.");
        toast.success("하위 작업을 추가했습니다.");
        setSubtaskTitle("");
        await refreshDetail();
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "하위 작업을 추가하지 못했습니다."));
      }
    });
  }

  function handleSubtaskKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" && event.key !== "NumpadEnter") return;
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    if (event.repeat || pending || !subtaskTitle.trim()) return;
    createSubtask();
  }

  function toggleSubtask(child: TaskDetailChild, checked: boolean) {
    if (!detail) return;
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
          }, "하위 작업 상태를 변경하지 못했습니다."),
        );
        if (!result.confirmed) return;
        await refreshDetail();
        toast.success(checked ? "하위 작업을 완료했습니다." : "하위 작업을 다시 열었습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "하위 작업 상태를 변경하지 못했습니다."));
      }
    });
  }

  function renameSubtask(child: TaskDetailChild, title: string) {
    const nextTitle = title.trim();
    if (!detail || !nextTitle || nextTitle === child.title) return;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/tasks/${child.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: nextTitle }),
        }, "하위 작업을 수정하지 못했습니다.");
        await refreshDetail();
        toast.success("하위 작업을 수정했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "하위 작업을 수정하지 못했습니다."));
      }
    });
  }

  function removeSubtask(child: TaskDetailChild) {
    if (!detail) return;
    startTransition(async () => {
      try {
        const result = await runHierarchyAction((cascade) =>
          requestJson(
            `/api/v1/tasks/${child.id}${cascade ? "?cascade=true" : ""}`,
            { method: "DELETE" },
            "하위 작업을 제거하지 못했습니다.",
          ),
        );
        if (!result.confirmed) return;
        await refreshDetail();
        toast.success("하위 작업을 휴지통으로 이동했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "하위 작업을 제거하지 못했습니다."));
      }
    });
  }

  async function refreshDetail() {
    const payload = await requestJson<Record<string, unknown>>(`/api/v1/tasks/${task.id}`);
    const nextDetail = payload.task as TaskDetail;
    setDetail(nextDetail);
    setStatus(nextDetail.status);
    setSelectedTagIds(nextDetail.tags.map((tag) => tag.id));
    setTimeZone(String(payload.timeZone ?? timeZone));
    onSubtasksChange?.(nextDetail.children);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {(trigger || controlledOpen === undefined) && (
        <SheetTrigger asChild>
          {trigger ?? (
          <Button variant="ghost" size="icon-sm" aria-label={`${task.title} 상세 열기`}>
            <PanelRightOpen />
          </Button>
          )}
        </SheetTrigger>
      )}
      <SheetContent
        preventOutsideDismiss
        className="gap-0 overflow-hidden data-[side=right]:w-full sm:data-[side=right]:max-w-xl"
      >
        <SheetHeader className="shrink-0 border-b pr-12">
          <SheetTitle>작업 상세</SheetTitle>
          <SheetDescription>{completionInherited ? "완료된 프로젝트의 작업을 원래 상태 그대로 확인합니다." : "프로젝트·상태·일정·태그·반복을 한곳에서 관리합니다."}</SheetDescription>
          {onNavigate && (
            <div className="flex items-center gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => previousTask && onNavigate(previousTask)} disabled={!previousTask} aria-label="이전 작업"><ChevronUp />이전</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => nextTask && onNavigate(nextTask)} disabled={!nextTask} aria-label="다음 작업"><ChevronDown />다음</Button>
              <span className="text-[11px] text-muted-foreground">⌥↑ / ⌥↓</span>
            </div>
          )}
        </SheetHeader>
        {loadError ? (
          <div className="p-4">
            <Alert variant="destructive">
              <AlertTitle>{TASK_LOAD_ERROR_TITLE}</AlertTitle>
              <AlertDescription>
                {loadError !== TASK_LOAD_ERROR_TITLE && <p>{loadError}</p>}
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  setLoadError(null);
                  setLoadAttempt((attempt) => attempt + 1);
                }}>다시 시도</Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : !detail || detail.id !== task.id ? (
          <div role="status" aria-label="작업 상세 불러오는 중" className="grid flex-1 place-items-center">
            <Loader2 aria-hidden="true" className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <form ref={formRef} key={`${detail.id}-${String(detail.completedAt)}`} onSubmit={save} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <fieldset disabled={completionInherited} className="contents">
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {completionInherited && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                  <p className="font-medium">프로젝트 완료로 완료 표시 중</p>
                  <p className="mt-1 text-xs opacity-80">실제 상태는 {STATUS_LABELS[detail.status]}로 보존됩니다. 프로젝트를 다시 진행으로 바꾸면 편집할 수 있습니다.</p>
                </div>
              )}
              <div className="space-y-4 rounded-xl border p-4" data-task-editor-section="basics">
                <div><p className="text-sm font-semibold">기본 정보</p><p className="mt-0.5 text-xs text-muted-foreground">지금 실행하는 데 필요한 핵심 정보입니다.</p></div>
                <Field label="제목" id={`task-title-${detail.id}`}>
                  <Input id={`task-title-${detail.id}`} name="title" required maxLength={240} defaultValue={detail.title} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="상태" id={`task-status-${detail.id}`}>
                    <Select value={completionInherited ? "done" : status} onValueChange={(value) => setStatus(value as TaskStatus)} disabled={completionInherited}>
                      <SelectTrigger id={`task-status-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <OptionSelect name="projectId" label="프로젝트" defaultValue={detail.projectId} options={projects} />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="계획일" id={`task-planned-${detail.id}`}><DatePicker id={`task-planned-${detail.id}`} name="plannedOn" defaultValue={detail.plannedOn} minValue={minimumTaskDate} todayValue={minimumTaskDate} /></Field>
                  <Field label="마감일" id={`task-due-${detail.id}`}><DatePicker id={`task-due-${detail.id}`} name="dueOn" defaultValue={detail.dueOn} minValue={minimumTaskDate} todayValue={minimumTaskDate} /></Field>
                  <Field label="예상 시간(분)" id={`task-duration-${detail.id}`}><Input id={`task-duration-${detail.id}`} name="durationMinutes" type="number" min="5" max="1440" step="5" defaultValue={detail.durationMinutes ?? ""} /></Field>
                </div>
              </div>

              <EditorSection sectionKey="notes" title="메모" description={detail.notes ? "작성된 메모가 있습니다." : "필요할 때만 펼쳐 기록합니다."}>
                <Field label="메모" id={`task-notes-${detail.id}`}>
                  <MarkdownNoteEditor id={`task-notes-${detail.id}`} name="notes" maxLength={20_000} defaultValue={detail.notes ?? ""} />
                </Field>
              </EditorSection>

              <EditorSection sectionKey="classification" title="분류와 관계" description="영역·우선순위·상위 작업·태그">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="우선순위" id={`task-priority-${detail.id}`}>
                    <Select name="priority" defaultValue={String(detail.priority)}>
                      <SelectTrigger id={`task-priority-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{[0, 1, 2, 3, 4].map((value) => <SelectItem key={value} value={String(value)}>{value === 0 ? "없음" : `${value}단계`}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <OptionSelect name="areaId" label="영역" defaultValue={detail.areaId} options={areas} />
                </div>
                {status === "waiting" && <Field label="기다리는 대상·조건" id={`task-waiting-${detail.id}`}><Input id={`task-waiting-${detail.id}`} name="waitingFor" required defaultValue={detail.waitingFor ?? ""} /></Field>}
                <Field label="상위 작업" id={`task-parent-${detail.id}`}>
                  <SearchableSelect
                    id={`task-parent-${detail.id}`}
                    name="parentTaskId"
                    defaultValue={detail.parentTaskId ?? "none"}
                    searchPlaceholder="상위 작업 검색"
                    emptyMessage="검색된 상위 작업이 없습니다."
                    options={[
                      { value: "none", label: "상위 작업 없음" },
                      ...candidateTasks
                        .filter((candidate) => candidate.id !== detail.id && candidate.parentTaskId !== detail.id)
                        .map((candidate) => ({ value: candidate.id, label: candidate.title })),
                    ]}
                  />
                </Field>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2"><Label htmlFor={`task-tag-search-${detail.id}`}>태그</Label>{selectedTagIds.length > 0 && <span className="text-xs text-muted-foreground">{selectedTagIds.length}개 선택</span>}</div>
                  <TaskTagManager tags={tags} onChanged={(nextTags) => { setTags(nextTags); setSelectedTagIds((ids) => ids.filter((id) => nextTags.some((tag) => tag.id === id))); if (editorOptionsRef.current) editorOptionsRef.current = { ...editorOptionsRef.current, tags: nextTags }; }} />
                  {tags.length > 0 && <Input id={`task-tag-search-${detail.id}`} value={tagQuery} onChange={(event) => setTagQuery(event.target.value)} placeholder="태그 검색" />}
                  <div className="flex flex-wrap gap-2">
                    {tags.length === 0 ? <p className="text-xs text-muted-foreground">등록된 태그가 없습니다.</p> : visibleTags.length === 0 ? <p className="text-xs text-muted-foreground">검색된 태그가 없습니다.</p> : visibleTags.map((tag) => <label key={tag.id} className="flex min-h-10 items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs"><Checkbox checked={selectedTagIds.includes(tag.id)} aria-label={`${tag.name} 태그`} onCheckedChange={(checked) => setSelectedTagIds((current) => checked === true ? [...new Set([...current, tag.id])] : current.filter((id) => id !== tag.id))} /><span className="size-2 rounded-full" style={{ backgroundColor: tag.color }} />{tag.name}</label>)}
                  </div>
                </div>
              </EditorSection>

              <EditorSection sectionKey="subtasks" title="하위 작업" description={`${flattenChildren(detail.children).length}개 · ${flattenChildren(detail.children).filter((child) => child.status === "done").length}개 완료`}>
                <div className="flex items-center justify-end"><Badge variant="outline">{flattenChildren(detail.children).filter((child) => child.status === "done").length}/{flattenChildren(detail.children).length}</Badge></div>
                <SubtaskChecklist items={detail.children} pending={pending} onToggle={toggleSubtask} onRename={renameSubtask} onRemove={removeSubtask} />
                <div className="flex gap-2">
                  <Input
                    aria-label="추가할 하위 작업 제목"
                    aria-keyshortcuts="Enter"
                    value={subtaskTitle}
                    onChange={(event) => setSubtaskTitle(event.target.value)}
                    onKeyDown={handleSubtaskKeyDown}
                    placeholder="하위 작업을 입력하고 Enter"
                    enterKeyHint="send"
                    maxLength={240}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={createSubtask}
                    disabled={pending || !subtaskTitle.trim()}
                    aria-label="하위 작업 추가"
                    title="Enter로 하위 작업 추가"
                  >
                    <Plus />
                    추가
                    <kbd className="ml-1 text-[10px] font-normal opacity-70">↵</kbd>
                  </Button>
                </div>
              </EditorSection>

              <EditorSection sectionKey="recurrence" title="반복" description={detail.series ? "반복 규칙이 적용되어 있습니다." : "기본값은 반복 안 함입니다."}>
                <SeriesEditor
                  key={`${detail.series?.id ?? "none"}-${detail.series?.rrule ?? "none"}-${String(detail.series?.startsAt ?? "")}-${String(detail.series?.isActive ?? false)}`}
                  detail={detail}
                  timeZone={timeZone}
                  pending={pending}
                  startTransition={startTransition}
                  onUpdated={refreshDetail}
                />
              </EditorSection>
            </div>
            <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-between">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="destructive" disabled={pending}>
                    <Trash2 />작업 삭제
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>이 작업을 휴지통으로 이동할까요?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {descendantCount > 0
                        ? `“${detail.title}”과 하위 작업 ${descendantCount}개를 함께 휴지통으로 이동합니다.`
                        : `“${detail.title}”을 휴지통으로 이동합니다.`}
                      {" "}휴지통에서 다시 복원할 수 있습니다.
                      {detail.series && " 반복 설정은 삭제되지 않습니다."}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>취소</AlertDialogCancel>
                    <AlertDialogAction type="button" variant="destructive" onClick={removeTask}>
                      휴지통으로 이동
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button
                type="submit"
                disabled={pending || completionInherited}
                aria-keyshortcuts="Meta+Enter Control+Enter"
                title="⌘ Enter 또는 Ctrl Enter로 저장"
              >
                {pending ? <Loader2 className="animate-spin" /> : <Save />}
                저장
                <kbd className="ml-1 text-[10px] font-normal opacity-70">⌘/Ctrl ↵</kbd>
              </Button>
            </SheetFooter>
            </fieldset>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

function EditorSection({
  sectionKey,
  title,
  description,
  children,
}: {
  sectionKey: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const desktop = useSyncExternalStore(
    subscribeToEditorDesktop,
    getEditorDesktopSnapshot,
    () => false,
  );
  const expanded = desktop || open;

  return (
    <details
      data-task-editor-section={sectionKey}
      open={expanded}
      onToggle={(event) => {
        if (!desktop) setOpen(event.currentTarget.open);
      }}
      className="group rounded-xl border bg-card"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 marker:hidden sm:pointer-events-none sm:cursor-default">
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p></div>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 sm:hidden" />
      </summary>
      <div className="space-y-4 border-t p-4">{children}</div>
    </details>
  );
}

function subscribeToEditorDesktop(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia("(min-width: 640px)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getEditorDesktopSnapshot() {
  return typeof window.matchMedia === "function"
    && window.matchMedia("(min-width: 640px)").matches;
}

function SeriesEditor({
  detail,
  timeZone,
  pending,
  startTransition,
  onUpdated,
}: {
  detail: TaskDetail;
  timeZone: string;
  pending: boolean;
  startTransition: React.TransitionStartFunction;
  onUpdated: () => Promise<void>;
}) {
  const initialFrequency = detail.series
    ? frequencyFromRrule(detail.series.rrule)
    : "weekly";
  const initialStart = detail.series
    ? dateKeyInTimeZone(detail.series.startsAt, detail.series.timeZone)
    : detail.plannedOn ?? dateKeyInTimeZone(new Date(), timeZone);
  const initialEnd = detail.series
    ? endsOnFromRrule(detail.series.rrule, detail.series.timeZone) ?? ""
    : "";
  const initialWeekdays = detail.series
    ? weekdaysFromRrule(detail.series.rrule)
    : [];
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(initialFrequency);
  const [interval, setInterval] = useState(
    detail.series ? intervalFromRrule(detail.series.rrule) : 1,
  );
  const [startsOn, setStartsOn] = useState(initialStart);
  const [endsOn, setEndsOn] = useState(initialEnd);
  const [weekdays, setWeekdays] = useState<RecurrenceWeekday[]>(
    initialWeekdays.length > 0
      ? initialWeekdays
      : [weekdayFromDateKey(initialStart)],
  );
  const [isConfiguring, setIsConfiguring] = useState(Boolean(detail.series));
  const router = useRouter();
  const showScheduleEditor = Boolean(detail.series) || isConfiguring;
  const weeklyScheduleIsValid = frequency !== "weekly" || weekdays.length > 0;
  const intervalUnit = frequency === "daily"
    ? "일"
    : frequency === "weekly"
      ? "주"
      : "개월";
  const presetIsActive = (presetFrequency: RecurrenceFrequency, presetInterval: number) =>
    frequency === presetFrequency && interval === presetInterval;

  function applyPreset(presetFrequency: RecurrenceFrequency, presetInterval: number) {
    setFrequency(presetFrequency);
    setInterval(presetInterval);
    if (presetFrequency === "weekly" && weekdays.length === 0) {
      setWeekdays([weekdayFromDateKey(startsOn)]);
    }
  }

  function createSeries() {
    startTransition(async () => {
      try {
        await createTaskSeriesAction({
          sourceTaskId: detail.id,
          frequency,
          interval,
          weekdays: frequency === "weekly" ? weekdays : [],
          startsOn,
          endsOn: endsOn || null,
          timeZone,
        });
      } catch {
        toast.error("반복 작업을 만들지 못했습니다.");
        return;
      }
      toast.success("현재 작업을 첫 반복 회차로 설정했습니다.");
      await onUpdated();
      router.refresh();
    });
  }

  function updateSeries(payload: Record<string, unknown>, message: string) {
    if (!detail.series) return;
    startTransition(async () => {
      try {
        await updateTaskSeriesAction(detail.series!.id, payload);
      } catch {
        toast.error("반복 설정을 변경하지 못했습니다.");
        return;
      }
      toast.success(message);
      await onUpdated();
      router.refresh();
    });
  }

  if (detail.parentTaskId) {
    return (
      <div className="space-y-2 rounded-xl bg-muted/50 p-3">
        <div className="flex items-center gap-2"><Repeat2 className="size-4" /><p className="text-sm font-medium">반복</p></div>
        <p className="text-xs leading-5 text-muted-foreground">
          하위 작업은 최상위 루틴의 반복 규칙을 따릅니다. 반복 설정은 최상위 작업에서 변경하세요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl bg-muted/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Repeat2 className="size-4" /><p className="text-sm font-medium">반복</p></div>
        {detail.series && (
          <Badge variant={detail.series.isActive ? "default" : "outline"}>
            {detail.series.isActive ? "반복 중" : "반복 중지됨"}
          </Badge>
        )}
      </div>
      {!detail.series && (
        <div
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
          role="group"
          aria-label="반복 모드"
        >
          <Button
            type="button"
            size="sm"
            variant={!isConfiguring ? "default" : "ghost"}
            aria-pressed={!isConfiguring}
            className="cursor-pointer"
            onClick={() => setIsConfiguring(false)}
          >
            반복 안 함
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isConfiguring ? "default" : "ghost"}
            aria-pressed={isConfiguring}
            className="cursor-pointer"
            onClick={() => setIsConfiguring(true)}
          >
            반복 설정
          </Button>
        </div>
      )}
      {detail.series ? (
        <div className="space-y-1.5 rounded-lg bg-muted/50 px-3 py-2 text-xs">
          <p><span className="text-muted-foreground">반복 일정</span> · {formatRecurrenceSchedule(detail.series.rrule, initialStart)}</p>
          <p>
            <span className="text-muted-foreground">현재 열린 회차</span> · {detail.plannedOn ?? "계획일 없음"}
            {detail.plannedOn === dateKeyInTimeZone(new Date(), detail.series.timeZone) && " · 오늘에 표시"}
          </p>
          <p>
            <span className="text-muted-foreground">다음 반복 예정</span> · {detail.series.nextOccurrenceAt
              ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: detail.series.timeZone }).format(new Date(detail.series.nextOccurrenceAt))
              : detail.series.isActive ? "종료일 이후라 없음" : "반복이 중지되어 없음"}
          </p>
        </div>
      ) : isConfiguring ? (
        <p className="text-xs leading-5 text-muted-foreground">
          주기와 시작일을 정한 뒤 반복 시작을 누르면 현재 작업이 첫 회차가 됩니다.
        </p>
      ) : (
        <p className="text-xs leading-5 text-muted-foreground">
          이 작업은 한 번만 수행하는 일반 작업입니다. 반복 일정과 새 회차를 만들지 않습니다.
        </p>
      )}
      {showScheduleEditor && (
        <>
          <div className="space-y-2">
            <Label>빠른 설정</Label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="반복 빠른 설정">
              {([
                ["daily", 1, "매일"],
                ["weekly", 1, "매주"],
                ["weekly", 2, "격주"],
                ["monthly", 1, "매월"],
              ] as const).map(([presetFrequency, presetInterval, label]) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant={presetIsActive(presetFrequency, presetInterval) ? "default" : "outline"}
                  aria-pressed={presetIsActive(presetFrequency, presetInterval)}
                  onClick={() => applyPreset(presetFrequency, presetInterval)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="주기" id={`task-series-frequency-${detail.id}`}>
              <Select
                value={frequency}
                onValueChange={(value) => {
                  const nextFrequency = value as RecurrenceFrequency;
                  setFrequency(nextFrequency);
                  if (nextFrequency === "weekly" && weekdays.length === 0) {
                    setWeekdays([weekdayFromDateKey(startsOn)]);
                  }
                }}
              >
                <SelectTrigger id={`task-series-frequency-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="daily">매일</SelectItem><SelectItem value="weekly">매주</SelectItem><SelectItem value="monthly">매월</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="반복 간격" id={`task-series-interval-${detail.id}`}>
              <div className="relative">
                <Input
                  id={`task-series-interval-${detail.id}`}
                  type="number"
                  min="1"
                  max="52"
                  value={interval}
                  onChange={(event) => setInterval(
                    Math.min(52, Math.max(1, Number(event.target.value) || 1)),
                  )}
                  className="pr-14"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{intervalUnit}마다</span>
              </div>
            </Field>
            <Field label="시작일" id={`task-series-start-${detail.id}`}>
              <DatePicker id={`task-series-start-${detail.id}`} value={startsOn} onValueChange={setStartsOn} required />
            </Field>
            <Field label="종료일" id={`task-series-end-${detail.id}`}>
              <DatePicker id={`task-series-end-${detail.id}`} value={endsOn} onValueChange={setEndsOn} placeholder="종료 없음" />
            </Field>
          </div>
          {frequency === "weekly" && (
            <div className="space-y-2">
              <Label>반복 요일</Label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="반복 요일 선택">
                {WEEKDAY_OPTIONS.map(({ value, label }) => {
                  const selected = weekdays.includes(value);
                  return (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      className="size-8 cursor-pointer rounded-full p-0"
                      onClick={() => setWeekdays((current) => {
                        const next = selected
                          ? current.filter((weekday) => weekday !== value)
                          : [...current, value];
                        return recurrenceWeekdays.filter((weekday) => next.includes(weekday));
                      })}
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
              {!weeklyScheduleIsValid && (
                <p className="text-xs text-destructive">반복할 요일을 하나 이상 선택해주세요.</p>
              )}
            </div>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            열린 회차는 하나만 유지합니다. 현재 회차를 완료하면 위의 다음 반복 예정일에 새 회차를 만듭니다.
          </p>
          <div className="flex flex-wrap gap-2">
            {detail.series ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer"
                  onClick={() => updateSeries({
                    frequency,
                    interval,
                    weekdays: frequency === "weekly" ? weekdays : [],
                    startsOn,
                    endsOn: endsOn || null,
                    timeZone,
                  }, "반복 일정을 저장했습니다.")}
                  disabled={pending || !startsOn || !weeklyScheduleIsValid}
                >
                  <Save />반복 일정 저장
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer"
                  onClick={() => updateSeries({ refreshTemplateFromTaskId: detail.id }, "현재 작업과 하위 작업을 향후 반복에 반영했습니다.")}
                  disabled={pending}
                >
                  향후 반복에도 적용
                </Button>
                <Button
                  type="button"
                  variant={detail.series.isActive ? "outline" : "secondary"}
                  className="cursor-pointer"
                  onClick={() => updateSeries({ isActive: !detail.series?.isActive }, detail.series?.isActive ? "반복을 중지했습니다." : "반복을 다시 시작했습니다.")}
                  disabled={pending}
                >
                  {detail.series.isActive ? "반복 중지" : "반복 재개"}
                </Button>
              </>
            ) : (
              <Button type="button" variant="outline" className="cursor-pointer" onClick={createSeries} disabled={pending || !startsOn || !weeklyScheduleIsValid}>
                <Repeat2 />반복 시작
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SubtaskChecklist({
  items,
  pending,
  onToggle,
  onRename,
  onRemove,
  depth = 0,
}: {
  items: TaskDetailChild[];
  pending: boolean;
  onToggle: (child: TaskDetailChild, checked: boolean) => void;
  onRename: (child: TaskDetailChild, title: string) => void;
  onRemove: (child: TaskDetailChild) => void;
  depth?: number;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">아직 하위 작업이 없습니다.</p>;
  }

  function finishEditing(child: TaskDetailChild) {
    const title = editingTitle.trim();
    if (!title) return;
    setEditingId(null);
    if (title !== child.title) onRename(child, title);
  }

  return (
    <div className="space-y-2">
      {items.map((child) => (
        <div key={child.id}>
          <div
            className="flex items-center gap-2 text-sm"
            style={depth > 0 ? { paddingLeft: `${Math.min(depth, 6)}rem` } : undefined}
          >
            <Checkbox
              checked={child.status === "done"}
              disabled={pending}
              aria-label={`${child.title} 완료 상태`}
              onCheckedChange={(checked) => onToggle(child, checked === true)}
            />
            {editingId === child.id ? (
              <>
                <Input
                  className="h-10 min-w-0 flex-1 sm:h-7"
                  aria-label={`${child.title} 수정할 제목`}
                  value={editingTitle}
                  onChange={(event) => setEditingTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setEditingId(null);
                      return;
                    }
                    if (event.key !== "Enter" && event.key !== "NumpadEnter") return;
                    event.preventDefault();
                    if (!event.nativeEvent.isComposing) finishEditing(child);
                  }}
                  maxLength={240}
                  autoFocus
                />
                <Button type="button" size="icon-xs" variant="ghost" aria-label={`${child.title} 수정 저장`} title="수정 저장" onClick={() => finishEditing(child)} disabled={pending || !editingTitle.trim()}><Check /></Button>
                <Button type="button" size="icon-xs" variant="ghost" aria-label={`${child.title} 수정 취소`} title="수정 취소" onClick={() => setEditingId(null)} disabled={pending}><X /></Button>
              </>
            ) : (
              <>
                <span className={`min-w-0 flex-1 truncate ${child.status === "done" ? "text-muted-foreground line-through" : ""}`}>{child.title}</span>
                <div className="ml-auto flex shrink-0 items-center">
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`${child.title} 수정`} title="하위 작업 수정" onClick={() => { setEditingId(child.id); setEditingTitle(child.title); }} disabled={pending}><Pencil /></Button>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`${child.title} 제거`} title="하위 작업 제거" onClick={() => onRemove(child)} disabled={pending}><Trash2 /></Button>
                </div>
              </>
            )}
          </div>
          {child.children.length > 0 && (
            <SubtaskChecklist
              items={child.children}
              pending={pending}
              onToggle={onToggle}
              onRename={onRename}
              onRemove={onRemove}
              depth={depth + 1}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function flattenChildren(children: TaskDetailChild[]): TaskDetailChild[] {
  return children.flatMap((child) => [child, ...flattenChildren(child.children)]);
}

function dateKeyInTimeZone(value: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

function OptionSelect({ name, label, defaultValue, options }: { name: string; label: string; defaultValue: string | null; options: Array<{ id: string; name: string }> }) {
  const id = `task-${name}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><SearchableSelect id={id} name={name} defaultValue={defaultValue ?? "none"} searchPlaceholder={`${label} 검색`} options={[{ value: "none", label: "없음" }, ...options.map((option) => ({ value: option.id, label: option.name }))]} /></div>;
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function nullableValue(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text || null;
}

function selectNullable(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return text && text !== "none" ? text : null;
}

function getTaskSaveErrorDescription(error: unknown) {
  if (!(error instanceof ClientRequestError)) {
    return "예상하지 못한 오류가 발생했습니다. 화면을 새로고침한 뒤 다시 시도해주세요.";
  }
  if (error.kind === "network" || error.kind === "invalid-response") {
    return error.message;
  }
  if (error.status === 401) {
    return "로그인 정보가 만료되었습니다. 화면을 새로고침한 뒤 다시 저장해주세요.";
  }
  if (error.status !== null && error.status >= 500) {
    return "서버에서 저장을 처리하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.";
  }
  if (error.code === "INVALID_JSON") {
    return "입력 내용을 읽지 못했습니다. 화면을 새로고침한 뒤 다시 저장해주세요.";
  }
  if (error.code === "INVALID_INPUT") {
    return getTaskValidationMessage(error.payload);
  }
  return error.message === TASK_SAVE_ERROR_TITLE
    ? "입력 내용을 확인한 뒤 다시 저장해주세요."
    : error.message;
}

function getTaskValidationMessage(payload: unknown) {
  if (!isRecord(payload) || !Array.isArray(payload.issues)) {
    return "입력 내용을 확인한 뒤 다시 저장해주세요.";
  }
  const issue = payload.issues.find(isRecord);
  if (!issue) return "입력 내용을 확인한 뒤 다시 저장해주세요.";
  if (
    typeof issue.message === "string" &&
    /[가-힣]/.test(issue.message) &&
    issue.message.trim()
  ) {
    return issue.message.trim();
  }
  const field = Array.isArray(issue.path)
    ? issue.path.findLast((part) => typeof part === "string")
    : undefined;
  const messages: Record<string, string> = {
    title: "제목을 입력해주세요.",
    notes: "메모 내용을 확인해주세요.",
    status: "상태를 목록에서 다시 선택해주세요.",
    priority: "우선순위를 목록에서 다시 선택해주세요.",
    projectId: "프로젝트를 목록에서 다시 선택해주세요.",
    areaId: "영역을 목록에서 다시 선택해주세요.",
    plannedOn: "계획일을 올바른 날짜로 다시 선택해주세요.",
    dueOn: "마감일을 올바른 날짜로 다시 선택해주세요.",
    durationMinutes: "예상 시간은 5분 이상 1,440분 이하로 입력해주세요.",
    waitingFor: "기다리는 대상이나 조건을 입력해주세요.",
    parentTaskId: "상위 작업을 목록에서 다시 선택해주세요.",
    tagIds: "태그를 다시 선택해주세요.",
  };
  return typeof field === "string" && messages[field]
    ? messages[field]
    : "입력 내용을 확인한 뒤 다시 저장해주세요.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTaskEditorPayload(
  payload: TaskDetailPayload | TaskEditorPayload,
): payload is TaskEditorPayload {
  return "options" in payload;
}
