import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  ExternalLink,
  FlagTriangleRight,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";

import {
  CompetencyEvidencePanel,
  type CompetencyEvidenceHistoryItem,
} from "@learning/components/curricula/competency-evidence-panel";
import { ConditionalRequirementForm } from "@learning/components/curricula/conditional-requirement-form";
import { PrimaryCurriculumForm } from "@learning/components/curricula/primary-curriculum-form";
import { RoadmapStageLocation } from "@learning/components/curricula/roadmap-stage-location";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { careerUnits } from "@learning/lib/career/registry";
import { codingTestUnits } from "@learning/lib/coding-tests/registry";
import { getLessonById } from "@learning/lib/content/registry";
import type { CurriculumProgress } from "@learning/lib/curricula/progress";
import { roadmapStageHref } from "@learning/lib/curricula/navigation";
import { guidedActivityById } from "@learning/lib/curricula/registry";
import type {
  CompletionRule,
  CurriculumDefinition,
  LearningSourceRef,
  RequirementImportance,
} from "@learning/lib/curricula/schemas";
import { cn } from "@/lib/utils";

export type CurriculumEvidenceHistoryItem = CompetencyEvidenceHistoryItem & {
  competencyId: string;
};

const importanceLabels: Record<RequirementImportance, string> = {
  required: "필수",
  optional: "선택",
  conditional: "조건부 · 현재 분모 제외",
};

const depthLabels = {
  1: "D1 · 설명",
  2: "D2 · 구현",
  3: "D3 · 검증",
  4: "D4 · 설계·운영",
} as const;

type SourceView = {
  kindLabel: string;
  title: string;
  href: string;
  external?: boolean;
};

type CurriculumAction = NonNullable<CurriculumProgress["primaryNextAction"]>;

export function CurriculumRouteSummaryCard({
  curriculum,
  progress,
  isPrimary,
  isPreviewed,
}: {
  curriculum: CurriculumDefinition;
  progress: CurriculumProgress;
  isPrimary: boolean;
  isPreviewed: boolean;
}) {
  return (
    <Card
      role="article"
      aria-label={`${curriculum.title} 루트 요약`}
      className={cn("bg-card/55 shadow-none", isPreviewed && "ring-primary/45")}
    >
      <CardContent className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isPrimary ? "default" : "outline"}>
            {isPrimary ? "주력 루트" : "보조 루트"}
          </Badge>
          {isPreviewed ? <Badge variant="secondary">미리 보는 중</Badge> : null}
          <span className="ml-auto font-mono text-[10px] text-muted-foreground">
            v{curriculum.version}
          </span>
        </div>
        <Badge
          variant="secondary"
          className="max-w-full whitespace-normal text-left leading-4"
        >
          {curriculum.paceLabel}
        </Badge>
        <div>
          <h3 className="text-lg font-medium tracking-tight">
            {curriculum.title}
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {curriculum.summary}
          </p>
        </div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground">필수 증거 충족률</p>
            <p className="mt-1 text-xl font-medium">
              {progress.requiredEvidence.completed} /{" "}
              {progress.requiredEvidence.total}
            </p>
          </div>
          <p className="font-mono text-sm text-primary">
            {progress.requiredEvidence.percentage}%
          </p>
        </div>
        <Progress
          aria-label={`${curriculum.shortTitle} 필수 증거 충족률`}
          className="h-1.5"
          value={progress.requiredEvidence.percentage}
        />
        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <p>
            선택 {progress.optionalEvidence.completed}/
            {progress.optionalEvidence.total}
          </p>
          <p className="text-right">
            조건부 {progress.conditionalEvidence.completed}/
            {progress.conditionalEvidence.total}
          </p>
        </div>
        <RemainingTimeEstimate progress={progress} compact />
        <div className="rounded-lg border border-border/75 bg-background/45 p-3 text-xs leading-5">
          <span className="text-muted-foreground">다음 행동 · </span>
          <span className="font-medium">
            {progress.primaryNextAction?.title ??
              "필수 증거를 모두 충족했습니다."}
          </span>
        </div>
        <Button asChild variant={isPreviewed ? "secondary" : "outline"}>
          <Link
            href={`/learning/roadmap?route=${curriculum.id}`}
            aria-current={isPreviewed ? "page" : undefined}
          >
            {isPreviewed ? "지금 보는 루트" : "이 루트 미리 보기"}
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function CurriculumRouteView({
  curriculum,
  progress,
  primaryCurriculumId,
  evidenceHistory,
  selectedStageId,
}: {
  curriculum: CurriculumDefinition;
  progress: CurriculumProgress;
  primaryCurriculumId: string;
  evidenceHistory: readonly CurriculumEvidenceHistoryItem[];
  selectedStageId: string;
}) {
  const isPrimary = curriculum.id === primaryCurriculumId;

  return (
    <section aria-labelledby="previewed-curriculum" className="space-y-8">
      <RoadmapStageLocation
        selectedStageId={selectedStageId}
        stages={curriculum.stages.map((stage) => ({
          id: stage.id,
          requirementIds: stage.requirements.map((requirement) => requirement.id),
        }))}
      />
      <Card className="border-primary/20 bg-primary/6 shadow-none">
        <CardContent className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isPrimary ? "default" : "outline"}>
                  {isPrimary ? "현재 주력" : "미리 보기"}
                </Badge>
                <Badge
                  variant="secondary"
                  className="max-w-full whitespace-normal text-left leading-4"
                >
                  {curriculum.paceLabel}
                </Badge>
              </div>
              <h2
                id="previewed-curriculum"
                className="mt-4 text-2xl font-semibold tracking-tight"
              >
                {curriculum.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {curriculum.allocationHint}
              </p>
            </div>
            {isPrimary ? (
              <p className="rounded-lg border border-primary/25 bg-background/55 px-3 py-2 text-xs text-primary">
                대시보드 추천에 사용 중
              </p>
            ) : (
              <div className="max-w-sm space-y-2">
                <PrimaryCurriculumForm
                  curriculumId={curriculum.id}
                  label={curriculum.shortTitle}
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  미리 보기만으로는 주력 설정이 바뀌지 않습니다. 바꾸더라도 두
                  루트의 진도와 증거는 그대로 유지됩니다.
                </p>
              </div>
            )}
          </div>
          <RemainingTimeEstimate progress={progress} />
          <NextActionCallout
            action={progress.primaryNextAction}
            curriculum={curriculum}
          />
          <details className="rounded-lg border border-border/75 bg-background/45 px-4 py-3 text-xs">
            <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              커리큘럼 기준 변경 이력 · 현재 v{curriculum.version}
            </summary>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              {curriculum.changeLog.map((change) => (
                <li key={`${change.version}-${change.date}`}>
                  <span className="font-mono text-foreground">
                    v{change.version} · {change.date}
                  </span>{" "}
                  · {change.summary}
                </li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>

      <section aria-labelledby="curriculum-lanes">
        <div className="mb-4 flex items-center gap-3">
          <h3
            id="curriculum-lanes"
            className="font-mono text-xs uppercase tracking-[0.16em] text-primary"
          >
            병렬 학습 lane
          </h3>
          <div className="h-px flex-1 bg-border" />
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {curriculum.lanes.map((lane) => {
            const laneProgress = progress.lanes.find(
              (entry) => entry.lane.id === lane.id,
            );
            const completed = laneProgress?.requiredEvidence.completed ?? 0;
            const total = laneProgress?.requiredEvidence.total ?? 0;

            return (
              <Card key={lane.id} className="bg-card/45 shadow-none">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="font-medium">{lane.title}</h4>
                    <span className="font-mono text-[10px] text-primary">
                      {completed}/{total}
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {lane.summary}
                  </p>
                  <LaneActionState
                    laneProgress={laneProgress}
                    curriculumId={curriculum.id}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <div className="space-y-10">
        <p className="text-sm leading-6 text-muted-foreground">
          전체 단계의 목표와 진도를 확인하고, 살펴볼 단계의 상세 활동을 여세요.
        </p>
        {curriculum.stages.map((stage, stageIndex) => {
          const stageProgress = progress.stages.find(
            (entry) => entry.stage.id === stage.id,
          );
          const requirementProgress =
            stageProgress?.requirements ??
            progress.requirements.filter((entry) => entry.stageId === stage.id);
          const required = requirementProgress.filter(
            (entry) =>
              entry.requirement.importance === "required" ||
              (entry.requirement.importance === "conditional" && entry.active),
          );
          const completed = required.filter((entry) => entry.satisfied).length;
          const isSelected = stage.id === selectedStageId;

          return (
            <section key={stage.id} aria-labelledby={`stage-${stage.id}`}>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className="font-mono text-[10px] text-primary">
                    STAGE {String(stageIndex + 1).padStart(2, "0")}
                  </p>
                  <h3
                    id={`stage-${stage.id}`}
                    className="mt-2 scroll-mt-24 text-xl font-semibold tracking-tight"
                  >
                    {stage.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {stage.summary}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">필수 증거</p>
                  <p className="mt-1 font-mono text-sm text-primary">
                    {completed}/{required.length}
                  </p>
                </div>
              </div>

              <div className="mb-4 flex gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm leading-6">
                <FlagTriangleRight className="mt-1 size-4 shrink-0 text-primary" />
                <p>
                  <span className="font-medium text-foreground">
                    Stage gate ·
                  </span>{" "}
                  <span className="text-muted-foreground">{stage.gate}</span>
                </p>
              </div>

              <Button
                asChild
                variant={isSelected ? "secondary" : "outline"}
                className="mb-4 h-auto max-w-full whitespace-normal py-2 text-left"
              >
                <Link
                  href={roadmapStageHref(curriculum.id, stage.id)}
                  prefetch={false}
                  aria-label={`${stage.title} 상세 활동 보기`}
                  aria-current={isSelected ? "step" : undefined}
                >
                  {isSelected ? "현재 단계" : "이 단계 열기"} · 상세 활동{" "}
                  {requirementProgress.length}개
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>

              {isSelected ? (
                <div className="grid gap-4 xl:grid-cols-2" data-roadmap-stage={stage.id}>
                  {requirementProgress.map((entry) => (
                    <RequirementCard
                      key={entry.requirement.id}
                      curriculum={curriculum}
                      entry={entry}
                      isPrimaryNextAction={
                        progress.primaryNextAction?.requirementId ===
                        entry.requirement.id
                      }
                      evidenceHistory={evidenceHistory.filter(
                        (item) => item.competencyId === entry.competency.id,
                      )}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function RemainingTimeEstimate({
  progress,
  compact = false,
}: {
  progress: CurriculumProgress;
  compact?: boolean;
}) {
  const remainingMinutes = getRemainingRequiredMinutes(progress);

  return (
    <div
      className={cn(
        "rounded-lg border border-border/75 bg-background/45",
        compact ? "p-3" : "p-4 sm:flex sm:items-center sm:justify-between",
      )}
    >
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
        현재 미충족 필수 항목
        <span className="font-mono font-medium text-foreground">
          약 {formatEstimatedMinutes(remainingMinutes)}
        </span>
      </p>
      <p
        className={cn(
          "text-[11px] leading-5 text-muted-foreground",
          compact ? "mt-1" : "mt-1 sm:mt-0 sm:text-right",
        )}
      >
        예상 · 콘텐츠/활동 시간 합계, 지원 대기시간 제외
      </p>
    </div>
  );
}

function LaneActionState({
  laneProgress,
  curriculumId,
}: {
  laneProgress: CurriculumProgress["lanes"][number] | undefined;
  curriculumId: CurriculumDefinition["id"];
}) {
  if (!laneProgress) return null;

  const action = laneProgress.nextAction;

  if (laneProgress.isComplete) {
    return (
      <div className="space-y-3 border-t border-border/70 pt-3 text-xs leading-5">
        <p className="flex items-center gap-2 font-medium text-primary">
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
          필수 lane 완료
        </p>
        {action ? (
          <SourceActionLink
            source={resolveActionSource(action, curriculumId)}
            label="선택 행동 열기"
            ariaLabel={`${laneProgress.lane.title} lane 선택 행동 ${action.title} 열기`}
            className="w-full"
          />
        ) : null}
      </div>
    );
  }

  if (action) {
    return (
      <div className="space-y-3 border-t border-border/70 pt-3 text-xs leading-5">
        <p>
          <span className="text-muted-foreground">다음 · </span>
          <span className="font-medium">{action.title}</span>
        </p>
        <SourceActionLink
          source={resolveActionSource(action, curriculumId)}
          label="다음 행동 열기"
          ariaLabel={`${laneProgress.lane.title} lane 다음 행동 ${action.title} 열기`}
          className="w-full"
        />
      </div>
    );
  }

  return (
    <div
      role="status"
      className="space-y-1 border-t border-border/70 pt-3 text-xs leading-5 text-muted-foreground"
    >
      <p className="flex items-center gap-2 font-medium text-foreground">
        <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
        선수 항목 대기
      </p>
      <p>선수 증거를 충족하면 다음 행동 버튼을 사용할 수 있습니다.</p>
    </div>
  );
}

function RequirementCard({
  curriculum,
  entry,
  isPrimaryNextAction,
  evidenceHistory,
}: {
  curriculum: CurriculumDefinition;
  entry: CurriculumProgress["requirements"][number];
  isPrimaryNextAction: boolean;
  evidenceHistory: readonly CompetencyEvidenceHistoryItem[];
}) {
  const { requirement, competency } = entry;
  const lane = curriculum.lanes.find((item) => item.id === requirement.laneId);
  const sources = competency.sourceRefs.map((source) =>
    resolveSource(source, requirement.id),
  );
  const guidedSource = competency.sourceRefs.find(
    (source) => source.kind === "guided-activity",
  );
  const guidedActivity = guidedSource
    ? guidedActivityById.get(guidedSource.id)
    : undefined;
  const evidenceAllowed = allowsCompetencyEvidence(
    competency.defaultCompletionRule,
  );
  const isConditional = requirement.importance === "conditional";
  const isInactiveConditional = isConditional && !entry.active;
  const evidenceFormAllowed = evidenceAllowed && !isInactiveConditional;
  const expiredAttempts = entry.evidenceReview.expiredAttempts;
  const evidenceValidityDays = getEvidenceValidityDays(
    competency.defaultCompletionRule,
  );
  const status = getRequirementStatus(entry);
  const StatusIcon = isInactiveConditional
    ? Circle
    : entry.satisfied
      ? CheckCircle2
      : entry.needsEvidenceReview
        ? RotateCcw
        : entry.blockedByRequirementIds.length > 0
          ? LockKeyhole
          : Circle;

  return (
    <Card
      id={requirement.id}
      className={cn(
        "scroll-mt-24 bg-card/50 shadow-none",
        entry.satisfied && !isInactiveConditional && "ring-primary/25",
      )}
    >
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <StatusIcon
              className={cn("size-4", entry.satisfied && "text-primary")}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  requirement.importance === "required"
                    ? "default"
                    : requirement.importance === "optional"
                      ? "secondary"
                      : "outline"
                }
              >
                {isConditional
                  ? entry.active
                    ? "조건부 · 활성"
                    : importanceLabels.conditional
                  : importanceLabels[requirement.importance]}
              </Badge>
              <Badge variant="outline">
                {depthLabels[requirement.targetDepth]}
              </Badge>
              {lane ? <Badge variant="secondary">{lane.title}</Badge> : null}
              <Badge
                variant={entry.satisfied ? "default" : "outline"}
                className="ml-auto"
              >
                {status}
              </Badge>
            </div>
            <h4 className="mt-3 text-base font-medium tracking-tight">
              {competency.title}
            </h4>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {competency.observableOutcome}
            </p>
          </div>
        </div>

        <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
          <p className="flex items-center gap-2">
            <Clock3 className="size-3.5" /> 예상 {competency.estimatedMinutes}분
          </p>
          <p className="sm:text-right">
            완료 증거 ·{" "}
            {describeCompletionRule(
              competency.defaultCompletionRule,
              requirement.targetDepth,
            )}
          </p>
        </div>

        {isConditional ? (
          <ConditionalRequirementForm
            curriculumId={curriculum.id}
            requirementId={requirement.id}
            isActive={entry.active}
          />
        ) : null}

        {!isInactiveConditional && entry.blockedByRequirementIds.length > 0 ? (
          <p className="rounded-lg border border-border bg-muted/35 p-3 text-xs leading-5 text-muted-foreground">
            선수 항목 {entry.blockedByRequirementIds.length}개를 먼저 충족하면
            이 항목이 열립니다.
          </p>
        ) : null}

        {!isInactiveConditional &&
        (entry.needsEvidenceReview || expiredAttempts > 0) ? (
          <div
            role="status"
            className="rounded-lg border border-amber-500/25 bg-amber-500/6 p-3 text-xs leading-5 text-muted-foreground"
          >
            <p>
              저장된 증거는 유지되지만 현재 기준과 목표 깊이로 다시 확인해야
              필수 증거 충족률에 반영됩니다.
            </p>
            {expiredAttempts > 0 ? (
              <p className="mt-2 font-medium text-foreground">
                갱신 주기
                {evidenceValidityDays ? ` ${evidenceValidityDays}일` : ""}가
                지난 자기검증 증거 {expiredAttempts}건이 있습니다. 현재 행동을
                다시 수행해 새 증거를 저장하세요.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-2">
          <p className="text-xs font-medium">연결된 학습 자료</p>
          <div className="flex flex-wrap gap-2">
            {sources.map((source, index) => (
              <SourceActionLink
                key={`${source.title}-${index}`}
                source={source}
                label={`${source.kindLabel} · ${source.title}`}
                ariaLabel={`${source.kindLabel} ${source.title} 열기`}
              />
            ))}
          </div>
        </div>

        {guidedActivity ? (
          <div className="space-y-4 rounded-lg border border-border/75 bg-background/45 p-4">
            <div>
              <p className="text-xs font-medium">이번 활동에서 할 일</p>
              <Link
                href={`/learning/workshops/${guidedActivity.id}`}
                className="mt-2 inline-flex text-sm font-medium text-primary hover:underline"
              >
                개념·예시·단계별 실습 가이드 열기
              </Link>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {guidedActivity.action}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium">1차 자료와 읽기 기준</p>
              <ul className="mt-2 space-y-2">
                {guidedActivity.resources.map((resource) => (
                  <li key={resource.url} className="text-xs leading-5">
                    <a
                      href={resource.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      {resource.title} <ExternalLink className="size-3" />
                    </a>
                    <p className="text-muted-foreground">
                      {resource.readingGuide}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs leading-5">
              <span className="font-medium">제출할 증거 · </span>
              <span className="text-muted-foreground">
                {guidedActivity.evidencePrompt}
              </span>
            </p>
          </div>
        ) : null}

        {evidenceFormAllowed ? (
          <CompetencyEvidencePanel
            curriculumId={curriculum.id}
            competencyId={competency.id}
            criteriaVersion={competency.criteriaVersion}
            targetDepth={requirement.targetDepth}
            rubric={competency.observableOutcome}
            evidencePrompt={
              guidedActivity?.evidencePrompt ??
              "무엇을 수행했고 어떤 방법으로 결과를 검증했는지, 관찰한 결과와 남은 위험을 20자 이상 비식별 요약으로 남기세요."
            }
            history={evidenceHistory}
            defaultOpen={
              (isConditional && entry.active) ||
              (isPrimaryNextAction &&
                !entry.satisfied &&
                entry.action?.completionKind === "competency-evidence")
            }
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function NextActionCallout({
  action,
  curriculum,
}: {
  action: CurriculumProgress["primaryNextAction"];
  curriculum: CurriculumDefinition;
}) {
  if (!action) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-primary/25 bg-background/55 p-4 text-sm">
        <CheckCircle2 className="size-4 text-primary" />
        모든 필수 증거를 충족했습니다. 선택·조건부 항목이나 복습을 이어가세요.
      </div>
    );
  }

  const source = resolveActionSource(action, curriculum.id);
  const lane = curriculum.lanes.find((item) => item.id === action.laneId);

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-primary/25 bg-background/55 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-xs text-muted-foreground">
          이 루트의 다음 필수 행동 {lane ? `· ${lane.title}` : ""}
        </p>
        <p className="mt-1 font-medium">{action.title}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {depthLabels[action.targetDepth]} · 약 {action.estimatedMinutes}분
        </p>
      </div>
      <SourceActionLink
        source={source}
        label="다음 행동 열기"
        ariaLabel={`${action.title} 다음 행동 열기`}
        prominent
      />
    </div>
  );
}

function SourceActionLink({
  source,
  label,
  ariaLabel,
  prominent = false,
  className,
}: {
  source: SourceView;
  label: string;
  ariaLabel: string;
  prominent?: boolean;
  className?: string;
}) {
  const content = (
    <>
      {label}
      {source.external ? (
        <ExternalLink aria-hidden="true" />
      ) : (
        <ArrowRight aria-hidden="true" />
      )}
    </>
  );
  const accessibleLabel = source.external ? `${ariaLabel} (새 창)` : ariaLabel;

  return (
    <Button
      asChild
      size={prominent ? "default" : "sm"}
      variant={prominent ? "default" : "outline"}
      className={cn(
        "h-auto max-w-full whitespace-normal py-2 text-left",
        className,
      )}
    >
      {source.external ? (
        <a
          href={source.href}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={accessibleLabel}
        >
          {content}
        </a>
      ) : (
        <Link
          href={source.href}
          aria-label={accessibleLabel}
          prefetch={source.href.startsWith("/learning/roadmap") ? false : undefined}
        >
          {content}
        </Link>
      )}
    </Button>
  );
}

function resolveSource(
  source: LearningSourceRef,
  requirementId: string,
): SourceView {
  if (source.kind === "lesson") {
    const lesson = getLessonById(source.id);
    return {
      kindLabel: "레슨",
      title: lesson?.metadata.title ?? source.id,
      href: lesson ? `/learning/learn/${lesson.metadata.slug}` : `#${requirementId}`,
    };
  }

  if (source.kind === "coding-unit") {
    const unit = codingTestUnits.find((item) => item.metadata.id === source.id);
    return {
      kindLabel: "코딩 단원",
      title: unit?.metadata.title ?? source.id,
      href: unit
        ? `/learning/coding-tests/${unit.metadata.slug}`
        : `#${requirementId}`,
    };
  }

  if (source.kind === "career-unit") {
    const unit = careerUnits.find((item) => item.metadata.id === source.id);
    return {
      kindLabel: "이직 지식",
      title: unit?.metadata.title ?? source.id,
      href: unit ? `/learning/career/${unit.metadata.slug}` : `#${requirementId}`,
    };
  }

  const activity = guidedActivityById.get(source.id);
  return {
    kindLabel: "가이드 활동",
    title: activity?.title ?? source.id,
    href: activity ? `/learning/workshops/${activity.id}` : `#${requirementId}`,
  };
}

function resolveActionSource(
  action: CurriculumAction,
  curriculumId: CurriculumDefinition["id"],
): SourceView {
  const source = resolveSource(action.sourceRef, action.requirementId);

  return action.completionKind === "competency-evidence" || source.href.startsWith("#")
    ? {
        ...source,
        href: roadmapStageHref(curriculumId, action.stageId, action.requirementId),
        external: false,
      }
    : source;
}

function getRemainingRequiredMinutes(progress: CurriculumProgress): number {
  return progress.requirements.reduce((total, entry) => {
    const isActiveRequired =
      entry.requirement.importance === "required" ||
      (entry.requirement.importance === "conditional" && entry.active);

    return isActiveRequired && !entry.satisfied
      ? total + entry.competency.estimatedMinutes
      : total;
  }, 0);
}

function formatEstimatedMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours === 0) return `${remainingMinutes}분`;
  if (remainingMinutes === 0) return `${hours}시간`;
  return `${hours}시간 ${remainingMinutes}분`;
}

function allowsCompetencyEvidence(rule: CompletionRule): boolean {
  if (rule.kind === "competency-evidence") return true;
  if (rule.kind === "all-of" || rule.kind === "any-of") {
    return rule.rules.some(allowsCompetencyEvidence);
  }
  return false;
}

function describeCompletionRule(
  rule: CompletionRule,
  targetDepth: 1 | 2 | 3 | 4,
): string {
  if (rule.kind === "lesson-completed") {
    return rule.demonstratedDepth < targetDepth
      ? `레슨 완료는 D${rule.demonstratedDepth}까지 인정 · D${targetDepth} 목표에는 현재 자기검증 증거 필요`
      : `확인·과제 검증 뒤 레슨 완료 · D${rule.demonstratedDepth}까지 인정`;
  }
  if (rule.kind === "all-problems-solved") return "단원 문제 전체 해결";
  if (rule.kind === "career-stories") {
    return `경력 증거 카드 ${rule.minimumStories}개`;
  }
  if (rule.kind === "competency-evidence") {
    return `현재 기준 D${targetDepth} 자기검증 증거${rule.minimumAttempts ? ` · 독립 시도 ${rule.minimumAttempts}회` : ""}${rule.requireAssessmentPass ? " · 연습 기준 최소 1회 통과 (자기보고)" : ""}${rule.validForDays ? ` · ${rule.validForDays}일마다 갱신` : ""}`;
  }

  const separator = rule.kind === "all-of" ? " + " : " 또는 ";
  return rule.rules
    .map((item) => describeCompletionRule(item, targetDepth))
    .join(separator);
}

function getEvidenceValidityDays(rule: CompletionRule): number | undefined {
  if (rule.kind === "competency-evidence") return rule.validForDays;
  if (rule.kind === "all-of" || rule.kind === "any-of") {
    return rule.rules
      .map((candidate) => getEvidenceValidityDays(candidate))
      .find((days) => days !== undefined);
  }
  return undefined;
}

function getRequirementStatus(
  entry: CurriculumProgress["requirements"][number],
) {
  if (entry.requirement.importance === "conditional" && !entry.active) {
    return "조건부 비활성";
  }
  if (entry.satisfied) return "증거 충족";
  if (entry.needsEvidenceReview) return "기준 재검토";
  if (entry.blockedByRequirementIds.length > 0) return "선수 항목 대기";
  if (entry.actionable) return "진행 가능";
  return "진행 전";
}
