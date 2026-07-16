"use client";

import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Loader2,
  PanelRightOpen,
  Plus,
  Repeat2,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import type {
  ProjectSummary,
  TaskDetail,
  TaskDetailChild,
  TaskStatus,
  TaskSummary,
} from "@/modules/tasks/types";

type AreaOption = { id: string; name: string; color: string };
type TagOption = { id: string; name: string; color: string };

const STATUS_LABELS: Record<TaskStatus, string> = {
  inbox: "인박스",
  active: "진행",
  waiting: "대기",
  someday: "언젠가",
  done: "완료",
  canceled: "취소",
};

export function TaskDetailSheet({
  task,
  trigger,
  open: controlledOpen,
  onOpenChange,
  previousTask,
  nextTask,
  onNavigate,
}: {
  task: TaskSummary;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  previousTask?: TaskSummary;
  nextTask?: TaskSummary;
  onNavigate?: (task: TaskSummary) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [areas, setAreas] = useState<AreaOption[]>([]);
  const [tags, setTags] = useState<TagOption[]>([]);
  const [candidateTasks, setCandidateTasks] = useState<TaskSummary[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function setOpen(next: boolean) {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      fetch(`/api/v1/tasks/${task.id}`).then(readJson),
      fetch("/api/v1/projects").then(readJson),
      fetch("/api/v1/areas").then(readJson),
      fetch("/api/v1/tags").then(readJson),
      fetch("/api/v1/tasks?view=all&limit=200").then(readJson),
    ])
      .then(([taskPayload, projectPayload, areaPayload, tagPayload, taskListPayload]) => {
        if (!active) return;
        const nextDetail = taskPayload.task as TaskDetail;
        setDetail(nextDetail);
        setProjects((projectPayload.projects as ProjectSummary[]) ?? []);
        setAreas((areaPayload.areas as AreaOption[]) ?? []);
        setTags((tagPayload.tags as TagOption[]) ?? []);
        setCandidateTasks((taskListPayload.tasks as TaskSummary[]) ?? []);
        setSelectedTagIds(nextDetail.tags.map((tag) => tag.id));
        setStatus(nextDetail.status);
        setTimeZone(String(taskPayload.timeZone ?? "Asia/Seoul"));
      })
      .catch(() => active && toast.error("작업 상세를 불러오지 못했습니다."));
    return () => {
      active = false;
    };
  }, [open, task.id]);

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

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      const response = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        toast.error("작업을 저장하지 못했습니다.");
        return;
      }
      toast.success("작업 상세를 저장했습니다.");
      setOpen(false);
      router.refresh();
    });
  }

  function createSubtask() {
    const title = subtaskTitle.trim();
    if (!title || !detail) return;
    startTransition(async () => {
      const response = await fetch("/api/v1/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          status: "active",
          parentTaskId: detail.id,
          projectId: detail.projectId,
          areaId: detail.areaId,
        }),
      });
      if (!response.ok) {
        toast.error("하위 작업을 추가하지 못했습니다.");
        return;
      }
      toast.success("하위 작업을 추가했습니다.");
      setSubtaskTitle("");
      await refreshDetail();
      router.refresh();
    });
  }

  function toggleSubtask(child: TaskDetailChild, checked: boolean) {
    if (!detail) return;
    startTransition(async () => {
      const response = await fetch(`/api/v1/tasks/${child.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: checked ? "done" : "active" }),
      });
      if (!response.ok) {
        toast.error("하위 작업 상태를 변경하지 못했습니다.");
        return;
      }
      await refreshDetail();
      toast.success(checked ? "하위 작업을 완료했습니다." : "하위 작업을 다시 열었습니다.");
      router.refresh();
    });
  }

  async function refreshDetail() {
    const payload = await fetch(`/api/v1/tasks/${task.id}`).then(readJson);
    const nextDetail = payload.task as TaskDetail;
    setDetail(nextDetail);
    setStatus(nextDetail.status);
    setSelectedTagIds(nextDetail.tags.map((tag) => tag.id));
    setTimeZone(String(payload.timeZone ?? timeZone));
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
      <SheetContent className="gap-0 overflow-hidden data-[side=right]:w-full sm:data-[side=right]:max-w-xl">
        <SheetHeader className="shrink-0 border-b pr-12">
          <SheetTitle>작업 상세</SheetTitle>
          <SheetDescription>프로젝트·상태·일정·태그·반복을 한곳에서 관리합니다.</SheetDescription>
          {onNavigate && (
            <div className="flex items-center gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => previousTask && onNavigate(previousTask)} disabled={!previousTask} aria-label="이전 작업"><ChevronUp />이전</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => nextTask && onNavigate(nextTask)} disabled={!nextTask} aria-label="다음 작업"><ChevronDown />다음</Button>
              <span className="text-[11px] text-muted-foreground">⌥↑ / ⌥↓</span>
            </div>
          )}
        </SheetHeader>
        {!detail ? (
          <div className="grid flex-1 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <form key={`${detail.id}-${String(detail.completedAt)}`} onSubmit={save} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              <Field label="제목" id={`task-title-${detail.id}`}>
                <Input id={`task-title-${detail.id}`} name="title" required maxLength={240} defaultValue={detail.title} />
              </Field>
              <Field label="메모" id={`task-notes-${detail.id}`}>
                <Textarea id={`task-notes-${detail.id}`} name="notes" maxLength={20_000} defaultValue={detail.notes ?? ""} className="min-h-28" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="상태" id={`task-status-${detail.id}`}>
                  <Select value={status} onValueChange={(value) => setStatus(value as TaskStatus)}>
                    <SelectTrigger id={`task-status-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="우선순위" id={`task-priority-${detail.id}`}>
                  <Select name="priority" defaultValue={String(detail.priority)}>
                    <SelectTrigger id={`task-priority-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{[0, 1, 2, 3, 4].map((value) => <SelectItem key={value} value={String(value)}>{value === 0 ? "없음" : `${value}단계`}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              </div>
              {status === "waiting" && <Field label="기다리는 대상·조건" id={`task-waiting-${detail.id}`}><Input id={`task-waiting-${detail.id}`} name="waitingFor" required defaultValue={detail.waitingFor ?? ""} /></Field>}
              <div className="grid gap-3 sm:grid-cols-2">
                <OptionSelect name="projectId" label="프로젝트" defaultValue={detail.projectId} options={projects} />
                <OptionSelect name="areaId" label="영역" defaultValue={detail.areaId} options={areas} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="계획일" id={`task-planned-${detail.id}`}><DatePicker id={`task-planned-${detail.id}`} name="plannedOn" defaultValue={detail.plannedOn} /></Field>
                <Field label="마감일" id={`task-due-${detail.id}`}><DatePicker id={`task-due-${detail.id}`} name="dueOn" defaultValue={detail.dueOn} /></Field>
                <Field label="예상 시간(분)" id={`task-duration-${detail.id}`}><Input id={`task-duration-${detail.id}`} name="durationMinutes" type="number" min="5" max="1440" step="5" defaultValue={detail.durationMinutes ?? ""} /></Field>
              </div>
              <Field label="상위 작업" id={`task-parent-${detail.id}`}>
                <Select name="parentTaskId" defaultValue={detail.parentTaskId ?? "none"}>
                  <SelectTrigger id={`task-parent-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">상위 작업 없음</SelectItem>{candidateTasks.filter((candidate) => candidate.id !== detail.id && candidate.parentTaskId !== detail.id).map((candidate) => <SelectItem key={candidate.id} value={candidate.id}>{candidate.title}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <div className="space-y-2">
                <Label>태그</Label>
                <div className="flex flex-wrap gap-2">
                  {tags.length === 0 ? <p className="text-xs text-muted-foreground">등록된 태그가 없습니다.</p> : tags.map((tag) => <label key={tag.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs"><Checkbox checked={selectedTagIds.includes(tag.id)} onCheckedChange={(checked) => setSelectedTagIds((current) => checked === true ? [...new Set([...current, tag.id])] : current.filter((id) => id !== tag.id))} /><span className="size-2 rounded-full" style={{ backgroundColor: tag.color }} />{tag.name}</label>)}
                </div>
              </div>
              <div className="space-y-3 rounded-xl border p-3">
                <div className="flex items-center justify-between"><div><p className="text-sm font-medium">하위 작업</p><p className="text-xs text-muted-foreground">{flattenChildren(detail.children).length}개</p></div><Badge variant="outline">{flattenChildren(detail.children).filter((child) => child.status === "done").length}/{flattenChildren(detail.children).length}</Badge></div>
                <SubtaskChecklist items={detail.children} pending={pending} onToggle={toggleSubtask} />
                <div className="flex gap-2"><Input value={subtaskTitle} onChange={(event) => setSubtaskTitle(event.target.value)} placeholder="하위 작업 추가" maxLength={240} /><Button type="button" variant="outline" onClick={createSubtask} disabled={pending || !subtaskTitle.trim()}><Plus />추가</Button></div>
              </div>
              <SeriesEditor detail={detail} timeZone={timeZone} pending={pending} startTransition={startTransition} onUpdated={refreshDetail} />
            </div>
            <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-end">
              <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Save />}저장</Button>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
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
    ? endDateFromRrule(detail.series.rrule, detail.series.timeZone)
    : "";
  const [frequency, setFrequency] = useState(initialFrequency);
  const [startsOn, setStartsOn] = useState(initialStart);
  const [endsOn, setEndsOn] = useState(initialEnd);
  const router = useRouter();

  function createSeries() {
    startTransition(async () => {
      const response = await fetch("/api/v1/task-series", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sourceTaskId: detail.id,
          frequency,
          startsOn,
          endsOn: endsOn || null,
          timeZone,
        }),
      });
      if (!response.ok) {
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
      const response = await fetch(`/api/v1/task-series/${detail.series!.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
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
      <div className="space-y-2 rounded-xl border p-3">
        <div className="flex items-center gap-2"><Repeat2 className="size-4" /><p className="text-sm font-medium">반복</p></div>
        <p className="text-xs leading-5 text-muted-foreground">
          하위 작업은 최상위 루틴의 반복 규칙을 따릅니다. 반복 설정은 최상위 작업에서 변경하세요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border p-3">
      <div className="flex items-center gap-2"><Repeat2 className="size-4" /><p className="text-sm font-medium">반복</p></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="주기" id={`task-series-frequency-${detail.id}`}>
          <Select value={frequency} onValueChange={setFrequency}>
            <SelectTrigger id={`task-series-frequency-${detail.id}`} className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="daily">매일</SelectItem><SelectItem value="weekly">매주</SelectItem><SelectItem value="monthly">매월</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field label="시작일" id={`task-series-start-${detail.id}`}>
          <DatePicker id={`task-series-start-${detail.id}`} value={startsOn} onValueChange={setStartsOn} required />
        </Field>
        <Field label="종료일" id={`task-series-end-${detail.id}`}>
          <DatePicker id={`task-series-end-${detail.id}`} value={endsOn} onValueChange={setEndsOn} placeholder="종료 없음" />
        </Field>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        미래 작업을 여러 건 미리 만들지 않습니다. 열린 회차는 하나만 유지하고 완료하면 다음 회차 하나를 준비합니다.
      </p>
      {detail.series?.nextOccurrenceAt && (
        <p className="text-xs text-muted-foreground">
          <CalendarClock className="mr-1 inline size-3" />
          다음 회차 {new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: detail.series.timeZone }).format(new Date(detail.series.nextOccurrenceAt))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {detail.series ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => updateSeries({ frequency, startsOn, endsOn: endsOn || null, timeZone }, "반복 일정을 저장했습니다.")}
              disabled={pending || !startsOn}
            >
              <Save />반복 일정 저장
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => updateSeries({ refreshTemplateFromTaskId: detail.id }, "현재 작업과 하위 작업을 향후 반복에 반영했습니다.")}
              disabled={pending}
            >
              향후 반복에도 적용
            </Button>
            <Button
              type="button"
              variant={detail.series.isActive ? "outline" : "secondary"}
              onClick={() => updateSeries({ isActive: !detail.series?.isActive }, detail.series?.isActive ? "반복을 중지했습니다." : "반복을 다시 시작했습니다.")}
              disabled={pending}
            >
              {detail.series.isActive ? "반복 중지" : "반복 재개"}
            </Button>
          </>
        ) : (
          <Button type="button" variant="outline" onClick={createSeries} disabled={pending || !startsOn}>
            <Repeat2 />반복 설정
          </Button>
        )}
      </div>
    </div>
  );
}

function SubtaskChecklist({
  items,
  pending,
  onToggle,
  depth = 0,
}: {
  items: TaskDetailChild[];
  pending: boolean;
  onToggle: (child: TaskDetailChild, checked: boolean) => void;
  depth?: number;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">아직 하위 작업이 없습니다.</p>;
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
            <span className={child.status === "done" ? "text-muted-foreground line-through" : ""}>{child.title}</span>
          </div>
          {child.children.length > 0 && (
            <SubtaskChecklist
              items={child.children}
              pending={pending}
              onToggle={onToggle}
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

function frequencyFromRrule(rrule: string) {
  if (rrule.includes("FREQ=DAILY")) return "daily";
  if (rrule.includes("FREQ=MONTHLY")) return "monthly";
  return "weekly";
}

function endDateFromRrule(rrule: string, timeZone: string) {
  const until = /(?:^|;)UNTIL=(\d{8}T\d{6}Z)(?:;|$)/.exec(rrule)?.[1];
  if (!until) return "";
  return dateKeyInTimeZone(
    new Date(
      until.replace(
        /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
        "$1-$2-$3T$4:$5:$6Z",
      ),
    ),
    timeZone,
  );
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
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Select name={name} defaultValue={defaultValue ?? "none"}><SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">없음</SelectItem>{options.map((option) => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}</SelectContent></Select></div>;
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

async function readJson(response: Response) {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message ?? "Request failed");
  return payload as Record<string, unknown>;
}

function nullableValue(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text || null;
}

function selectNullable(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return text && text !== "none" ? text : null;
}
