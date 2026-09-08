import {
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Code2,
  RefreshCw,
  Route,
} from "lucide-react";
import Link from "next/link";

import { PageHeading } from "@learning/components/shared/page-heading";
import { WorkshopLink } from "@learning/components/learning/workshop-link";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  codingTestProblems,
  codingTestStats,
  codingTestUnits,
} from "@learning/lib/coding-tests/registry";
import {
  getCodingTestUnitStatus,
  getNextCodingTestProblem,
  isCodingTestReviewDue,
  toCodingTestAttemptMap,
} from "@learning/lib/coding-tests/progress";
import { getLatestCodingTestAttempts } from "@learning/lib/db/queries";

export const metadata = {
  title: "코딩 테스트",
  description: "개념과 문제 풀이 증거를 연결하는 코딩 테스트 학습 트랙",
};

const learningLoop = [
  {
    title: "개념 설명",
    description: "자료구조와 알고리즘의 선택 근거를 자신의 말로 설명합니다.",
  },
  {
    title: "전략 설계",
    description: "제약, 목표 복잡도, 불변식과 반례를 코드 전에 적습니다.",
  },
  {
    title: "독립 풀이",
    description: "로컬 IDE 또는 문제 플랫폼에서 구현하고 테스트합니다.",
  },
  {
    title: "증거와 복습",
    description: "복잡도·테스트·회고를 저장하고 3·7·14·30일 뒤 재풀이합니다.",
  },
] as const;

export default async function CodingTestsPage() {
  const userId = await requireOwnerPage();
  const latestAttempts = await getLatestCodingTestAttempts(userId);
  const attemptMap = toCodingTestAttemptMap(latestAttempts);
  const now = new Date();
  const solvedCount = codingTestProblems.filter(
    (problem) => attemptMap.get(problem.id)?.result === "solved",
  ).length;
  const dueCount = codingTestProblems.filter((problem) =>
    isCodingTestReviewDue(attemptMap.get(problem.id), now),
  ).length;
  const completionRate = Math.round(
    (solvedCount / codingTestStats.problems) * 100,
  );
  const nextProblem = getNextCodingTestProblem(
    codingTestProblems,
    attemptMap,
    now,
  )!;

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Algorithm companion track"
        title="개념을 풀이 증거로 바꾸는 코딩 테스트"
        description="두 커리큘럼이 공유하는 관련 lesson과 함께 진행합니다. 정답 개수보다 전략을 설명하고 경계값을 테스트한 기록을 남기는 것이 완료 기준입니다. Frontend Career에서는 core 학습·이직 실행과 병렬로 진행합니다."
        action={
          <Button asChild>
            <Link
              href={`/learning/coding-tests/${nextProblem.unitSlug}/${nextProblem.slug}`}
            >
              {dueCount > 0 ? "복습 문제 풀기" : "다음 문제 풀기"}{" "}
              <ArrowRight />
            </Link>
          </Button>
        }
      />

      <WorkshopLink
        id="coding-practice"
        title="풀이 폴더 만들기 · 20문제 실행과 테스트 방법"
      />

      <section
        aria-label="코딩 테스트 학습 현황"
        className="grid gap-4 sm:grid-cols-3"
      >
        <Metric
          icon={CheckCircle2}
          label="해결한 문제"
          value={`${solvedCount} / ${codingTestStats.problems}`}
          detail={`${completionRate}% 진행`}
          progress={completionRate}
        />
        <Metric
          icon={RefreshCw}
          label="오늘 복습"
          value={`${dueCount}개`}
          detail="복습 기한이 지난 최신 풀이"
        />
        <Metric
          icon={Clock3}
          label="예상 학습량"
          value={`${Math.round(codingTestStats.estimatedMinutes / 60)}시간`}
          detail={`${codingTestStats.units}개 개념 단원 · ${codingTestStats.problems}개 문제`}
        />
      </section>

      <Card className="border-primary/20 bg-card/65">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Route className="size-4 text-primary" /> 한 문제의 학습 루프
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {learningLoop.map((step, index) => (
            <div
              key={step.title}
              className="rounded-lg border border-border bg-background/55 p-4"
            >
              <span className="font-mono text-[10px] text-primary">
                STEP {index + 1}
              </span>
              <h2 className="mt-2 text-sm font-medium">{step.title}</h2>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {step.description}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <section aria-labelledby="coding-test-units">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
              Concepts + practice
            </p>
            <h2 id="coding-test-units" className="mt-2 text-2xl font-semibold">
              10개 개념 단원
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            단원마다 기본 1문제 + 응용 1문제
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {codingTestUnits.map((unit) => {
            const problemIds = unit.problems.map((problem) => problem.id);
            const status = getCodingTestUnitStatus(problemIds, attemptMap);
            const solvedInUnit = problemIds.filter(
              (problemId) => attemptMap.get(problemId)?.result === "solved",
            ).length;

            return (
              <Card key={unit.metadata.id} className="bg-card/60">
                <CardHeader className="border-b border-border/70">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">
                          Unit {unit.metadata.order}
                        </Badge>
                        <StatusBadge status={status} />
                      </div>
                      <CardTitle className="mt-3 text-lg">
                        {unit.metadata.title}
                      </CardTitle>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {solvedInUnit} / {unit.problems.length}
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {unit.metadata.summary}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {unit.metadata.recommendedWeeks.map((week) => (
                      <Badge key={week} variant="outline">
                        Week {week}
                      </Badge>
                    ))}
                    {unit.metadata.tags.slice(0, 2).map((tag) => (
                      <Badge key={tag} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-5 space-y-2">
                    {unit.problems.map((problem) => (
                      <div
                        key={problem.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/45 p-3"
                      >
                        <span className="min-w-0 truncate text-sm">
                          {problem.title}
                        </span>
                        <StatusBadge
                          status={
                            attemptMap.get(problem.id)?.result ?? "not_started"
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <Button asChild variant="outline" className="mt-5 w-full">
                    <Link href={`/learning/coding-tests/${unit.metadata.slug}`}>
                      개념과 문제 열기 <ArrowRight />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <Card className="bg-card/40 shadow-none">
        <CardContent className="flex gap-3 p-5 text-xs leading-5 text-muted-foreground">
          <BrainCircuit className="mt-0.5 size-4 shrink-0 text-primary" />
          <p>
            힌트는 개념 → 접근법 → 의사코드 순서로 직접 펼칩니다. 해결함은 정답
            제출만으로 선택하지 말고, 복잡도 설명과 정상·경계·반례 테스트를 남긴
            뒤 기록하세요.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  detail,
  progress,
}: {
  icon: typeof Code2;
  label: string;
  value: string;
  detail: string;
  progress?: number;
}) {
  return (
    <Card className="bg-card/60 shadow-none">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">{label}</p>
          <Icon className="size-4 text-primary" />
        </div>
        <p className="mt-4 text-2xl font-medium tracking-tight">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
        {typeof progress === "number" ? (
          <Progress
            aria-label={`${label} 진행률`}
            value={progress}
            className="mt-4 h-1"
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
