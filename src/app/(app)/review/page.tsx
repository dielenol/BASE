import { CalendarRange, Check, CircleDashed, Inbox, ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageUser } from "@/modules/auth/page";
import { listProjects, listTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "주간 리뷰" };

export default async function ReviewPage() {
  const user = await requirePageUser();
  const [inbox, waiting, upcoming, projectRows] = await Promise.all([
    listTasks(user.id, { view: "inbox", limit: 200 }),
    listTasks(user.id, { view: "waiting", limit: 200 }),
    listTasks(user.id, { view: "upcoming", limit: 200 }),
    listProjects(user.id),
  ]);
  const steps = [
    { icon: Inbox, title: "인박스 비우기", description: "모든 항목의 의미와 다음 행동을 결정합니다.", count: inbox.length, href: "/inbox" },
    { icon: ListChecks, title: "프로젝트 점검", description: "모든 활성 프로젝트에 다음 행동이 있는지 확인합니다.", count: projectRows.length, href: "/projects" },
    { icon: CircleDashed, title: "대기 작업 확인", description: "후속 연락이 필요한 항목과 기다리는 조건을 확인합니다.", count: waiting.length, href: "/tasks?view=waiting" },
    { icon: CalendarRange, title: "다음 주 훑기", description: "가족 일정과 마감을 보고 시간 블록을 현실적으로 배치합니다.", count: upcoming.length, href: "/calendar" },
  ];
  return (
    <>
      <PageHeader eyebrow="Weekly reset" title="주간 리뷰" description="머릿속과 시스템을 다시 맞추는 네 단계입니다. 위에서 아래 순서대로 한 번씩만 확인하세요." />
      <div className="grid gap-4 lg:grid-cols-2">
        {steps.map((step, index) => (
          <Card key={step.title}><CardHeader><div className="flex items-start gap-3"><div className="grid size-9 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><step.icon className="size-4" /></div><div className="flex-1"><div className="flex items-center gap-2"><Badge variant="outline">{index + 1}</Badge><CardTitle className="text-base">{step.title}</CardTitle></div><CardDescription className="mt-1.5">{step.description}</CardDescription></div></div></CardHeader><CardContent className="flex items-center justify-between"><span className="text-sm text-muted-foreground">확인할 항목 <b className="text-foreground">{step.count}개</b></span><Button asChild variant={step.count === 0 ? "secondary" : "default"}><Link href={step.href}>{step.count === 0 && <Check />}확인하기</Link></Button></CardContent></Card>
        ))}
      </div>
    </>
  );
}
