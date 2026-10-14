import type { Metadata } from "next";
import Link from "next/link";
import { Target } from "lucide-react";
import { GoalEditor } from "@/components/goals/goal-editor";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requirePageUser } from "@/modules/auth/page";
import { listGoals } from "@/modules/goals/repository";
import { goalStatusLabels } from "@/modules/goals/types";
import { listAreas, listProjectOptions } from "@/modules/tasks/repository";
export const metadata: Metadata = { title: "목표" };
export default async function GoalsPage() {
  const user = await requirePageUser();
  const [goals, areas, projects] = await Promise.all([listGoals(user.id), listAreas(user.id), listProjectOptions(user.id)]);
  return <>
    <PageHeader eyebrow="지식과 성장" title="목표" description="여러 프로젝트와 습관을 한 방향으로 연결하고, 진행률을 직접 기록합니다." actions={<GoalEditor areas={areas} projects={projects} />} />
    {goals.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{goals.map((goal) => <Link key={goal.id} href={`/goals/${goal.id}`} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Card className="h-full transition hover:shadow-md" data-goal-id={goal.id}>
        <CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><CardTitle className="min-w-0 break-words text-base">{goal.title}</CardTitle><Badge variant="outline">{goalStatusLabels[goal.status]}</Badge></div></CardHeader>
        <CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{goal.areaName ?? "영역 없음"}{goal.dueOn ? ` · 목표일 ${goal.dueOn}` : ""}</p><div className="flex justify-between text-sm"><span>직접 기록한 진행률</span><strong>{goal.progressPercent}%</strong></div><Progress value={goal.progressPercent} aria-label={`${goal.title} 진행률`} /><p className="text-xs text-muted-foreground">연결 프로젝트 {goal.projects.length}개</p></CardContent>
      </Card>
    </Link>)}</div> : <EmptyState icon={Target} title="아직 목표가 없습니다" description="이루고 싶은 결과와 연결할 프로젝트를 정해 보세요." />}
  </>;
}
