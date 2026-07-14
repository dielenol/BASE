import { ListTodo, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TaskList } from "@/components/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePageUser } from "@/modules/auth/page";
import { listTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "할 일" };

const views = [
  ["all", "전체"],
  ["today", "오늘"],
  ["upcoming", "예정"],
  ["waiting", "대기"],
  ["someday", "언젠가"],
  ["trash", "휴지통"],
] as const;

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const view = views.some(([key]) => key === params.view) ? (params.view as (typeof views)[number][0]) : "all";
  const query = typeof params.q === "string" ? params.q : undefined;
  const taskRows = await listTasks(user.id, { view, query, limit: 200 });
  return (
    <>
      <PageHeader eyebrow="GTD" title="할 일" description="계획일, 마감일, 상태를 분리해 지금 할 수 있는 다음 행동을 선명하게 봅니다." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {views.map(([key, label]) => <Button key={key} variant={view === key ? "default" : "outline"} size="sm" asChild><Link href={`/tasks?view=${key}`}>{label}</Link></Button>)}
      </div>
      <form className="mb-4 flex max-w-md gap-2">
        <input type="hidden" name="view" value={view} />
        <Input name="q" defaultValue={query} placeholder="제목과 메모 검색" aria-label="작업 검색" />
        <Button type="submit" variant="outline" aria-label="검색"><Search /></Button>
      </form>
      <Card>
        <CardContent className="px-5">
          {taskRows.length > 0 ? <TaskList tasks={taskRows} /> : <EmptyState icon={ListTodo} title="표시할 작업이 없습니다" description="오른쪽 아래 + 버튼으로 인박스에 먼저 추가하세요." />}
        </CardContent>
      </Card>
    </>
  );
}
