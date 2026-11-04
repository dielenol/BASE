import {
  ArrowRight,
  BookOpen,
  BookOpenText,
  BrainCircuit,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Code2,
  Flame,
  RefreshCw,
  Rocket,
  Target,
} from "lucide-react";
import Link from "next/link";

import { StudySessionForm } from "@learning/components/forms/study-session-form";
import { StudySessionHistory } from "@learning/components/learning/study-session-history";
import { PageHeading } from "@learning/components/shared/page-heading";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requireOwnerPageUser } from "@learning/lib/auth/owner";
import {
  codingTestProblems,
  codingTestStats,
  codingTestUnits,
  getCodingTestUnitById,
} from "@learning/lib/coding-tests/registry";
import {
  getNextCodingTestProblem,
  isCodingTestReviewDue,
  toCodingTestAttemptMap,
} from "@learning/lib/coding-tests/progress";
import { careerUnits } from "@learning/lib/career/registry";
import { glossaryEntries } from "@learning/lib/content/glossary";
import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import { roadmapStageHref } from "@learning/lib/curricula/navigation";
import {
  getCareerStories,
  getGlossaryReviewRows,
} from "@learning/lib/db/career-queries";
import {
  calculateCurriculumProgress,
  createEvidenceSnapshot,
  type CurriculumNextAction,
  type CurriculumProgress,
} from "@learning/lib/curricula/progress";
import {
  competencyById,
  curricula,
  getCurriculum,
} from "@learning/lib/curricula/registry";
import type { CurriculumDefinition } from "@learning/lib/curricula/schemas";
import {
  getActiveCurriculumConditionRequirementIds,
  getCompetencyEvidenceRows,
} from "@learning/lib/db/curriculum-queries";
import { summarizeGlossaryReviews } from "@learning/lib/glossary/review";
import { getLessonById } from "@learning/lib/content/registry";
import { getLearningCalendar, getStudySessionHistory } from "@learning/lib/db/history";
import { learningPageSchema } from "@learning/lib/domain/calendar";
import {
  getAiUsageToday,
  getDueReviewRows,
  getLatestDiagnostic,
  getLatestCodingTestAttempts,
  getLatestWeeklyReview,
  getProgressRows,
  getRecentAssignments,
  getWeeklyStudyMinutes,
} from "@learning/lib/db/queries";

export const metadata = { title: "오늘의 학습" };

const diagnosticAreaLabels: Record<string, string> = {
  web: "Web",
  javascript: "JavaScript",
  "typescript-react": "TS·React",
  backend: "Backend",
  database: "DB",
  ai: "AI",
};

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ sessionPage?: string }> }) {
  const user = await requireOwnerPageUser();
  const userId = user.id;
  const [calendar, query] = await Promise.all([getLearningCalendar(userId), searchParams]);
  const [
    progressRows,
    weeklyMinutes,
    recentAssignments,
    diagnostic,
    review,
    aiUsage,
    dueReviews,
    latestCodingTestAttempts,
    glossaryReviewRows,
    careerStories,
    competencyEvidenceRows,
    activeConditionalRequirementEntries,
    sessionHistory,
  ] = await Promise.all([
    getProgressRows(userId),
    getWeeklyStudyMinutes(userId, calendar.weekStart),
    getRecentAssignments(userId, 4),
    getLatestDiagnostic(userId),
    getLatestWeeklyReview(userId),
    getAiUsageToday(userId),
    getDueReviewRows(userId, 4),
    getLatestCodingTestAttempts(userId),
    getGlossaryReviewRows(userId),
    getCareerStories(userId),
    getCompetencyEvidenceRows(userId),
    Promise.all(
      curricula.map(
        async (curriculum) =>
          [
            curriculum.id,
            await getActiveCurriculumConditionRequirementIds(
              userId,
              curriculum.id,
            ),
          ] as const,
      ),
    ),
    getStudySessionHistory(userId, learningPageSchema.parse(query.sessionPage)),
  ]);
  const glossarySummary = summarizeGlossaryReviews(
    glossaryEntries.length,
    glossaryReviewRows,
  );

  const completed = new Set(
    progressRows
      .filter((row) => row.status === "completed")
      .map((row) => row.lessonId),
  );
  const weeklyGoal = user?.weeklyGoalMinutes ?? 900;
  const weeklyRate = Math.min(
    100,
    Math.round((weeklyMinutes / weeklyGoal) * 100),
  );
  const aiLimit = user?.dailyAiLimit ?? 20;
  const codingTestAttemptMap = toCodingTestAttemptMap(latestCodingTestAttempts);
  const solvedCodingTestCount = codingTestProblems.filter(
    (problem) => codingTestAttemptMap.get(problem.id)?.result === "solved",
  ).length;
  const dueCodingTestCount = codingTestProblems.filter((problem) =>
    isCodingTestReviewDue(codingTestAttemptMap.get(problem.id)),
  ).length;
  const nextCodingTestProblem = getNextCodingTestProblem(
    codingTestProblems,
    codingTestAttemptMap,
  )!;
  const solvedCodingUnitIds = codingTestUnits
    .filter((unit) =>
      unit.problems.every(
        (problem) => codingTestAttemptMap.get(problem.id)?.result === "solved",
      ),
    )
    .map((unit) => unit.metadata.id);
  const evidenceSnapshot = createEvidenceSnapshot({
    completedLessonIds: [...completed],
    solvedCodingUnitIds,
    careerStoryPromptIds: careerStories.map((story) => story.promptId),
    competencyEvidence: competencyEvidenceRows.map((row) => ({
      id: row.id,
      competencyId: row.competencyId,
      criteriaVersion: row.criteriaVersion,
      demonstratedDepth: row.demonstratedDepth as 1 | 2 | 3 | 4,
      status: row.status,
      completedAt: row.completedAt.toISOString(),
      assessment: row.assessment,
      contentFingerprint: createEvidenceFingerprint(
        row.evidenceSummary,
        row.evidenceUrl,
        row.assessment,
      ),
    })),
  });
  const activeConditionIdsByCurriculumId = new Map(
    activeConditionalRequirementEntries,
  );
  const primaryCurriculum = getCurriculum(user?.primaryCurriculumId);
  const secondaryCurriculum = curricula.find(
    (curriculum) => curriculum.id !== primaryCurriculum.id,
  )!;
  const primaryCurriculumProgress = calculateCurriculumProgress(
    primaryCurriculum,
    competencyById,
    evidenceSnapshot,
    {
      activatedConditionalRequirementIds: activeConditionIdsByCurriculumId.get(
        primaryCurriculum.id,
      ),
    },
  );
  const secondaryCurriculumProgress = calculateCurriculumProgress(
    secondaryCurriculum,
    competencyById,
    evidenceSnapshot,
    {
      activatedConditionalRequirementIds: activeConditionIdsByCurriculumId.get(
        secondaryCurriculum.id,
      ),
    },
  );
  const primaryAction = primaryCurriculumProgress.primaryNextAction;
  const primaryActionView = primaryAction
    ? resolveCurriculumAction(primaryAction, primaryCurriculum.id)
    : undefined;
  const secondaryAction = secondaryCurriculumProgress.primaryNextAction;
  const secondaryActionView = secondaryAction
    ? resolveCurriculumAction(secondaryAction, secondaryCurriculum.id)
    : undefined;

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="학습 현황"
        title={`${user?.displayName ?? "Developer"}님의 학습 현황`}
        description="현재 진도와 다음 학습 항목을 확인하고, 직접 설명하거나 테스트한 결과를 기록합니다."
        action={
          <Button asChild variant="outline">
            <Link href="/learning/roadmap">
              커리큘럼 <ArrowRight />
            </Link>
          </Button>
        }
      />

      {!user?.onboardingCompletedAt ? (
        <Card className="border-primary/25 bg-primary/8">
          <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex gap-4">
              <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                <Rocket />
              </div>
              <div>
                <h2 className="font-medium">Week 0 환경 준비부터 시작하세요</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  CLI·Git 충돌·로컬 DB·요구사항 분해를 재현한 뒤 학습 기록을
                  시작합니다.
                </p>
              </div>
            </div>
            <Button asChild>
              <Link href="/learning/start">
                준비 체크 <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!diagnostic ? (
        <Card className="border-primary/25 bg-primary/8">
          <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex gap-4">
              <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                <BrainCircuit />
              </div>
              <div>
                <h2 className="font-medium">
                  먼저 5분 진단으로 출발점을 찾으세요
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  12개 질문은 면제 시험이 아니라 현재 설명이 약한 영역을 찾는
                  출발점입니다.
                </p>
              </div>
            </div>
            <Button asChild>
              <Link href="/learning/diagnostic">
                진단 시작 <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {diagnostic ? (
        <Card className="bg-card/55 shadow-none">
          <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs text-muted-foreground">진단 권장 출발점</p>
              <p className="mt-1 font-medium">
                {primaryAction?.title ?? "주력 루트 필수 증거 충족"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                진단 점수는 공통 약점 신호입니다. 고정 Week로 이동하지 않고 주력
                루트의 열린 requirement 안에서 다음 행동을 고릅니다.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(diagnostic.scores).map(([area, score]) => (
                  <Badge key={area} variant="outline" className="text-[10px]">
                    {diagnosticAreaLabels[area] ?? area} {score}%
                  </Badge>
                ))}
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/learning/diagnostic">진단 다시 하기</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <section
        aria-label="이번 주 지표"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          icon={Clock3}
          label="이번 주 학습"
          value={`${weeklyMinutes}분`}
          detail={`${weeklyGoal}분 목표`}
          progress={weeklyRate}
        />
        <MetricCard
          icon={CheckCircle2}
          label={`${primaryCurriculum.shortTitle} 필수 증거`}
          value={`${primaryCurriculumProgress.requiredEvidence.completed} / ${primaryCurriculumProgress.requiredEvidence.total}`}
          detail={`${primaryCurriculumProgress.requiredEvidence.percentage}% 충족 · 항목 수 기준`}
          progress={primaryCurriculumProgress.requiredEvidence.percentage}
        />
        <MetricCard
          icon={Target}
          label="주력 루트"
          value={primaryCurriculum.shortTitle}
          detail={`v${primaryCurriculum.version} · ${primaryCurriculum.paceLabel}`}
        />
        <MetricCard
          icon={BrainCircuit}
          label="오늘 AI 사용"
          value={`${aiUsage} / ${aiLimit}`}
          detail="실제 Gateway 호출 예약"
          progress={
            aiLimit ? Math.min(100, Math.round((aiUsage / aiLimit) * 100)) : 100
          }
        />
      </section>

      <section
        aria-label="두 커리큘럼 진척"
        className="grid gap-4 lg:grid-cols-2"
      >
        <CurriculumPulse
          label="주력"
          curriculum={primaryCurriculum}
          progress={primaryCurriculumProgress}
          nextActionTitle={primaryAction?.title}
          nextActionHref={primaryActionView?.href}
        />
        <CurriculumPulse
          label="함께 누적"
          curriculum={secondaryCurriculum}
          progress={secondaryCurriculumProgress}
          nextActionTitle={secondaryAction?.title}
          nextActionHref={secondaryActionView?.href}
        />
      </section>

      {dueReviews.length ? (
        <Card className="border-primary/20 bg-card/65">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RefreshCw className="size-4 text-primary" /> 오늘의 회상 복습
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {dueReviews.map((row) => {
              const lesson = getLessonById(row.lessonId);
              return lesson ? (
                <Link
                  key={row.id}
                  href={`/learning/learn/${lesson.metadata.slug}#lesson-check-heading`}
                  className="flex items-center justify-between rounded-lg border border-border bg-background/55 p-4 text-sm hover:border-primary/30"
                >
                  <span>{lesson.metadata.title}</span>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </Link>
              ) : null;
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-primary/20 bg-card/65">
        <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex gap-4">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
              <BookOpenText />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">용어 회상</h2>
                {glossarySummary.dueCount > 0 ? (
                  <Badge variant="outline">
                    복습 {glossarySummary.dueCount}개
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                정의를 보기 전에 먼저 설명하기 · 시작한 용어{" "}
                {glossarySummary.startedCount} / {glossarySummary.totalTerms}
              </p>
            </div>
          </div>
          <Button asChild variant="outline">
            <Link href="/learning/glossary">
              {glossarySummary.dueCount > 0 ? "복습 시작" : "용어 열기"}{" "}
              <ArrowRight />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-card/65">
        <CardContent className="flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex gap-4">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
              <Code2 />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">코딩 테스트 동반 트랙</h2>
                {dueCodingTestCount > 0 ? (
                  <Badge variant="outline">복습 {dueCodingTestCount}개</Badge>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                다음 문제: {nextCodingTestProblem.title} · 해결{" "}
                {solvedCodingTestCount} / {codingTestStats.problems}
              </p>
            </div>
          </div>
          <Button asChild variant="outline">
            <Link
              href={`/learning/coding-tests/${nextCodingTestProblem.unitSlug}/${nextCodingTestProblem.slug}`}
            >
              {dueCodingTestCount > 0 ? "복습 시작" : "문제 풀기"}{" "}
              <ArrowRight />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <section className="grid gap-6 xl:grid-cols-[1.55fr_.8fr]">
        <Card className="overflow-hidden bg-card/65">
          <CardHeader className="border-b border-border/70">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-primary">
                  Recommended next
                </p>
                <CardTitle className="mt-2 text-xl">
                  {primaryAction?.title ??
                    "주력 루트의 필수 증거를 모두 충족했습니다"}
                </CardTitle>
              </div>
              {primaryAction ? (
                <Badge variant="secondary">
                  {primaryAction.estimatedMinutes}분 · D
                  {primaryAction.targetDepth}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <p className="text-sm leading-6 text-muted-foreground">
              {primaryAction
                ? competencyById.get(primaryAction.competencyId)
                    ?.observableOutcome
                : "선택·조건부 항목을 살펴보거나 다음 기준 변경 전까지 복습과 실제 적용을 이어가세요."}
            </p>
            {primaryAction ? (
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="flex gap-2 rounded-lg border border-border bg-background/55 p-3 text-sm">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{primaryActionView?.kindLabel}</span>
                </div>
                <div className="flex gap-2 rounded-lg border border-border bg-background/55 p-3 text-sm">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{primaryAction.laneId} lane의 첫 열린 필수 항목</span>
                </div>
              </div>
            ) : null}
            <Button asChild className="mt-7">
              <Link
                href={
                  primaryActionView?.href ??
                  `/learning/roadmap?route=${primaryCurriculum.id}`
                }
              >
                {primaryActionView?.buttonLabel ?? "커리큘럼 보기"}{" "}
                <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="bg-card/65">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="size-4 text-primary" /> 학습 시간 기록
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StudySessionForm today={calendar.today} />
          </CardContent>
        </Card>
      </section>

      <StudySessionHistory
        rows={sessionHistory.rows.map((session) => ({
          id: session.id,
          studiedOn: session.studiedOn,
          durationMinutes: session.durationMinutes,
          activityType: session.activityType,
          note: session.note,
          source: session.source,
          lessonId: session.lessonId,
          updatedAt: session.updatedAt.toISOString(),
        }))}
        page={sessionHistory.page}
        pageCount={sessionHistory.pageCount}
        total={sessionHistory.total}
        today={calendar.today}
      />

      <section className="grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <Card className="bg-card/65">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">최근 과제</CardTitle>
            <Button asChild size="sm" variant="ghost">
              <Link href="/learning/assignments">모두 보기</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentAssignments.length ? (
              <div className="divide-y divide-border">
                {recentAssignments.map((assignment) => {
                  const lesson = getLessonById(assignment.lessonId);
                  return (
                    <Link
                      key={assignment.id}
                      href={`/learning/assignments/${assignment.id}`}
                      className="flex items-center gap-3 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                        <BookOpen className="size-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {assignment.spec.title}
                        </p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {lesson?.metadata.title ?? assignment.lessonId}
                        </p>
                      </div>
                      <StatusBadge status={assignment.status} />
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                lesson에서 첫 과제를 시작하면 여기에 표시됩니다.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="bg-card/65">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheck2 className="size-4 text-primary" /> 주간 체크인
            </CardTitle>
          </CardHeader>
          <CardContent>
            {review ? (
              <>
                <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
                  {review.wins}
                </p>
                <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>에너지 {review.energyScore}/5</span>
                  <span>{review.weekStart}</span>
                </div>
              </>
            ) : (
              <p className="text-sm leading-6 text-muted-foreground">
                이번 주의 성과와 막힌 점을 짧게 정리하면 다음 모듈 선택이
                쉬워집니다.
              </p>
            )}
            <Button asChild className="mt-5 w-full" variant="outline">
              <Link href={review ? `/learning/review?week=${review.weekStart}` : "/learning/review"}>
                {review ? "회고 업데이트" : "첫 회고 작성"}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function resolveCurriculumAction(
  action: CurriculumNextAction,
  curriculumId: CurriculumDefinition["id"],
) {
  const roadmapHref = roadmapStageHref(
    curriculumId,
    action.stageId,
    action.requirementId,
  );

  if (action.sourceRef.kind === "lesson") {
    const lesson = getLessonById(action.sourceRef.id);

    return {
      href: lesson ? `/learning/learn/${lesson.metadata.slug}` : roadmapHref,
      kindLabel: "공통 lesson을 완료하거나 동등한 경력 증거를 남기세요.",
      buttonLabel: lesson ? "lesson 열기" : "커리큘럼 보기",
    };
  }

  if (action.sourceRef.kind === "coding-unit") {
    const unit = getCodingTestUnitById(action.sourceRef.id);

    return {
      href: unit ? `/learning/coding-tests/${unit.metadata.slug}` : roadmapHref,
      kindLabel: "이 단원의 문제를 모두 풀고 풀이 근거를 기록하세요.",
      buttonLabel: unit ? "코딩 테스트 열기" : "커리큘럼 보기",
    };
  }

  if (action.sourceRef.kind === "career-unit") {
    const unit = careerUnits.find(
      (candidate) => candidate.metadata.id === action.sourceRef.id,
    );

    return {
      href: unit ? `/learning/career/${unit.metadata.slug}` : roadmapHref,
      kindLabel: "실제 경력 자료를 비식별화해 이직 증거로 정리하세요.",
      buttonLabel: unit ? "이직 활동 열기" : "커리큘럼 보기",
    };
  }

  return {
    href: roadmapHref,
    kindLabel: "안내된 실습을 수행하고 체크 기준에 따라 증거를 남기세요.",
    buttonLabel: "증거 기록하기",
  };
}

function CurriculumPulse({
  label,
  curriculum,
  progress,
  nextActionTitle,
  nextActionHref,
}: {
  label: string;
  curriculum: CurriculumDefinition;
  progress: CurriculumProgress;
  nextActionTitle?: string;
  nextActionHref?: string;
}) {
  const evidence = progress.requiredEvidence;

  return (
    <Card className="bg-card/60 shadow-none">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Badge variant="outline">{label}</Badge>
            <h2 className="mt-3 font-medium">{curriculum.shortTitle}</h2>
          </div>
          <span className="font-mono text-sm text-primary">
            {evidence.completed}/{evidence.total}
          </span>
        </div>
        <Progress
          aria-label={`${curriculum.shortTitle} 필수 증거 충족률`}
          value={evidence.percentage}
          className="mt-4 h-1.5"
        />
        <p className="mt-2 text-xs text-muted-foreground">
          필수 증거 {evidence.percentage}% 충족 · 같은 기록을 두 루트가 함께
          사용합니다.
        </p>
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border/70 pt-4">
          <p className="line-clamp-2 text-sm">
            {nextActionTitle ?? "현재 필수 항목을 모두 충족했습니다."}
          </p>
          <Button asChild size="sm" variant="ghost">
            <Link
              href={nextActionHref ?? `/learning/roadmap?route=${curriculum.id}`}
            >
              보기 <ArrowRight />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  progress,
}: {
  icon: typeof Clock3;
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
