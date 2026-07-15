"use client";

import { CloudOff, Inbox, Loader2 } from "lucide-react";
import { useEffect, useMemo } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInboxSync, type PendingInboxTask } from "@/components/inbox-sync-provider";
import { TaskList } from "@/components/task-list";
import { Card, CardContent } from "@/components/ui/card";
import type { ProjectSummary, TaskSummary } from "@/modules/tasks/types";

type InboxTaskPanelProps = {
  tasks: TaskSummary[];
  projects: ProjectSummary[];
};

export function InboxTaskPanel({ tasks, projects }: InboxTaskPanelProps) {
  const { pendingTasks, acknowledgeTasks } = useInboxSync();
  const serverTaskIds = useMemo(() => tasks.map((task) => task.id), [tasks]);
  const serverTaskIdSet = useMemo(() => new Set(serverTaskIds), [serverTaskIds]);
  const visiblePendingTasks = pendingTasks.filter(
    (task) => !task.serverId || !serverTaskIdSet.has(task.serverId),
  );
  const syncing = visiblePendingTasks.some((task) => task.state !== "queued");

  useEffect(() => {
    acknowledgeTasks(serverTaskIds);
  }, [acknowledgeTasks, serverTaskIds]);

  return (
    <Card aria-busy={syncing}>
      <CardContent className="px-5">
        {visiblePendingTasks.length > 0 && (
          <div className={tasks.length > 0 ? "divide-y border-b" : "divide-y"}>
            {visiblePendingTasks.map((task) => <PendingTaskRow key={task.clientId} task={task} />)}
          </div>
        )}
        {tasks.length > 0 ? (
          <TaskList tasks={tasks} projects={projects} selectable />
        ) : visiblePendingTasks.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="인박스가 비었습니다"
            description="좋습니다. 떠오르는 것은 + 버튼으로 바로 붙잡으세요."
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function PendingTaskRow({ task }: { task: PendingInboxTask }) {
  const queued = task.state === "queued";
  return (
    <div
      data-inbox-pending-state={task.state}
      aria-disabled="true"
      className="flex gap-2 py-3 text-muted-foreground"
    >
      <span className="mt-0.5 inline-grid size-5 shrink-0 place-items-center rounded-full border">
        {queued ? (
          <CloudOff className="size-3" aria-hidden />
        ) : (
          <Loader2 data-inbox-sync-spinner="true" className="size-3.5 animate-spin" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground/75">{task.title}</p>
        <p className="mt-1 text-[11px]" role="status">{pendingStateLabel(task.state)}</p>
      </div>
    </div>
  );
}

function pendingStateLabel(state: PendingInboxTask["state"]) {
  if (state === "saving") return "저장 중";
  if (state === "syncing") return "동기화 중";
  if (state === "refreshing") return "목록 반영 중";
  return "동기화 대기";
}
