"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTaskHierarchyAction } from "@/components/task-hierarchy-action-provider";
import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { HabitSummary } from "@/modules/habits/types";
export function HabitCompletion({ habit }: { habit: HabitSummary }) {
  const router = useRouter();
  const runHierarchyAction = useTaskHierarchyAction();
  const [pending, startTransition] = useTransition();
  const task = habit.todayTask;
  if (!task) return <p className="text-xs text-muted-foreground">오늘 실행할 회차가 없습니다.</p>;
  return <Button size="sm" variant={task.done ? "outline" : "default"} disabled={pending || habit.archived || !habit.seriesActive} aria-label={`${habit.title} ${task.done ? "완료 취소" : "오늘 완료"}`} onClick={() => startTransition(async () => {
    try {
      const result = await runHierarchyAction((cascade) => requestJson(`/api/v1/tasks/${task.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: task.done ? "active" : "done", ...(cascade === undefined ? {} : { cascade }) }),
      }, "습관 완료 상태를 바꾸지 못했습니다."));
      if (result.confirmed) router.refresh();
    } catch (error) { toast.error(getClientRequestMessage(error, "습관 완료 상태를 바꾸지 못했습니다.")); }
  })}>{pending ? "저장 중…" : task.done ? "완료 취소" : "오늘 완료"}</Button>;
}
