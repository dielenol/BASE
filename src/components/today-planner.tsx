"use client";

import { ArrowDown, ArrowUp, CalendarClock, Check, Inbox, Loader2, MoonStar, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { TaskDetailSheet } from "@/components/task-detail-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import type { FreeTimeSlot } from "@/modules/calendar/layout";
import type { TaskSummary } from "@/modules/tasks/types";

export function TodayPlanner({
  tasks: initialTasks,
  freeSlots,
  busyMinutes,
  workMinutes,
  today,
  tomorrow,
  timeZone,
}: {
  tasks: TaskSummary[];
  freeSlots: FreeTimeSlot[];
  busyMinutes: number;
  workMinutes: number;
  today: string;
  tomorrow: string;
  timeZone: string;
}) {
  const [tasks, setTasks] = useState(
    [...initialTasks].sort((left, right) => left.position - right.position),
  );
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const plannedMinutes = tasks
    .filter((task) => task.status !== "done")
    .reduce((sum, task) => sum + (task.durationMinutes ?? 0), 0);
  const remainingMinutes = workMinutes - busyMinutes - plannedMinutes;
  const unestimated = tasks.filter(
    (task) => task.status !== "done" && !task.durationMinutes,
  ).length;

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= tasks.length) return;
    const previous = tasks;
    const next = [...tasks];
    [next[index], next[target]] = [next[target], next[index]];
    setTasks(next);
    startTransition(async () => {
      const response = await fetch("/api/v1/tasks/reorder", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: next.map((task) => task.id) }),
      });
      if (!response.ok) {
        setTasks(previous);
        toast.error("작업 순서를 저장하지 못했습니다.");
        return;
      }
      router.refresh();
    });
  }

  function patchTask(task: TaskSummary, payload: Record<string, unknown>, message: string) {
    startTransition(async () => {
      const response = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        toast.error("작업을 변경하지 못했습니다.");
        return;
      }
      toast.success(message);
      if (
        (Object.hasOwn(payload, "plannedOn") && payload.plannedOn !== today) ||
        payload.status === "inbox"
      ) {
        setTasks((current) => current.filter((item) => item.id !== task.id));
      } else {
        const taskPatch = payload as Partial<TaskSummary>;
        setTasks((current) => current.map((item) => item.id === task.id ? { ...item, ...taskPatch } : item));
      }
      router.refresh();
    });
  }

  function schedule(task: TaskSummary) {
    const duration = task.durationMinutes ?? 60;
    const slot = freeSlots.find((candidate) => candidate.durationMinutes >= duration);
    if (!slot) {
      toast.error("남은 빈 시간이 부족합니다. Calendar에서 직접 조정해주세요.");
      return;
    }
    startTransition(async () => {
      const startsAt = new Date(slot.startsAt);
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);
      const response = await fetch("/api/v1/calendar/time-blocks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: task.id, startsAt, endsAt, timeZone, force: false }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message ?? "시간 블록을 만들지 못했습니다.");
        return;
      }
      toast.success(`${formatTime(slot.startsAt, timeZone)}에 ${duration}분을 배치했습니다.`);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle>오늘의 용량</CardTitle><CardDescription>08:00–20:00 기준 일정과 예상 작업 시간을 합산합니다.</CardDescription></div><Badge variant={remainingMinutes < 0 ? "destructive" : "outline"}>{remainingMinutes < 0 ? `${Math.abs(remainingMinutes)}분 과부하` : `${remainingMinutes}분 여유`}</Badge></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center"><CapacityMetric label="일정" value={busyMinutes} /><CapacityMetric label="작업" value={plannedMinutes} /><CapacityMetric label="미산정" value={unestimated} suffix="개" /></div>
          <Progress value={Math.min(100, ((busyMinutes + plannedMinutes) / workMinutes) * 100)} />
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">{freeSlots.slice(0, 4).map((slot) => <Badge key={slot.startsAt} variant="outline">{formatTime(slot.startsAt, timeZone)}–{formatTime(slot.endsAt, timeZone)} · {slot.durationMinutes}분</Badge>)}{freeSlots.length === 0 && <span>추천할 빈 시간이 없습니다.</span>}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0"><div><CardTitle>오늘의 다음 행동</CardTitle><CardDescription>순서를 정하고 빈 시간에 배치한 뒤 하루를 마감합니다.</CardDescription></div><DayCloseDialog tasks={tasks.filter((task) => task.status !== "done")} completedCount={tasks.filter((task) => task.status === "done").length} tomorrow={tomorrow} onPatch={patchTask} pending={pending} /></CardHeader>
        <CardContent className="px-5">
          {tasks.length === 0 ? <div className="py-12 text-center"><Check className="mx-auto mb-2 size-8 text-emerald-600" /><p className="font-medium">오늘 계획한 작업이 없습니다.</p><p className="mt-1 text-sm text-muted-foreground">Calendar에서 작업을 배치하거나 여유를 지키세요.</p></div> : <div className="divide-y">{tasks.map((task, index) => <div key={task.id} className="flex items-start gap-2 py-3"><Checkbox className="mt-1 size-5 rounded-full" checked={task.status === "done"} onCheckedChange={(checked) => patchTask(task, { status: checked ? "done" : "active" }, checked ? "작업을 완료했습니다." : "작업을 다시 열었습니다.")} /><div className="min-w-0 flex-1"><p className={task.status === "done" ? "text-sm text-muted-foreground line-through" : "text-sm font-medium"}>{task.title}</p><p className="mt-1 text-xs text-muted-foreground">{task.durationMinutes ? `${task.durationMinutes}분` : "예상 시간 미입력"}{task.dueOn ? ` · 마감 ${task.dueOn}` : ""}</p><div className="mt-2 flex flex-wrap gap-1"><Button size="xs" variant="outline" onClick={() => schedule(task)} disabled={pending || task.status === "done"}><CalendarClock />빈 시간 배치</Button><Button size="xs" variant="ghost" onClick={() => patchTask(task, { plannedOn: tomorrow, status: "active" }, "내일로 연기했습니다.")} disabled={pending}><RotateCcw />내일</Button><Input type="date" aria-label={`${task.title} 특정일로 연기`} className="h-7 w-32 text-xs" onChange={(event) => event.target.value && patchTask(task, { plannedOn: event.target.value, status: "active" }, `${event.target.value}로 연기했습니다.`)} disabled={pending} /><Button size="xs" variant="ghost" onClick={() => patchTask(task, { plannedOn: null, status: "inbox" }, "인박스로 이동했습니다.")} disabled={pending}><Inbox />Inbox</Button><TaskDetailSheet task={task} trigger={<Button size="xs" variant="ghost">상세</Button>} /></div></div><div className="flex flex-col"><Button size="icon-xs" variant="ghost" aria-label={`${task.title} 위로`} onClick={() => move(index, -1)} disabled={pending || index === 0}><ArrowUp /></Button><Button size="icon-xs" variant="ghost" aria-label={`${task.title} 아래로`} onClick={() => move(index, 1)} disabled={pending || index === tasks.length - 1}><ArrowDown /></Button></div></div>)}</div>}
        </CardContent>
      </Card>
    </div>
  );
}

function DayCloseDialog({ tasks, completedCount, tomorrow, onPatch, pending }: { tasks: TaskSummary[]; completedCount: number; tomorrow: string; onPatch: (task: TaskSummary, payload: Record<string, unknown>, message: string) => void; pending: boolean }) {
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) setStep(0); }}><DialogTrigger asChild><Button variant="outline"><MoonStar />하루 마감</Button></DialogTrigger><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>하루 마감 · {step + 1}/3</DialogTitle><DialogDescription>{step === 0 ? "완료한 일과 남은 약속을 확인합니다." : step === 1 ? "미완료 작업을 내일, 특정일, Inbox 또는 완료로 처리합니다." : "오늘의 열린 약속을 모두 정리했습니다."}</DialogDescription></DialogHeader>{step === 0 && <div className="grid grid-cols-2 gap-3"><CapacityMetric label="완료" value={completedCount} suffix="개" /><CapacityMetric label="미완료" value={tasks.length} suffix="개" /></div>}{step === 1 && <div className="max-h-80 space-y-2 overflow-y-auto">{tasks.length === 0 ? <p className="rounded-lg bg-muted p-6 text-center text-sm">처리할 미완료 작업이 없습니다.</p> : tasks.map((task) => <div key={task.id} className="rounded-lg border p-3"><p className="text-sm font-medium">{task.title}</p><div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => onPatch(task, { plannedOn: tomorrow, status: "active" }, "내일로 연기했습니다.")} disabled={pending}>내일</Button><Input type="date" aria-label={`${task.title} 마감 연기일`} className="w-36" onChange={(event) => event.target.value && onPatch(task, { plannedOn: event.target.value, status: "active" }, `${event.target.value}로 연기했습니다.`)} disabled={pending} /><Button size="sm" variant="outline" onClick={() => onPatch(task, { plannedOn: null, status: "inbox" }, "인박스로 이동했습니다.")} disabled={pending}>Inbox</Button><Button size="sm" onClick={() => onPatch(task, { status: "done" }, "작업을 완료했습니다.")} disabled={pending}>완료</Button></div></div>)}</div>}{step === 2 && <div className="rounded-xl border border-dashed p-10 text-center">{tasks.length === 0 ? <><Check className="mx-auto mb-3 size-9 text-emerald-600" /><p className="font-medium">오늘을 닫을 준비가 됐습니다.</p></> : <><Loader2 className="mx-auto mb-3 size-7 animate-spin text-muted-foreground" /><p className="font-medium">아직 {tasks.length}개 작업을 처리해야 합니다.</p></>}</div>}<DialogFooter className="flex-row justify-between"><Button variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>이전</Button>{step < 2 ? <Button onClick={() => setStep((current) => current + 1)}>다음</Button> : <Button onClick={() => setOpen(false)} disabled={tasks.length > 0}>마감 완료</Button>}</DialogFooter></DialogContent></Dialog>;
}

function CapacityMetric({ label, value, suffix = "분" }: { label: string; value: number; suffix?: string }) {
  return <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold">{value.toLocaleString()}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{suffix}</span></p></div>;
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}
