import {
  ArrowLeftRight,
  Info,
  Milestone,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { CareerPreparationPlan } from "@learning/components/career/career-preparation-plan";
import {
  CurriculumRouteSummaryCard,
  CurriculumRouteView,
  type CurriculumEvidenceHistoryItem,
} from "@learning/components/curricula/curriculum-route-view";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  getCodingTestUnitStatus,
  toCodingTestAttemptMap,
} from "@learning/lib/coding-tests/progress";
import {
  codingTestProblems,
  codingTestUnits,
} from "@learning/lib/coding-tests/registry";
import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import { selectRoadmapStage } from "@learning/lib/curricula/navigation";
import {
  calculateCurriculumProgress,
  createEvidenceSnapshot,
} from "@learning/lib/curricula/progress";
import {
  competencies,
  competencyById,
  curricula,
  getCurriculum,
} from "@learning/lib/curricula/registry";
import { masteryDepthSchema } from "@learning/lib/curricula/schemas";
import { getCareerStories } from "@learning/lib/db/career-queries";
import {
  getActiveCurriculumConditionRequirementIds,
  getCompetencyEvidenceRows,
} from "@learning/lib/db/curriculum-queries";
import {
  getLatestCodingTestAttempts,
  getProgressRows,
  getUserSettings,
} from "@learning/lib/db/queries";

type RoadmapSearchParams = {
  route?: string | string[];
  stage?: string | string[];
  error?: string | string[];
};

const completedAtFormatter = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

export const metadata = { title: "커리큘럼" };

export default async function RoadmapPage({
  searchParams,
}: {
  searchParams: Promise<RoadmapSearchParams>;
}) {
  const userId = await requireOwnerPage();
  const [
    query,
    user,
    lessonProgressRows,
    latestCodingAttempts,
    careerStories,
    evidenceRows,
    activeConditionalRequirementEntries,
  ] = await Promise.all([
    searchParams,
    getUserSettings(userId),
    getProgressRows(userId),
    getLatestCodingTestAttempts(
      userId,
      codingTestProblems.map((problem) => problem.id),
    ),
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
  ]);

  const primaryCurriculum = getCurriculum(user?.primaryCurriculumId);
  const requestedRoute = singleSearchParam(query.route);
  const hasRequestedRoute = query.route !== undefined;
  const previewedCurriculum = hasRequestedRoute
    ? getCurriculum(query.route)
    : primaryCurriculum;
  const invalidPreview =
    hasRequestedRoute &&
    (requestedRoute === undefined || previewedCurriculum.id !== requestedRoute);
  const invalidStoredPrimary = Boolean(
    user?.primaryCurriculumId &&
    primaryCurriculum.id !== user.primaryCurriculumId,
  );

  const codingAttemptMap = toCodingTestAttemptMap(latestCodingAttempts);
  const solvedCodingUnitIds = codingTestUnits.flatMap((unit) =>
    getCodingTestUnitStatus(
      unit.problems.map((problem) => problem.id),
      codingAttemptMap,
    ) === "completed"
      ? [unit.metadata.id]
      : [],
  );
  const snapshot = createEvidenceSnapshot({
    completedLessonIds: lessonProgressRows.flatMap((row) =>
      row.status === "completed" ? [row.lessonId] : [],
    ),
    solvedCodingUnitIds,
    careerStoryPromptIds: careerStories.map((story) => story.promptId),
    competencyEvidence: evidenceRows.map((row) => ({
      id: row.id,
      competencyId: row.competencyId,
      criteriaVersion: row.criteriaVersion,
      demonstratedDepth: masteryDepthSchema.parse(row.demonstratedDepth),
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
  const progressByCurriculumId = new Map(
    curricula.map((curriculum) => [
      curriculum.id,
      calculateCurriculumProgress(curriculum, competencyById, snapshot, {
        activatedConditionalRequirementIds:
          activeConditionIdsByCurriculumId.get(curriculum.id),
      }),
    ]),
  );
  const evidenceHistory: CurriculumEvidenceHistoryItem[] = evidenceRows.map(
    (row) => ({
      id: row.id,
      competencyId: row.competencyId,
      criteriaVersion: row.criteriaVersion,
      demonstratedDepth: row.demonstratedDepth,
      status: row.status,
      evidenceSummary: row.evidenceSummary,
      evidenceUrl: safeHttpUrl(row.evidenceUrl),
      assessment: row.assessment,
      completedAtLabel: completedAtFormatter.format(row.completedAt),
    }),
  );
  const previewedProgress = progressByCurriculumId.get(previewedCurriculum.id)!;
  const queryError = singleSearchParam(query.error);

  return (
    <div className="space-y-10">
      <PageHeading
        eyebrow="Shared evidence · two routes"
        title="하나의 학습 원장, 두 개의 커리큘럼"
        description="같은 lesson·코딩 풀이·경력 카드·역량 증거를 단기 이직과 장기 Fullstack + AX가 함께 사용합니다. 미리 보는 루트와 대시보드 추천에 쓰는 주력 루트는 명시적으로 구분됩니다."
        action={
          <Button asChild variant="outline">
            <Link href="/learning/settings">
              <Settings2 /> 주력 루트 설정
            </Link>
          </Button>
        }
      />

      {queryError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          {queryError}
        </p>
      ) : null}
      {invalidPreview || invalidStoredPrimary ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/6 p-4 text-sm leading-6 text-muted-foreground"
        >
          <TriangleAlert className="mt-1 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          {invalidPreview
            ? "요청한 커리큘럼을 찾지 못해 Frontend Career를 안전하게 표시했습니다."
            : "저장된 주력 커리큘럼 값이 유효하지 않아 Frontend Career를 안전하게 사용합니다."}
        </p>
      ) : null}

      <Card className="bg-card/45 shadow-none">
        <CardContent className="grid gap-4 p-5 text-sm leading-6 text-muted-foreground sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
          <p className="flex items-start gap-3">
            <ArrowLeftRight className="mt-1 size-4 shrink-0 text-primary" />
            주력 루트를 바꾸면 추천 순서만 달라집니다. 완료한 공통 학습과 저장한
            증거는 초기화되거나 복제되지 않습니다.
          </p>
          <p className="flex items-start gap-3">
            <Info className="mt-1 size-4 shrink-0 text-primary" />
            필수 증거 충족률은 항목 수 기준입니다. 짧은 점검과 긴 capstone의
            노력 차이는 예상 시간과 stage gate를 함께 보고 판단하세요.
          </p>
          <p className="flex items-start gap-3 sm:col-span-2 lg:col-span-1">
            <Milestone className="mt-1 size-4 shrink-0 text-primary" />
            <span>
              이 구조는{" "}
              <span className="font-medium text-foreground">
                v1 production checkpoint spine
              </span>
              입니다. 긴 주제 묶음의 전 영역 숙달을 뜻하지 않으며, guided
              checkpoint의 실행과 증거로 검증하고 세부 콘텐츠는 후속 확장합니다.
            </span>
          </p>
        </CardContent>
      </Card>

      <section aria-labelledby="curriculum-route-selector">
        <div className="mb-4 flex items-center gap-3">
          <h2
            id="curriculum-route-selector"
            className="font-mono text-xs uppercase tracking-[0.16em] text-primary"
          >
            route selector
          </h2>
          <div className="h-px flex-1 bg-border" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {curricula.map((curriculum) => (
            <CurriculumRouteSummaryCard
              key={curriculum.id}
              curriculum={curriculum}
              progress={progressByCurriculumId.get(curriculum.id)!}
              isPrimary={curriculum.id === primaryCurriculum.id}
              isPreviewed={curriculum.id === previewedCurriculum.id}
            />
          ))}
        </div>
      </section>

      {previewedCurriculum.id === "frontend-career" ? (
        <CareerPreparationPlan now={new Date()} />
      ) : null}

      <CurriculumRouteView
        curriculum={previewedCurriculum}
        progress={previewedProgress}
        primaryCurriculumId={primaryCurriculum.id}
        evidenceHistory={evidenceHistory}
        selectedStageId={
          selectRoadmapStage(previewedCurriculum, previewedProgress, query.stage).id
        }
      />

      <p className="text-center text-xs leading-5 text-muted-foreground">
        현재 카탈로그는 {competencies.length}개 공통 역량을 두 루트가
        공유합니다. source 열람만으로는 Career·가이드 활동이 완료되지 않으며,
        표시된 완료 규칙과 증거가 충족되어야 진도에 반영됩니다.
      </p>
    </div>
  );
}

function singleSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function safeHttpUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
