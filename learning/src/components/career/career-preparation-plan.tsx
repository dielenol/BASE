import { ArrowRight, CalendarDays, Clock3 } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  careerPlanPhases,
  careerWeeklySchedule,
  getCareerPlanPosition,
} from "@learning/lib/career/preparation-plan";

export function CareerPreparationPlan({ now }: { now: Date }) {
  const position = getCareerPlanPosition(now);

  return (
    <section id="career-preparation-plan" aria-labelledby="career-plan-title" className="min-w-0 space-y-5">
      <Card className="border-primary/25 bg-primary/5 shadow-none">
        <CardContent className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Clock3 aria-hidden="true" /> 하루 2시간 · 주 14시간
            </Badge>
            <Badge variant="outline">프론트엔드 경력직 기준</Badge>
          </div>
          <div>
            <h2 id="career-plan-title" className="text-xl font-semibold tracking-tight sm:text-2xl">2027년 8월 이직을 위한 학습 계획</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">2027년 5월까지 지원 준비 → 2027년 8월 첫 입사 목표 → 미달성 시 2028년 1~3월까지 보완·지원합니다. 총경력과 희망 회사의 요건은 첫 공고 분석에서 확인하세요.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["지원 준비", "2027년 5월", "봄부터 지원·면접 병행"],
              ["첫 입사 목표", "2027년 8월", "전형·협상·인수인계 여유 확보"],
              ["최종 목표 기간", "2028년 1~3월", "미달성 원인에 맞춰 재지원"],
            ].map(([label, date, detail]) => (
              <div key={label} className="rounded-lg border border-border bg-background/65 p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 font-semibold">{date}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
              </div>
            ))}
          </div>
          <p className="text-sm leading-6">
            <CalendarDays className="mr-2 inline size-4 text-primary" aria-hidden="true" />
            {position.phase ? `지금 계획할 구간: ${position.phase.period} · ${position.phase.title}` : position.status === "upcoming" ? "계획 시작: 2026년 9월 21일. 먼저 목표와 현재 실력을 확인하세요." : "계획 기간이 끝났습니다. 실제 이직 결과를 확인하고 다음 목표일을 다시 정하세요."}
          </p>
          <p className="text-xs leading-5 text-muted-foreground">달력 구간은 학습 완료 표시가 아닙니다. 채용 결과를 보장하지 않으며, 실제 수행한 결과와 피드백을 아래 역량 증거에 기록합니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="h-auto min-h-9 whitespace-normal text-left">
              <Link href="/learning/workshops/guided-activity-career-deadline-plan">
                첫 2시간 계획 세우기 <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-auto min-h-9 whitespace-normal text-left">
              <Link href="/learning/workshops/guided-activity-monthly-career-review">
                이번 달 준비 상태 점검
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="h-auto min-h-10 w-full justify-between whitespace-normal text-left">
            요일별 2시간 배분과 기간별 할 일 보기
            <ArrowRight className="shrink-0" aria-hidden="true" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-6 pt-5">
          <div>
            <h3 className="font-semibold">한 주 14시간 사용하기</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">FE·프로젝트 6시간, 코테 4시간, 실기·면접 2시간, 경력·회고 2시간입니다. 새 진도는 약 80% 안에서 정하고 남은 시간은 복습·실패 수정에 씁니다. 2027년 봄부터 프로젝트 시간 일부를 지원·면접으로 옮기세요.</p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {careerWeeklySchedule.map((day) => (
                <li key={day.day} className="min-w-0 rounded-xl border border-border bg-card p-4">
                  <p className="text-sm font-medium">{day.day}요일 · {day.title} <span className="text-muted-foreground">120분</span></p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{day.detail}</p>
                  <Button asChild variant="link" className="mt-2 h-auto whitespace-normal p-0 text-left">
                    <Link href={day.href}>
                      {day.title} 학습 열기 <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">일반 학습일: 복습 10분 → 핵심 작업 90분 → 설명·기록 20분. 수업의 ‘이 수업을 Life OS에 계획하기’에서 날짜·예상 시간을 넣고 캘린더에 배치하세요. 수업 외 활동은 할 일에서 직접 계획합니다.</p>
            <Button asChild variant="link" className="h-auto whitespace-normal px-0">
              <Link href="/learning/settings">학습 기록의 주간 목표 확인·조정</Link>
            </Button>
          </div>
          <div>
            <h3 className="font-semibold">목표일까지 준비할 결과</h3>
            <ol className="mt-4 grid gap-4 lg:grid-cols-2">
              {careerPlanPhases.map((phase) => (
                <li key={phase.id} className="min-w-0 rounded-xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-primary">{phase.period}</span>
                    {position.phase?.id === phase.id ? <Badge variant="secondary">현재 계획 구간</Badge> : null}
                  </div>
                  <h4 className="mt-2 font-medium">{phase.title}</h4>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{phase.focus}</p>
                  <p className="mt-3 text-sm leading-6"><span className="font-medium">남길 결과 · </span>{phase.evidence}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                    {phase.links.map((link) => (
                      <Button key={link.href} asChild variant="link" className="h-auto whitespace-normal p-0 text-left">
                        <Link href={link.href}>{link.title} <ArrowRight aria-hidden="true" /></Link>
                      </Button>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
