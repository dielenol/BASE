import { CheckCircle2, Folder, Info, ListTodo, Repeat2, Search } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PageHeader } from "@/components/page-header";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { TaskList } from "@/components/task-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listProjects, listTasks } from "@/modules/tasks/repository";
import type { TaskSummary } from "@/modules/tasks/types";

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
  const projectId = typeof params.projectId === "string" ? params.projectId : undefined;
  const group = params.group === "project" || params.group === "status" || params.group === "planned" ? params.group : "none";
  const sort = params.sort === "planned" || params.sort === "due" || params.sort === "created" || params.sort === "title" ? params.sort : "priority";
  const [taskRows, projectRows] = await Promise.all([
    listTasks(user.id, { view, query, projectId, limit: 200 }),
    listProjects(user.id),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="GTD"
        title="할 일"
        description={view === "today"
          ? "계획일이 오늘이거나 마감일이 오늘까지 지난 미완료 작업을 봅니다."
          : view === "routines"
            ? "반복 주기와 체크리스트 원본을 관리하고 다음 실행일을 확인합니다."
            : view === "completed"
              ? "완료한 일반 작업과 반복 회차를 완료 시각이 최신인 순서로 봅니다."
              : "계획일, 마감일, 상태를 분리해 지금 할 수 있는 다음 행동을 선명하게 봅니다."}
        guide={pageGuides.tasks}
      />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {views.map(([key, label]) => <Button key={key} variant={view === key ? "default" : "outline"} size="sm" asChild><IntentPrefetchLink href={`/tasks?view=${key}`}>{label}<PendingLinkIndicator className="size-3.5" /></IntentPrefetchLink></Button>)}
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
          <span><strong className="font-medium text-foreground">완료 기록</strong> · 반복 작업은 완료한 회차별로 보존됩니다. 기록에서 현재 루틴 상태가 바뀌지 않도록 이 화면은 읽기 전용입니다.</span>
        </p>
      )}
      <form className={`mb-4 grid gap-2 ${view === "completed" ? "md:grid-cols-[minmax(180px,1fr)_180px_auto]" : "md:grid-cols-[minmax(180px,1fr)_180px_140px_140px_auto]"}`}>
        <input type="hidden" name="view" value={view} />
        <Input name="q" defaultValue={query} placeholder="제목과 메모 검색" aria-label="작업 검색" />
        <select name="projectId" defaultValue={projectId ?? ""} aria-label="프로젝트 필터" className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm"><option value="">전체 프로젝트</option>{projectRows.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
        {view !== "completed" && (
          <>
            <select name="group" defaultValue={group} aria-label="그룹" className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm"><option value="none">그룹 없음</option><option value="project">프로젝트별</option><option value="status">상태별</option><option value="planned">계획일별</option></select>
            <select name="sort" defaultValue={sort} aria-label="정렬" className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm"><option value="priority">우선순위</option><option value="planned">계획일</option><option value="due">마감일</option><option value="created">등록순</option><option value="title">제목</option></select>
          </>
        )}
        <Button type="submit" variant="outline" aria-label="검색"><Search /></Button>
      </form>
      <Card>
        <CardContent className="px-5">
          {taskRows.length > 0
            ? view === "completed"
              ? <CompletedTaskHistory tasks={taskRows} timeZone={user.timeZone} />
              : <TaskList tasks={taskRows} projects={projectRows} selectable groupBy={group} sortBy={sort} />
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

function CompletedTaskHistory({
  tasks,
  timeZone,
}: {
  tasks: TaskSummary[];
  timeZone: string;
}) {
  const formatter = new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });

  return (
    <div className="divide-y">
      {tasks.map((task) => (
        <div key={task.id} className="flex items-start gap-3 py-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-medium">{task.title}</p>
              {task.seriesId && <Badge variant="outline" className="h-5 gap-1 px-1.5 text-[10px]"><Repeat2 className="size-3" />반복 회차</Badge>}
            </div>
            {task.notes && <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{task.notes}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>{task.completedAt ? `완료 ${formatter.format(new Date(task.completedAt))}` : "완료 시각 없음"}</span>
              {task.projectName && <span className="inline-flex items-center gap-1"><Folder className="size-3" style={{ color: task.projectColor ?? undefined }} />{task.projectName}</span>}
              {task.plannedOn && <span>계획일 {task.plannedOn}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
