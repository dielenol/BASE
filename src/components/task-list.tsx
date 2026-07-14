"use client";

import { CalendarClock, CircleDashed, Folder, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export type TaskListItem = {
  id: string;
  title: string;
  notes: string | null;
  status: "inbox" | "active" | "waiting" | "someday" | "done" | "canceled";
  priority: number;
  plannedOn: string | null;
  dueOn: string | null;
  durationMinutes: number | null;
  waitingFor: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  areaId: string | null;
  areaName: string | null;
  parentTaskId: string | null;
  completedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
};

export function TaskList({ tasks, compact = false }: { tasks: TaskListItem[]; compact?: boolean }) {
  return (
    <div className="divide-y">
      {tasks.map((task) => <TaskRow key={task.id} task={task} compact={compact} />)}
    </div>
  );
}

function TaskRow({ task, compact }: { task: TaskListItem; compact: boolean }) {
  const router = useRouter();
  const [optimisticStatus, setOptimisticStatus] = useState(task.status);
  const [pending, startTransition] = useTransition();
  const done = optimisticStatus === "done";

  function patch(payload: Record<string, unknown>, message?: string) {
    startTransition(async () => {
      const response = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setOptimisticStatus(task.status);
        toast.error("작업을 변경하지 못했습니다.");
        return;
      }
      if (message) toast.success(message);
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const response = await fetch(`/api/v1/tasks/${task.id}`, { method: "DELETE" });
      if (response.ok) {
        toast.success("휴지통으로 이동했습니다.");
        router.refresh();
      } else toast.error("작업을 삭제하지 못했습니다.");
    });
  }

  return (
    <div className={cn("group flex gap-3 py-3", compact ? "px-0" : "px-1", pending && "opacity-60")}>
      {task.deletedAt ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`${task.title} 복원`}
          onClick={() => patch({ restore: true }, "작업을 복원했습니다.")}
        >
          <RotateCcw />
        </Button>
      ) : (
        <Checkbox
          className="mt-0.5 size-5 rounded-full"
          checked={done}
          aria-label={`${task.title} 완료 상태`}
          onCheckedChange={(checked) => {
            const status = checked ? "done" : "active";
            setOptimisticStatus(status);
            patch({ status });
          }}
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-2">
          <p className={cn("min-w-0 flex-1 text-sm font-medium leading-5", done && "text-muted-foreground line-through")}>{task.title}</p>
          {task.priority > 0 && <span className="mt-1 flex gap-0.5" aria-label={`우선순위 ${task.priority}`}>{Array.from({ length: task.priority }, (_, index) => <span key={index} className="size-1 rounded-full bg-orange-500" />)}</span>}
        </div>
        {!compact && task.notes && <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{task.notes}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {task.projectName && (
            <span className="inline-flex items-center gap-1"><Folder className="size-3" style={{ color: task.projectColor ?? undefined }} />{task.projectName}</span>
          )}
          {task.plannedOn && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" />{task.plannedOn}</span>}
          {task.dueOn && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">마감 {task.dueOn}</Badge>}
          {task.durationMinutes && <span>{task.durationMinutes}분</span>}
          {task.status === "waiting" && <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><CircleDashed className="size-3" />{task.waitingFor}</span>}
        </div>
      </div>
      {!task.deletedAt && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`${task.title} 휴지통으로 이동`}
          onClick={remove}
          className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
}
