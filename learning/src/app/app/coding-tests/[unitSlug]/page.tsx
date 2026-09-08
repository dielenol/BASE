import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FlaskConical,
  Link2,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  getAdjacentCodingTestUnits,
  getCodingTestUnitById,
  getCodingTestUnitBySlug,
} from "@learning/lib/coding-tests/registry";
import {
  getCodingTestUnitStatus,
  toCodingTestAttemptMap,
} from "@learning/lib/coding-tests/progress";
import { getLessonById } from "@learning/lib/content/registry";
import { getLatestCodingTestAttempts } from "@learning/lib/db/queries";

type CodingTestUnitPageProps = {
  params: Promise<{ unitSlug: string }>;
};

const difficultyLabels = {
  foundation: "기초",
  standard: "표준",
  stretch: "도전",
} as const;

export async function generateMetadata({
  params,
}: CodingTestUnitPageProps): Promise<Metadata> {
  const unit = getCodingTestUnitBySlug((await params).unitSlug);
  return unit
    ? { title: unit.metadata.title, description: unit.metadata.summary }
    : {};
}

export default async function CodingTestUnitPage({
  params,
}: CodingTestUnitPageProps) {
  const userId = await requireOwnerPage();
  const { unitSlug } = await params;
  const unit = getCodingTestUnitBySlug(unitSlug);
  if (!unit) notFound();

  const latestAttempts = await getLatestCodingTestAttempts(
    userId,
    unit.problems.map((problem) => problem.id),
  );
  const attemptMap = toCodingTestAttemptMap(latestAttempts);
  const status = getCodingTestUnitStatus(
    unit.problems.map((problem) => problem.id),
    attemptMap,
  );
  const adjacent = getAdjacentCodingTestUnits(unit.metadata.id);
  const prerequisiteUnits = unit.metadata.prerequisites.flatMap((id) => {
    const prerequisite = getCodingTestUnitById(id);
    return prerequisite ? [prerequisite] : [];
  });
  const relatedLessons = unit.metadata.relatedLessonIds.flatMap((id) => {
    const lesson = getLessonById(id);
    return lesson ? [lesson] : [];
  });

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-8">
      <Link
        href="/learning/coding-tests"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> 코딩 테스트
      </Link>

      <header className="border-b border-border pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Unit {unit.metadata.order}</Badge>
          <StatusBadge status={status} />
          {unit.metadata.recommendedWeeks.map((week) => (
            <Badge key={week} variant="outline">
              Week {week} 연계
            </Badge>
          ))}
        </div>
        <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
          {unit.metadata.title}
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">
          {unit.metadata.summary}
        </p>
        <div className="mt-5 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock3 className="size-3.5" /> 약 {unit.metadata.estimatedMinutes}
            분
          </span>
          <span className="flex items-center gap-1.5">
            <FlaskConical className="size-3.5" /> 개념 + 실습 2문제
          </span>
        </div>
      </header>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <section
            aria-labelledby="coding-test-outcomes"
            className="rounded-xl border border-primary/20 bg-primary/6 p-5"
          >
            <h2
              id="coding-test-outcomes"
              className="flex items-center gap-2 text-sm font-medium"
            >
              <CheckCircle2 className="size-4 text-primary" /> 이 단원을 마치면
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {unit.metadata.outcomes.map((outcome) => (
                <li
                  key={outcome}
                  className="flex gap-2 text-sm text-muted-foreground"
                >
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  {outcome}
                </li>
              ))}
            </ul>
          </section>

          <div className="lesson-prose">
            <unit.Content />
          </div>

          <section aria-labelledby="coding-test-problems" className="mt-10">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
              Deliberate practice
            </p>
            <h2
              id="coding-test-problems"
              className="mt-2 text-2xl font-semibold"
            >
              개념을 확인할 실습 문제
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {unit.problems.map((problem, index) => {
                const latestAttempt = attemptMap.get(problem.id);
                return (
                  <Card key={problem.id} className="bg-card/60">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-3">
                        <Badge variant="outline">
                          {index === 0 ? "기본" : "응용"} ·{" "}
                          {difficultyLabels[problem.difficulty]}
                        </Badge>
                        <StatusBadge
                          status={latestAttempt?.result ?? "not_started"}
                        />
                      </div>
                      <CardTitle className="mt-3 text-lg">
                        {problem.title}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {problem.summary}
                      </p>
                      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock3 className="size-3.5" /> 약{" "}
                        {problem.estimatedMinutes}분
                      </p>
                      <Button asChild className="mt-5 w-full">
                        <Link
                          href={`/learning/coding-tests/${unit.metadata.slug}/${problem.slug}`}
                        >
                          {latestAttempt ? "다시 풀기" : "문제 풀기"}{" "}
                          <ArrowRight />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>

          <nav
            aria-label="이전 및 다음 코딩 테스트 단원"
            className="mt-12 grid gap-3 sm:grid-cols-2"
          >
            {adjacent.previous ? (
              <Button
                asChild
                variant="outline"
                className="h-auto justify-start p-4"
              >
                <Link
                  href={`/learning/coding-tests/${adjacent.previous.metadata.slug}`}
                >
                  <ArrowLeft />
                  <span className="text-left">
                    <span className="block text-[10px] text-muted-foreground">
                      이전 단원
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
                <Link href={`/learning/coding-tests/${adjacent.next.metadata.slug}`}>
                  <span className="text-right">
                    <span className="block text-[10px] text-muted-foreground">
                      다음 단원
                    </span>
                    {adjacent.next.metadata.title}
                  </span>
                  <ArrowRight />
                </Link>
              </Button>
            ) : null}
          </nav>
        </div>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-8 xl:self-start">
          <Card className="bg-card/65">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="size-4 text-primary" /> 관련 lesson
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {relatedLessons.map((lesson) => (
                <Link
                  key={lesson.metadata.id}
                  href={`/learning/learn/${lesson.metadata.slug}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs hover:border-primary/30"
                >
                  <span>{lesson.metadata.title}</span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </CardContent>
          </Card>

          {prerequisiteUnits.length ? (
            <Card className="bg-card/55">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Link2 className="size-4 text-primary" /> 선수 단원
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {prerequisiteUnits.map((prerequisite) => (
                  <Link
                    key={prerequisite.metadata.id}
                    href={`/learning/coding-tests/${prerequisite.metadata.slug}`}
                    className="block rounded-lg border border-border p-3 text-xs hover:border-primary/30"
                  >
                    {prerequisite.metadata.title}
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card className="bg-card/45 shadow-none">
            <CardHeader>
              <CardTitle className="text-base">공식·대학 자료</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {unit.metadata.resources.map((resource) => (
                <a
                  key={resource.url}
                  href={resource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs hover:border-primary/30"
                >
                  <span>{resource.title}</span>
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                </a>
              ))}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
