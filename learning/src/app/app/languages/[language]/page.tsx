import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LanguageNavigation } from "@learning/components/languages/language-navigation";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLanguageCourse } from "@learning/lib/languages/registry";
import { languagePhases } from "@learning/lib/languages/types";

type LanguagePageProps = { params: Promise<{ language: string }> };

export async function generateMetadata({ params }: LanguagePageProps): Promise<Metadata> {
  const course = getLanguageCourse((await params).language);
  return course ? { title: `${course.name} 24주 로드맵`, description: course.description } : {};
}

export default async function LanguagePage({ params }: LanguagePageProps) {
  await requireOwnerPage();
  const course = getLanguageCourse((await params).language);
  if (!course) notFound();

  return (
    <div className="space-y-8">
      <LanguageNavigation current={course.id} />
      <PageHeading eyebrow="Languages · 24주 로드맵" title={`${course.name}, 기초부터 자유로운 표현까지`} description={course.description} />
      <Card className="border-primary/20 bg-card/50"><CardContent className="space-y-3 p-5 text-sm leading-6 text-muted-foreground"><p><strong className="text-foreground">시작점 · </strong>{course.startingPoint}</p><p><strong className="text-foreground">목표 · </strong>{course.outcome}</p><p>하루 30–40분, 주 5일을 기준으로 합니다. 시간이 부족하면 한 주 분량을 2주로 늘리세요. 이전 주 결과물을 설명하기 어렵다면 그 주차부터 다시 연습합니다.</p><p>주차 완료 여부와 체크는 저장되지 않습니다. 각 주의 결과물을 개인 노트에 남기고 학습 시간·메모만 수업 아래에서 저장하세요.</p></CardContent></Card>

      <section aria-labelledby="language-grammar-path" className="rounded-xl border border-border bg-card/40 p-5">
        <h2 id="language-grammar-path" className="text-lg font-semibold">문법과 숙어를 네 가지 언어 능력으로 연결하기</h2>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">기초 문장의 형태에서 질문과 답변, 문장 연결과 긴 글, 맥락에 맞는 자유로운 표현으로 나아갑니다. 각 주차의 문법·언어 규칙을 읽고 형태를 확인한 뒤 내 문장으로 바꿔 씁니다. 이어 숙어·자주 쓰는 표현을 상황 속에서 익히고, 공식 자료를 듣고 소리 내어 말하며 읽기·쓰기·듣기·말하기를 함께 연습하세요.</p>
      </section>

      <div aria-label="주차별 학습" className="space-y-9">
        {languagePhases.map((phase, index) => (
          <section key={phase.id} aria-labelledby={`language-phase-${phase.id}`}>
            <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">단계 {index + 1}</Badge><h2 id={`language-phase-${phase.id}`} className="text-xl font-semibold">{phase.title}</h2></div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{phase.description}</p>
            <ol start={index * 6 + 1} className="mt-4 grid gap-3 lg:grid-cols-2">
              {course.weeks.filter((week) => week.phase === phase.id).map((week) => (
                <li key={week.week} className="min-w-0">
                  <Card className="h-full bg-card/50 transition-colors hover:border-primary/30">
                    <CardContent className="flex h-full min-w-0 flex-col items-start gap-3 p-5">
                      <Badge variant="outline">{week.week}주차</Badge>
                      <h3 className="text-lg font-medium">{week.title}</h3>
                      <p className="text-sm leading-6 text-muted-foreground">{week.goal}</p>
                      <div className="min-w-0 space-y-2 break-words text-sm leading-6 text-muted-foreground">
                        <p><strong className="font-medium text-foreground">문법·규칙: </strong>{week.concepts.map((concept) => concept.title).join(" · ")}</p>
                        <p><strong className="font-medium text-foreground">숙어·표현: </strong><span lang={course.lang}>{week.expressions.map((expression) => expression.phrase).join(" · ")}</span></p>
                      </div>
                      <Button asChild variant="outline" size="content" className="mt-auto"><Link href={`/learning/languages/${course.id}/${week.week}`} aria-label={`${week.week}주차 ${week.title} 학습하기`}>{week.week}주차 학습하기 <ArrowRight aria-hidden /></Link></Button>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <Button asChild variant="outline" size="content"><Link href="/learning#study-history">저장한 학습 기록 보기 <ArrowRight aria-hidden /></Link></Button>
    </div>
  );
}
