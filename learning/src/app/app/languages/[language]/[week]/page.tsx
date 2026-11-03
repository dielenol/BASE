import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StudySessionForm } from "@learning/components/forms/study-session-form";
import { LanguageNavigation } from "@learning/components/languages/language-navigation";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLearningCalendar } from "@learning/lib/db/history";
import { getLanguageCourse, getLanguageWeek } from "@learning/lib/languages/registry";
import { languagePhases } from "@learning/lib/languages/types";

type LanguageWeekPageProps = { params: Promise<{ language: string; week: string }> };

export async function generateMetadata({ params }: LanguageWeekPageProps): Promise<Metadata> {
  const { language, week: weekId } = await params;
  const course = getLanguageCourse(language);
  const week = course && getLanguageWeek(course, weekId);
  return course && week ? { title: `${course.name} ${week.week}주차 · ${week.title}`, description: week.goal } : {};
}

export default async function LanguageWeekPage({ params }: LanguageWeekPageProps) {
  const userId = await requireOwnerPage();
  const { language, week: weekId } = await params;
  const course = getLanguageCourse(language);
  if (!course) notFound();
  const week = getLanguageWeek(course, weekId);
  if (!week) notFound();
  const calendar = await getLearningCalendar(userId);
  const phase = languagePhases.find((entry) => entry.id === week.phase);
  const previous = getLanguageWeek(course, String(week.week - 1));
  const next = getLanguageWeek(course, String(week.week + 1));

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <LanguageNavigation current={course.id} />
      <article className="min-w-0 space-y-9">
        <header className="space-y-4 border-b border-border pb-7">
          <div className="flex flex-wrap gap-2"><Badge variant="secondary">{course.name} · {week.week}주차</Badge><Badge variant="outline">{phase?.title}</Badge><Badge variant="outline">하루 30–40분 · 5일</Badge></div>
          <PageHeading title={`${week.week}주차 · ${week.title}`} description={week.goal} />
        </header>

        <Card className="border-primary/20 bg-card/50"><CardHeader><CardTitle className="text-base">준비하고 시작하기</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-6 text-muted-foreground"><p>개인 노트나 문서, 소리 내어 읽을 수 있는 자리, 녹음할 휴대전화를 준비하세요. 노트 첫 줄에 {course.name} {week.week}주차와 오늘 날짜를 적습니다. 별도 유료 교재나 대화 상대는 필수가 아닙니다.</p><p>{week.week === 1 ? "처음 배우는 사람도 시작할 수 있습니다. 모르는 글자나 소리는 아래 개념·예문과 공식 자료를 번갈아 보며 확인하세요." : `앞선 주차에서 만든 문장 2개를 먼저 읽어 보세요. 기억이 흐리면 ${week.week - 1}주차의 예문과 결과물을 5분 복습한 뒤 돌아옵니다.`}</p><p>복습 5분 → 개념·예문 10분 → 오늘의 과제 10–15분 → 소리 내어 읽기·수정 5–10분으로 진행합니다. 들을 자료는 아래 공식 자료에서 짧은 부분을 골라 같은 구간을 반복하세요.</p></CardContent></Card>

        <section aria-labelledby="language-concepts">
          <h2 id="language-concepts" className="text-xl font-semibold">문법·언어 규칙</h2>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">각 규칙이 어떤 뜻을 만들고 어떤 형태로 쓰이는지 예문에서 찾아 표시하세요. 이번 주에 배운 범위 안에서 단어나 문장 형태를 하나 바꿔 내 예문을 씁니다. 긍정·부정·질문으로 바꾸기는 해당 형태를 배운 경우에만 연습하세요.</p>
          <div className="mt-4 grid gap-3">
            {week.concepts.map((concept) => <Card key={concept.title} className="bg-card/50"><CardHeader className="pb-2"><CardTitle className="text-base">{concept.title}</CardTitle></CardHeader><CardContent className="text-sm leading-7 text-muted-foreground">{concept.explanation}</CardContent></Card>)}
          </div>
        </section>

        <section aria-labelledby="language-examples">
          <h2 id="language-examples" className="text-xl font-semibold">예문을 읽고 말해 보기</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">뜻을 확인한 뒤 원문을 천천히 두 번 읽으세요. 원문을 가리고 한국어 뜻만 보고 말한 다음, 녹음을 듣고 예문과 다른 부분 하나를 고칩니다.</p>
          <ul className="mt-4 grid gap-3">
            {week.examples.map((example, index) => <li key={`${index}-${example.text}`} className="min-w-0 rounded-xl border border-border bg-card/50 p-5"><p lang={course.lang} className="whitespace-pre-wrap break-words text-lg leading-8">{example.text}</p>{example.reading ? <p className="mt-2 text-sm leading-6 text-muted-foreground">읽기 · <span lang={course.lang}>{example.reading}</span></p> : null}<p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{example.meaning}</p></li>)}
          </ul>
        </section>

        <section aria-labelledby="language-vocabulary">
          <h2 id="language-vocabulary" className="text-xl font-semibold">이번 주 어휘</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">단어만 외우기보다 예문 속에서 찾고, 내 상황에 맞춘 짧은 문장에 한 번씩 써 보세요.</p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {week.vocabulary.map((word) => <div key={word.term} className="min-w-0 rounded-xl border border-border p-4"><dt lang={course.lang} className="break-words text-base font-medium">{word.term}</dt>{word.reading ? <dd className="mt-1 text-xs leading-5 text-muted-foreground">읽기 · <span lang={course.lang}>{word.reading}</span></dd> : null}<dd className="mt-2 text-sm leading-6 text-muted-foreground">{word.meaning}</dd></div>)}
          </dl>
        </section>

        <section aria-labelledby="language-expressions">
          <h2 id="language-expressions" className="text-xl font-semibold">숙어·자주 쓰는 표현</h2>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">숙어는 여러 단어가 모여 하나의 뜻으로 쓰이는 표현입니다. 자주 쓰는 인사나 말의 묶음도 함께 익힙니다. 뜻과 쓰는 상황을 확인하고 예문을 읽은 뒤, 같은 상황의 내 문장이나 짧은 대화에 한 번 써 보세요.</p>
          <ul className="mt-4 grid gap-3">
            {week.expressions.map((expression) => (
              <li key={expression.phrase}>
                <Card className="min-w-0 bg-card/50">
                  <CardHeader className="pb-2">
                    <CardTitle lang={course.lang} className="break-words text-lg leading-7">{expression.phrase}</CardTitle>
                    {expression.reading ? <p className="text-sm leading-6 text-muted-foreground">읽기 · <span lang={course.lang}>{expression.reading}</span></p> : null}
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm leading-7">
                    <p><strong>뜻 · </strong>{expression.meaning}</p>
                    <p className="text-muted-foreground"><strong className="text-foreground">쓰는 상황 · </strong>{expression.usage}</p>
                    <div className="rounded-lg bg-muted/50 p-4">
                      <p lang={course.lang} className="whitespace-pre-wrap break-words text-base leading-8">{expression.example}</p>
                      {expression.exampleReading ? <p className="mt-2 text-sm leading-6 text-muted-foreground">읽기 · <span lang={course.lang}>{expression.exampleReading}</span></p> : null}
                      <p className="mt-2 text-muted-foreground">{expression.exampleMeaning}</p>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="language-days">
          <h2 id="language-days" className="text-xl font-semibold">5일 학습 순서</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">하루에 한 단계씩 진행하세요. 아래 결과물이 남았는지 확인하고 다음 날로 넘어갑니다. 읽기만 한 날은 직접 쓰거나 말하는 부분을 다음 시간에 이어 하세요.</p>
          <ol className="mt-4 grid gap-3">
            {week.days.map((day) => <li key={day.day}><Card className="bg-card/50"><CardHeader className="pb-2"><Badge variant="secondary" className="mb-2 w-fit">{day.day}일차</Badge><CardTitle className="text-base">{day.title}</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-7"><p className="text-muted-foreground">{day.task}</p><div className="rounded-lg bg-muted/50 p-3"><p className="font-medium">오늘 남길 결과물</p><p className="mt-1 text-muted-foreground">{day.output}</p></div></CardContent></Card></li>)}
          </ol>
        </section>

        <section aria-labelledby="language-assignment" className="space-y-4">
          <h2 id="language-assignment" className="text-xl font-semibold">이번 주 결과물</h2>
          <p className="text-sm leading-7 text-muted-foreground">{week.assignment.prompt}</p>
          <p className="text-sm leading-7 text-muted-foreground">빈 양식을 개인 노트에 옮겨 먼저 작성하세요. 완성 예시는 비교를 위한 참고입니다. 예시 속 이름·내용을 내 상황으로 바꾸고, 수정 전후 문장을 함께 남기세요.</p>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card className="min-w-0 bg-card/50"><CardHeader><CardTitle className="text-base">빈 작성 양식</CardTitle></CardHeader><CardContent><pre className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 font-sans text-sm leading-7">{week.assignment.template}</pre></CardContent></Card>
            <Card className="min-w-0 bg-card/50"><CardHeader><CardTitle className="text-base">완성 예시</CardTitle></CardHeader><CardContent><pre className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-4 font-sans text-sm leading-7" lang={course.lang}>{week.assignment.example}</pre></CardContent></Card>
          </div>
          <Card className="border-primary/20 bg-card/50"><CardHeader><CardTitle className="text-base">스스로 확인하기</CardTitle></CardHeader><CardContent className="space-y-4 text-sm leading-7"><p className="text-muted-foreground">각 기준 옆에 내 결과물에서 해당하는 문장을 표시하세요. 부족한 항목은 관련 개념·예문을 다시 보고 한 번 고칩니다. 이 점검은 숙련도 시험이나 저장되는 주차 완료 표시가 아닙니다.</p><ul className="list-disc space-y-2 pl-5">{week.assignment.checks.map((check) => <li key={check}>{check}</li>)}</ul></CardContent></Card>
          <Card className="bg-card/40"><CardHeader><CardTitle className="text-base">막히면 이렇게 다시 해요</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-7 text-muted-foreground"><p>{week.recovery}</p><p>다시 쓴 문장 한 개와 아직 어려운 점 한 개를 노트에 적으세요. 하루 분량을 나누어 반복해도 괜찮습니다.</p></CardContent></Card>
        </section>

        <section aria-labelledby="language-resources">
          <h2 id="language-resources" className="text-xl font-semibold">공식 자료로 듣고 확인하기</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">공식 사이트의 일부 설명은 한국어가 아닐 수 있습니다. 첫 학습은 이 페이지의 한국어 안내로 진행하고, 아래 범위에서 필요한 소리·예문만 찾아 확인하세요.</p>
          <ul className="mt-4 grid gap-3">
            {course.resources.map((resource) => <li key={resource.url}><Card className="min-w-0 bg-card/50"><CardContent className="space-y-3 p-5"><Button asChild variant="outline" size="content" className="max-w-full justify-start text-left"><a href={resource.url} target="_blank" rel="noreferrer">{resource.title}<ExternalLink className="shrink-0" aria-hidden /><span className="sr-only"> (새 탭)</span></a></Button><p className="text-sm leading-7 text-muted-foreground">{resource.guide}</p></CardContent></Card></li>)}
          </ul>
        </section>
      </article>

      <section aria-labelledby="language-study-record">
        <Card className="min-w-0 bg-card/60"><CardHeader><h2 id="language-study-record" className="text-xl font-semibold">학습 기록</h2><p className="text-sm leading-6 text-muted-foreground">실제로 공부한 시간과 메모를 저장합니다. 주차 완료 여부나 작성한 결과물은 자동 저장되지 않습니다. 결과물은 개인 노트에 보관하세요.</p></CardHeader><CardContent className="space-y-5"><StudySessionForm key={`${course.id}-${week.week}`} today={calendar.today} initialNote={`${course.name} ${week.week}주차 · ${week.title}`} /><Button asChild variant="outline" size="content"><Link href="/learning#study-history">저장한 학습 기록 보기 <ArrowRight aria-hidden /></Link></Button></CardContent></Card>
      </section>

      <nav aria-label="이전 및 다음 주차" className="grid gap-3 sm:grid-cols-2">
        {previous ? <Button asChild variant="outline" size="content" className="justify-start text-left"><Link href={`/learning/languages/${course.id}/${previous.week}`} aria-label={`이전 주차: ${previous.week}주차 ${previous.title}`}><ArrowLeft aria-hidden /><span>이전 · {previous.week}주차 {previous.title}</span></Link></Button> : null}
        {next ? <Button asChild variant="outline" size="content" className="justify-start text-left"><Link href={`/learning/languages/${course.id}/${next.week}`} aria-label={`다음 주차: ${next.week}주차 ${next.title}`}><span>다음 · {next.week}주차 {next.title}</span><ArrowRight aria-hidden /></Link></Button> : null}
        <Button asChild variant="ghost" size="content" className="sm:col-span-2"><Link href={`/learning/languages/${course.id}`}>{course.name} 전체 주차 보기</Link></Button>
      </nav>
    </div>
  );
}
