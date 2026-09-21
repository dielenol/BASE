import type { Metadata } from "next";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Code2,
  ExternalLink,
  FlaskConical,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CodingTestAttemptForm } from "@learning/components/forms/coding-test-attempt-form";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  getCodingTestProblem,
  getCodingTestUnitBySlug,
} from "@learning/lib/coding-tests/registry";
import { getCodingTestAttemptHistory } from "@learning/lib/db/queries";
import { getLearningCalendar } from "@learning/lib/db/history";

type CodingTestProblemPageProps = {
  params: Promise<{ unitSlug: string; problemSlug: string }>;
};

const difficultyLabels = {
  foundation: "기초",
  standard: "표준",
  stretch: "도전",
} as const;

const hintLabels = ["개념", "접근법", "의사코드"] as const;

export async function generateMetadata({
  params,
}: CodingTestProblemPageProps): Promise<Metadata> {
  const { unitSlug, problemSlug } = await params;
  const problem = getCodingTestProblem(unitSlug, problemSlug);
  return problem ? { title: problem.title, description: problem.summary } : {};
}

export default async function CodingTestProblemPage({
  params,
}: CodingTestProblemPageProps) {
  const userId = await requireOwnerPage();
  const { unitSlug, problemSlug } = await params;
  const unit = getCodingTestUnitBySlug(unitSlug);
  const problem = getCodingTestProblem(unitSlug, problemSlug);
  if (!unit || !problem) notFound();

  const [history, calendar] = await Promise.all([
    getCodingTestAttemptHistory(userId, problem.id, 5),
    getLearningCalendar(userId),
  ]);
  const latestAttempt = history[0];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <Link
        href={`/learning/coding-tests/${unit.metadata.slug}`}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {unit.metadata.title}
      </Link>

      <header className="flex flex-col justify-between gap-5 border-b border-border pb-8 sm:flex-row sm:items-start">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {difficultyLabels[problem.difficulty]}
            </Badge>
            <StatusBadge status={latestAttempt?.result ?? "not_started"} />
            <Badge variant="outline">Unit {unit.metadata.order}</Badge>
          </div>
          <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
            {problem.title}
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            {problem.summary}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          <Clock3 className="size-4" /> 약 {problem.estimatedMinutes}분
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card className="border-primary/20 bg-card/65">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Code2 className="size-4 text-primary" /> 문제
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-7 text-muted-foreground">
                {problem.prompt}
              </p>
              <div className="mt-5 overflow-x-auto rounded-lg border border-border bg-background/60 p-4 font-mono text-xs">
                {problem.functionSignature}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="bg-card/60">
              <CardHeader>
                <CardTitle className="text-base">제약 조건</CardTitle>
              </CardHeader>
              <CardContent>
                <CheckList items={problem.constraints} />
              </CardContent>
            </Card>
            <Card className="bg-card/60">
              <CardHeader>
                <CardTitle className="text-base">경계값</CardTitle>
              </CardHeader>
              <CardContent>
                <CheckList items={problem.edgeCases} />
              </CardContent>
            </Card>
          </div>

          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-base">입출력 예시</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {problem.examples.map((example, index) => (
                <div
                  key={`${example.input}-${index}`}
                  className="rounded-lg border border-border bg-background/50 p-4"
                >
                  <dl className="grid gap-3 text-xs sm:grid-cols-[5rem_1fr]">
                    <dt className="text-muted-foreground">입력</dt>
                    <dd className="overflow-x-auto font-mono">
                      {example.input}
                    </dd>
                    <dt className="text-muted-foreground">출력</dt>
                    <dd className="font-mono">{example.output}</dd>
                    <dt className="text-muted-foreground">설명</dt>
                    <dd className="leading-5 text-muted-foreground">
                      {example.explanation}
                    </dd>
                  </dl>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-base">완료 전 직접 확인</CardTitle>
            </CardHeader>
            <CardContent>
              <CheckList items={problem.acceptanceCriteria} emphasized />
            </CardContent>
          </Card>

          <section aria-labelledby="attempt-form-heading">
            <div className="mb-5">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
                Evidence
              </p>
              <h2
                id="attempt-form-heading"
                className="mt-2 text-2xl font-semibold"
              >
                풀이 증거 저장
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                정답 여부만 기록하지 않고 전략, 복잡도, 테스트와 회고를 함께
                남깁니다. 저장한 시간은 이번 주 실습 시간에도 반영됩니다.
              </p>
            </div>
            <Card className="bg-card/60">
              <CardContent className="p-5 sm:p-7">
                <CodingTestAttemptForm
                  problemId={problem.id}
                  idempotencyKey={crypto.randomUUID()}
                  previousAttempt={
                    latestAttempt
                      ? {
                          result: latestAttempt.result,
                          language: latestAttempt.language,
                          durationMinutes: latestAttempt.durationMinutes,
                          solutionUrl: latestAttempt.solutionUrl,
                          approach: latestAttempt.approach,
                          timeComplexity: latestAttempt.timeComplexity,
                          spaceComplexity: latestAttempt.spaceComplexity,
                          testEvidence: latestAttempt.testEvidence,
                          reflection: latestAttempt.reflection,
                        }
                      : undefined
                  }
                />
              </CardContent>
            </Card>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-8 xl:self-start">
          <Card className="border-primary/20 bg-card/65">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lightbulb className="size-4 text-primary" /> 단계별 힌트
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="mb-4 text-xs leading-5 text-muted-foreground">
                최소 15분 독립적으로 시도한 뒤 필요한 단계만 여세요.
              </p>
              {problem.hints.map((hint, index) => (
                <details
                  key={hint}
                  className="group rounded-lg border border-border bg-background/45 p-3"
                >
                  <summary className="cursor-pointer text-xs font-medium">
                    힌트 {index + 1} · {hintLabels[index]}
                  </summary>
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    {hint}
                  </p>
                </details>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-card/55">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <RefreshCw className="size-4 text-primary" /> 최근 풀이
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.length ? (
                <ol className="space-y-3">
                  {history.map((attempt) => (
                    <li
                      key={attempt.id}
                      className="rounded-lg border border-border bg-background/45 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status={attempt.result} />
                        <span className="text-[10px] text-muted-foreground">
                          {formatLearningDate(attempt.createdAt, calendar.timeZone)}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {attempt.durationMinutes}분 · {attempt.timeComplexity} /{" "}
                        {attempt.spaceComplexity}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        다음 복습 {formatLearningDate(attempt.reviewDueAt, calendar.timeZone)}
                      </p>
                      {attempt.solutionUrl ? (
                        <a
                          href={attempt.solutionUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          풀이 링크 <ExternalLink className="size-3" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs leading-5 text-muted-foreground">
                  첫 풀이 증거를 저장하면 복습 일정과 기록이 여기에 표시됩니다.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card/40 shadow-none">
            <CardContent className="flex gap-3 p-5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
              <p>
                이 앱은 코드를 실행하거나 자동 판정하지 않습니다. 로컬 테스트와
                문제 플랫폼 결과를 사람이 확인하고 증거로 남깁니다.
              </p>
            </CardContent>
          </Card>

          <Card className="bg-card/40 shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FlaskConical className="size-4 text-primary" /> 회고 질문
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-xs leading-5 text-muted-foreground">
                {problem.reflectionQuestions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function CheckList({
  items,
  emphasized = false,
}: {
  items: readonly string[];
  emphasized?: boolean;
}) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-sm leading-6">
          <CheckCircle2
            className={
              emphasized
                ? "mt-1 size-4 shrink-0 text-primary"
                : "mt-1 size-4 shrink-0 text-muted-foreground"
            }
          />
          <span className={emphasized ? undefined : "text-muted-foreground"}>
            {item}
          </span>
        </li>
      ))}
    </ul>
  );
}

function formatLearningDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone,
    month: "short",
    day: "numeric",
  }).format(date);
}
