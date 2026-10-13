"use client";

import { CloudOff, Inbox, Loader2, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { useInboxSync, type PendingInboxTask } from "@/components/inbox-sync-provider";
import { TaskList } from "@/components/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { TaskHierarchyContext } from "@/modules/tasks/hierarchy";
import type { TaskProjectOption, TaskSummary } from "@/modules/tasks/types";

type InboxTaskPanelProps = {
  tasks: TaskSummary[];
  hierarchyContext?: TaskHierarchyContext;
  reconciliationTaskIds?: string[];
  projects: TaskProjectOption[];
  timeZone: string;
};

export function InboxTaskPanel({ tasks, projects, timeZone, hierarchyContext, reconciliationTaskIds }: InboxTaskPanelProps) {
  const { pendingTasks, acknowledgeTasks } = useInboxSync();
  const serverTaskIds = useMemo(() => reconciliationTaskIds ?? tasks.map((task) => task.id), [tasks, reconciliationTaskIds]);
  const serverTaskIdSet = useMemo(() => new Set(serverTaskIds), [serverTaskIds]);
  const visiblePendingTasks = pendingTasks.filter(
    (task) => !task.serverId || !serverTaskIdSet.has(task.serverId),
  );
  const syncing = visiblePendingTasks.some((task) => task.state === "saving" || task.state === "syncing" || task.state === "refreshing");

  useEffect(() => {
    acknowledgeTasks(serverTaskIds);
  }, [acknowledgeTasks, serverTaskIds]);

  return (
    <Card aria-busy={syncing}>
      <CardContent className="px-5">
        <InlineInboxCapture />
        {visiblePendingTasks.length > 0 && (
          <div className={tasks.length > 0 ? "divide-y border-b" : "divide-y"}>
            {visiblePendingTasks.map((task) => <PendingTaskRow key={task.clientId} task={task} />)}
          </div>
        )}
        {tasks.length > 0 ? (
          <TaskList preSorted tasks={tasks} hierarchyContext={hierarchyContext} projects={projects} selectable timeZone={timeZone} />
        ) : visiblePendingTasks.length === 0 ? (
          <div className="pt-4">
            <EmptyState
              icon={Inbox}
              title="인박스가 비었습니다"
              description="좋습니다. 위 입력창에 떠오르는 것을 바로 붙잡아 보세요."
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InlineInboxCapture() {
  const { captureTask } = useInboxSync();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const submittedTitle = title.trim();
    if (!submittedTitle || savingRef.current) return;

    savingRef.current = true;
    setSaving(true);
    setTitle("");
    try {
      const result = await captureTask(submittedTitle);
      if (result.outcome === "failed") {
          toast.error(result.message ?? "작업을 기기에 보존했습니다. 복구 화면에서 다시 시도하세요.");
        } else if (result.outcome === "queued") {
        toast.info("오프라인 인박스에 저장했습니다. 연결되면 자동 동기화됩니다.");
      } else {
        toast.success("인박스에 추가했습니다.");
      }
    } catch (error) {
      setTitle((current) => current || submittedTitle);
      toast.error(error instanceof Error ? error.message : "인박스 추가에 실패했습니다.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      aria-label="인박스 바로 추가"
      aria-busy={saving}
      onSubmit={submit}
      className="flex gap-2 border-b pb-4"
    >
      <Input
        aria-label="인박스에 바로 추가할 작업 제목"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="떠오른 작업을 입력하고 Enter"
        maxLength={240}
        readOnly={saving}
        className="h-10"
      />
      <Button type="submit" disabled={saving || !title.trim()} className="h-10 px-3">
        {saving ? <Loader2 className="animate-spin" /> : <Plus />}
        추가
      </Button>
    </form>
  );
}

function PendingTaskRow({ task }: { task: PendingInboxTask }) {
  const queued = task.state === "queued" || task.state === "failed";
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
  if (state === "failed") return "동기화 실패 · 복구 화면에서 확인하세요.";
  if (state === "saving") return "저장 중";
  if (state === "syncing") return "동기화 중";
  if (state === "refreshing") return "목록 반영 중";
  return "동기화 대기";
}
