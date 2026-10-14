import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { GoalEditor } from "@/components/goals/goal-editor";
import { DeleteGoal } from "@/components/goals/delete-goal";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PublicHttpError } from "@/lib/errors";
import { requirePageUser } from "@/modules/auth/page";
import { getGoal } from "@/modules/goals/repository";
import { goalStatusLabels } from "@/modules/goals/types";
import { listHabits } from "@/modules/habits/repository";
import { listAreas, listProjectOptions } from "@/modules/tasks/repository";
export const metadata: Metadata = { title: "목표 상세" };
export default async function GoalPage({ params }: { params: Promise<{ goalId: string }> }) {
  const { goalId } = await params;
  if (!z.uuid().safeParse(goalId).success) notFound();
  const user = await requirePageUser();
  const goal = await getGoal(user.id, goalId).catch((error: unknown) => { if (error instanceof PublicHttpError && error.status === 404) notFound(); throw error; });
  const [areas, projects, habits] = await Promise.all([listAreas(user.id), listProjectOptions(user.id), listHabits(user.id, user.timeZone)]);
  const linkedHabits = habits.filter((habit) => habit.goalId === goal.id);
  return <>
    <PageHeader eyebrow="지식과 성장" title={goal.title} description="완료 기준과 진행 상황, 연결된 프로젝트·습관을 확인하세요." actions={<><GoalEditor key={JSON.stringify(goal)} goal={goal} areas={areas} projects={projects} /><DeleteGoal goalId={goal.id} /></>} />
    <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>목표 진행</CardTitle></CardHeader><CardContent className="space-y-4"><div><h2 className="mb-2 text-sm font-medium">완료 기준</h2><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{goal.description || "목표 수정에서 완료 기준을 기록하세요."}</p></div><Badge variant="outline">{goalStatusLabels[goal.status]}</Badge><p className="text-sm">{goal.areaName ?? "영역 없음"}{goal.dueOn ? ` · 목표일 ${goal.dueOn}` : ""}</p><p className="text-3xl font-semibold">{goal.progressPercent}%</p><Progress value={goal.progressPercent} aria-label="목표 진행률" /><p className="text-xs text-muted-foreground">직접 입력한 진행률입니다. 작업 완료 수와 별도로 관리합니다.</p></CardContent></Card>
      <Card><CardHeader><CardTitle>연결 프로젝트</CardTitle></CardHeader><CardContent className="space-y-2">{goal.projects.length ? goal.projects.map((project) => <Button key={project.id} variant="outline" asChild className="mr-2 max-w-full"><Link href={`/projects/${project.id}`} className="truncate">{project.name}</Link></Button>) : <p className="text-sm text-muted-foreground">목표 수정에서 프로젝트를 연결할 수 있습니다.</p>}</CardContent></Card>
      <Card className="lg:col-span-2"><CardHeader><CardTitle>연결 습관</CardTitle></CardHeader><CardContent className="space-y-3">{linkedHabits.length ? linkedHabits.map((habit) => <div key={habit.id} className="flex flex-wrap justify-between gap-2 text-sm"><Link href="/habits" className="underline underline-offset-4">{habit.title}</Link><span>{habit.archived ? "보관" : `이번 주 ${habit.completedDates.length}일 / 목표 ${habit.targetDays}일`}</span></div>) : <p className="text-sm text-muted-foreground">습관 화면에서 이 목표를 선택해 연결하세요.</p>}<Button variant="outline" asChild><Link href="/habits">습관 관리</Link></Button></CardContent></Card>
    </div>
  </>;
}
