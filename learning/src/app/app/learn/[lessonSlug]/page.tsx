import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock3,
  Code2,
  ExternalLink,
  FlaskConical,
  LibraryBig,
  ListChecks,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AiAssignmentButton } from "@learning/components/ai/ai-assignment-button";
import { WorkshopLink } from "@learning/components/learning/workshop-link";
import { getInterviewQuestionsForLesson } from "@learning/lib/career/question-index";
import { LessonProgressForm } from "@learning/components/forms/lesson-progress-form";
import { LessonCheckForm } from "@learning/components/forms/lesson-check-form";
import {
  GlossaryLauncher,
  GlossaryProvider,
} from "@learning/components/learning/glossary-explorer";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { createTemplateAssignmentAction } from "@learning/lib/actions/learning";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getCodingTestUnitsForLesson } from "@learning/lib/coding-tests/registry";
import {
  getAdjacentLessons,
  getLessonBySlug,
  getModuleForLesson,
} from "@learning/lib/content/registry";
import {
  getLessonCheckQuestions,
  getPublicLessonCheckQuestions,
} from "@learning/lib/content/check-questions";
import {
  getLatestLessonCheckAttempt,
  getLessonProgress,
  hasPassedLessonCheck,
} from "@learning/lib/db/queries";

type LessonPageProps = { params: Promise<{ lessonSlug: string }> };

export async function generateMetadata({
  params,
}: LessonPageProps): Promise<Metadata> {
  const lesson = getLessonBySlug((await params).lessonSlug);
  return lesson
    ? { title: lesson.metadata.title, description: lesson.metadata.summary }
    : {};
}

export default async function LessonPage({ params }: LessonPageProps) {
  const userId = await requireOwnerPage();
  const { lessonSlug } = await params;
  const lesson = getLessonBySlug(lessonSlug);
  if (!lesson) notFound();

  const [progress, latestCheck, checkPassed] = await Promise.all([
    getLessonProgress(userId, lesson.metadata.id),
    getLatestLessonCheckAttempt(userId, lesson.metadata.id),
    hasPassedLessonCheck(userId, lesson.metadata.id),
  ]);
  const checkQuestions = getPublicLessonCheckQuestions(lesson.metadata.id)!;
  const recentMistakes = latestCheck
    ? (getLessonCheckQuestions(lesson.metadata.id) ?? [])
        .filter((item) => latestCheck.answers[item.id] !== item.correctOptionId)
        .map((item) => `확인 문제 오답: ${item.prompt}`)
        .join("\n")
    : "";
  const curriculumModule = getModuleForLesson(lesson.metadata);
  const adjacent = getAdjacentLessons(lesson.metadata.id);
  const relatedCodingTestUnits = getCodingTestUnitsForLesson(
    lesson.metadata.id,
  );
  const relatedInterviewQuestions = getInterviewQuestionsForLesson(
    lesson.metadata.id,
  );

  const pageContent = (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/learning/roadmap"
        className="mb-7 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> 커리큘럼
      </Link>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <article className="min-w-0">
          <header className="border-b border-border pb-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Week {curriculumModule?.week}</Badge>
              <Badge variant="outline">{lesson.metadata.track}</Badge>
              <StatusBadge status={progress?.status ?? "not_started"} />
            </div>
            <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
              {lesson.metadata.title}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">
              {lesson.metadata.summary}
            </p>
            <div className="mt-5 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Clock3 className="size-3.5" />{" "}
                {lesson.metadata.estimatedMinutes}분
              </span>
              <span className="flex items-center gap-1.5">
                <BookOpen className="size-3.5" /> 개념 · 따라 하기 · 진단 연습 ·
                독립 실습
              </span>
            </div>
            <GlossaryLauncher className="mt-5 xl:hidden" />
          </header>

          <section
            aria-labelledby="learning-outcomes"
            className="my-8 rounded-xl border border-primary/20 bg-primary/6 p-5"
          >
            <h2
              id="learning-outcomes"
              className="flex items-center gap-2 text-sm font-medium"
            >
              <ListChecks className="size-4 text-primary" /> 이 레슨을 마치면
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {lesson.metadata.outcomes.map((outcome) => (
                <li
                  key={outcome}
                  className="flex gap-2 text-sm text-muted-foreground"
                >
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />{" "}
                  {outcome}
                </li>
              ))}
            </ul>
          </section>

          <WorkshopLink
            id={lesson.metadata.module}
            title="이번 주 필수 과제 · 처음부터 따라 하기"
          />
          <div className="lesson-prose">
            <lesson.Content />
          </div>

          <section
            aria-labelledby="lesson-check-heading"
            className="mt-10 rounded-xl border border-primary/20 bg-card/60 p-5 sm:p-7"
          >
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
              Retrieval check
            </p>
            <h2 id="lesson-check-heading" className="mt-2 text-xl font-medium">
              읽지 않고 먼저 떠올려 보기
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              두 문항을 모두 맞혀야 레슨을 완료할 수 있습니다. 통과한 문항은 3일
              뒤 복습 큐에 다시 나타납니다.
            </p>
            <div className="mt-6">
              <LessonCheckForm
                lessonId={lesson.metadata.id}
                questions={checkQuestions}
                previousAttempt={
                  latestCheck
                    ? { score: latestCheck.score, passed: latestCheck.passed }
                    : undefined
                }
              />
            </div>
          </section>

          <Separator className="my-10" />
          <section aria-labelledby="official-resources">
            <h2 id="official-resources" className="text-lg font-medium">
              공식 자료로 더 확인하기
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {lesson.metadata.resources.map((resource) => (
                <a
                  key={resource.url}
                  href={resource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-border p-4 text-sm transition-colors hover:border-primary/25 hover:bg-card"
                >
                  {resource.title}
                  <ExternalLink className="size-4 text-muted-foreground" />
                </a>
              ))}
            </div>
          </section>

          <nav
            aria-label="공통 콘텐츠의 이전 및 다음 lesson"
            className="mt-12 grid gap-3 sm:grid-cols-2"
          >
            {adjacent.previous ? (
              <Button
                asChild
                variant="outline"
                className="h-auto justify-start p-4"
              >
                <Link href={`/learning/learn/${adjacent.previous.metadata.slug}`}>
                  <ArrowLeft />
                  <span className="text-left">
                    <span className="block text-[10px] text-muted-foreground">
                      공통 콘텐츠 이전
                    </span>
                    {adjacent.previous.metadata.title}
                  </span>
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {adjacent.next ? (
              <Button
                asChild
                variant="outline"
                className="h-auto justify-end p-4"
              >
                <Link href={`/learning/learn/${adjacent.next.metadata.slug}`}>
                  <span className="text-right">
                    <span className="block text-[10px] text-muted-foreground">
                      공통 콘텐츠 다음
                    </span>
                    {adjacent.next.metadata.title}
                  </span>
                  <ArrowRight />
                </Link>
              </Button>
            ) : null}
          </nav>
        </article>

        <aside className="space-y-4 xl:sticky xl:top-8 xl:self-start">
          <Card className="bg-card/65">
            <CardHeader>
              <CardTitle className="text-base">학습 상태</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonProgressForm
                lessonId={lesson.metadata.id}
                status={progress?.status ?? "not_started"}
                hasAssignment={Boolean(lesson.assignment)}
                checkPassed={checkPassed}
              />
            </CardContent>
          </Card>
          <Card className="border-primary/20 bg-primary/6 shadow-none">
            <CardContent className="p-4">
              <p className="text-xs leading-5 text-muted-foreground">
                아래 이전·다음은 공통 콘텐츠 순서입니다. 주력 루트의 다음 행동은
                대시보드가 lane과 공유 증거를 기준으로 계산합니다.
              </p>
              <Button asChild variant="outline" className="mt-3 w-full">
                <Link href="/learning">
                  주력 다음 행동 보기 <ArrowRight />
                </Link>
              </Button>
            </CardContent>
          </Card>
          <Card className="hidden border-primary/15 bg-card/65 xl:flex">
            <CardHeader>
              <div className="mb-2 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <LibraryBig className="size-4" />
              </div>
              <CardTitle className="text-base">개념 용어집</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs leading-5 text-muted-foreground">
                현재 레슨의 용어를 정의·관찰 지점·연결 개념과 함께 화면을
                벗어나지 않고 확인하세요.
              </p>
              <GlossaryLauncher />
            </CardContent>
          </Card>
          {lesson.assignment ? (
            <Card className="border-primary/20 bg-card/65">
              <CardHeader>
                <div className="mb-2 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <FlaskConical className="size-4" />
                </div>
                <CardTitle className="text-base">연결된 기본 과제</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <Clock3 className="size-3.5" aria-hidden /> 레슨 시간과 별도 ·
                  약 {lesson.assignment.estimatedMinutes}분
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  기본 과제로 핵심을 확인하거나 AI가 난이도를 조정한 변형 과제를
                  만드세요.
                </p>
                <form action={createTemplateAssignmentAction}>
                  <input
                    type="hidden"
                    name="templateId"
                    value={lesson.assignment.id}
                  />
                  <Button type="submit" className="w-full">
                    기본 과제 시작 <ArrowRight />
                  </Button>
                </form>
                <AiAssignmentButton
                  lessonSlug={lesson.metadata.slug}
                  initialRecentMistakes={recentMistakes}
                />
              </CardContent>
            </Card>
          ) : null}
          {relatedCodingTestUnits.length ? (
            <Card className="border-primary/20 bg-card/65">
              <CardHeader>
                <div className="mb-2 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Code2 className="size-4" />
                </div>
                <CardTitle className="text-base">연결된 코딩 테스트</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="mb-3 text-xs leading-5 text-muted-foreground">
                  이론을 자료구조·알고리즘 문제에 적용하고 복잡도와 테스트
                  증거를 남기세요.
                </p>
                {relatedCodingTestUnits.map((unit) => (
                  <Button
                    key={unit.metadata.id}
                    asChild
                    variant="outline"
                    className="h-auto w-full justify-between py-3 text-left"
                  >
                    <Link href={`/learning/coding-tests/${unit.metadata.slug}`}>
                      {unit.metadata.title} <ArrowRight />
                    </Link>
                  </Button>
                ))}
              </CardContent>
            </Card>
          ) : null}
          {relatedInterviewQuestions.length ? (
            <Card className="border-primary/20 bg-card/65">
              <CardHeader>
                <div className="mb-2 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Briefcase className="size-4" />
                </div>
                <CardTitle className="text-base">
                  면접에서 나오는 형태
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs leading-5 text-muted-foreground">
                  이 레슨의 개념을 아무것도 보지 않고 설명할 수 있는지 확인하는
                  질문 {relatedInterviewQuestions.length}개가 있습니다.
                </p>
                <ul className="space-y-2">
                  {relatedInterviewQuestions.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-lg border border-border p-3 text-xs leading-5"
                    >
                      {entry.question}
                    </li>
                  ))}
                </ul>
                <Button asChild variant="outline" className="w-full">
                  <Link href="/learning/career/question-index">
                    질문 색인 열기 <ArrowRight />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}
          <Card className="bg-card/40 shadow-none">
            <CardContent className="p-5 text-xs leading-5 text-muted-foreground">
              <p className="font-medium text-foreground">완료 원칙</p>
              <p className="mt-2">
                확인 문제를 통과해야 레슨을 완료할 수 있습니다.
                {lesson.assignment
                  ? " 연결된 기본 과제가 있는 레슨은 과제 증거를 제출하고 사람 검증까지 마쳐야 합니다."
                  : ""}
              </p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );

  return <GlossaryProvider>{pageContent}</GlossaryProvider>;
}
