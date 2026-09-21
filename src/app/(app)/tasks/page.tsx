import { CheckCircle2, Info, ListTodo } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PageHeader } from "@/components/page-header";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { TaskDeepLink } from "@/components/task-deep-link";
import { TaskPagination } from "@/components/task-pagination";
import { TaskTagManager } from "@/components/task-tag-manager";
import { TaskList } from "@/components/task-list";
import { TaskFilterBar } from "@/components/task-filter-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { TaskNotFoundError, getTaskDetail, listProjectOptions, listTaskPage, listTags } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "할 일" };

const views = [
  ["all", "전체"],
  ["today", "오늘"],
  ["upcoming", "예정"],
  ["waiting", "대기"],
  ["someday", "언젠가"],
  ["routines", "루틴"],
  ["completed", "완료"],
  ["trash", "휴지통"],
] as const;

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const view = views.some(([key]) => key === params.view) ? (params.view as (typeof views)[number][0]) : "all";
  const query = typeof params.q === "string" ? params.q : undefined;
  const projectId = validUuid(params.projectId);
  const group = params.group === "project" || params.group === "status" || params.group === "planned" ? params.group : "none";
  const sort = params.sort === "planned" || params.sort === "due" || params.sort === "created" || params.sort === "title" ? params.sort : "priority";
  const tagId = validUuid(params.tagId);
  const upcomingBy = params.upcomingBy === "planned" || params.upcomingBy === "due" ? params.upcomingBy : "either";
  const range = params.range === "30" || params.range === "all" ? params.range : "7";
  const page = Math.max(1, Number(params.page) || 1);
  const taskId = typeof params.taskId === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(params.taskId) ? params.taskId : undefined;
  const [taskPage, projectRows, tagRows, linkedTask] = await Promise.all([
    listTaskPage(user.id, { view, query, projectId, tagId, upcomingBy, range, sort, page }),
    listProjectOptions(user.id),
    listTags(user.id),
    taskId ? getTaskDetail(user.id, taskId).catch((error: unknown) => { if (error instanceof TaskNotFoundError) return null; throw error; }) : null,
  ]);
  const taskRows = taskPage.tasks;
  return (
    <>
      <PageHeader
        eyebrow="GTD"
        title="할 일"
        actions={<TaskTagManager tags={tagRows} />}
        description={view === "today"
          ? "계획일이 오늘이거나 마감일이 오늘까지 지난 미완료 작업을 봅니다."
          : view === "routines"
            ? "반복 주기와 체크리스트 원본을 관리하고 다음 실행일을 확인합니다."
            : view === "completed"
              ? "완료한 일반 작업과 반복 회차를 완료 시각이 최신인 순서로 봅니다."
              : "계획일, 마감일, 상태를 분리해 지금 할 수 있는 다음 행동을 선명하게 봅니다."}
        guide={pageGuides.tasks}
      />
      <div className="relative mb-4 after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-8 after:bg-gradient-to-l after:from-background after:to-transparent md:after:hidden">
        <div className="flex gap-2 overflow-x-auto pb-1 pr-6 md:pr-0" data-task-view-tabs>
          {views.map(([key, label]) => <Button key={key} variant={view === key ? "default" : "outline"} size="sm" asChild><IntentPrefetchLink href={`/tasks?view=${key}`}>{label}<PendingLinkIndicator className="size-3.5" /></IntentPrefetchLink></Button>)}
        </div>
      </div>
      {view === "today" && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span><strong className="font-medium text-foreground">오늘 표시 기준</strong> · 계획일이 오늘이거나 마감일이 오늘까지 지난 미완료 작업입니다. 반복 작업은 현재 열린 회차의 계획일이 오늘이면 함께 표시됩니다.</span>
        </p>
      )}
      {view === "routines" && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span><strong className="font-medium text-foreground">루틴 등록</strong> · 인박스에서 작업을 만든 뒤 상세의 반복 설정을 사용하세요. 열린 회차를 수정하고 ‘향후 반복에도 적용’을 누르면 다음 회차 체크리스트에도 반영됩니다.</span>
        </p>
      )}
      {view === "completed" && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span><strong className="font-medium text-foreground">완료 기록</strong> · 완료 취소로 작업을 진행 상태로 되돌릴 수 있습니다. 반복 작업은 다음 회차와 중복되지 않도록 함께 정리됩니다.</span>
        </p>
      )}
      <TaskFilterBar
        view={view}
        query={query}
        projectId={projectId}
        group={group}
        sort={sort}
        completed={view === "completed"}
        projects={projectRows}
        tags={tagRows}
        tagId={tagId}
        upcomingBy={upcomingBy}
        range={range}
      />
      {linkedTask && <TaskDeepLink key={linkedTask.id} task={linkedTask} />}
      <TaskPagination {...taskPage} pathname="/tasks" params={params} />
      <Card>
        <CardContent className="px-5">
          {taskRows.length > 0
            ? view === "completed"
              ? <TaskList preSorted tasks={taskRows} hierarchyContext={taskPage.hierarchyContext} groupBy="completed" sortBy="completed" timeZone={user.timeZone} />
              : <TaskList preSorted tasks={taskRows} hierarchyContext={taskPage.hierarchyContext} projects={projectRows} preloadDetails selectable groupBy={group} sortBy={sort} timeZone={user.timeZone} />
            : <EmptyState
                icon={view === "completed" ? CheckCircle2 : ListTodo}
                title={view === "completed" ? "완료 기록이 없습니다" : "표시할 작업이 없습니다"}
                description={view === "completed" ? "작업을 완료하면 일반 작업과 반복 회차가 여기에 쌓입니다." : "오른쪽 아래 + 버튼으로 인박스에 먼저 추가하세요."}
              />}
        </CardContent>
      </Card>
    </>
  );
}

function validUuid(value: string | string[] | undefined) {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value) ? value : undefined;
}
