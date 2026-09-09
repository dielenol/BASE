import { evaluateAssessment } from "./assessment";
import type {
  AtomicCompletionRule,
  CompetencyDefinition,
  CompletionRule,
  CurriculumDefinition,
  CurriculumLane,
  CurriculumRequirement,
  CurriculumStage,
  EvidenceSnapshot,
  LearningSourceRef,
  MasteryDepth,
} from "./schemas";

export type EvidenceCoverage = {
  completed: number;
  total: number;
  percentage: number;
};

export type EvidenceReviewState = {
  staleAttempts: number;
  submittedAttempts: number;
  insufficientDepthAttempts: number;
  expiredAttempts: number;
};

export type CurriculumNextAction = {
  requirementId: string;
  competencyId: string;
  stageId: string;
  laneId: string;
  title: string;
  importance: CurriculumRequirement["importance"];
  targetDepth: MasteryDepth;
  estimatedMinutes: number;
  sourceRef: LearningSourceRef;
  completionKind: AtomicCompletionRule["kind"];
};

export type CurriculumRequirementProgress = {
  requirement: CurriculumRequirement;
  competency: CompetencyDefinition;
  stageId: string;
  satisfied: boolean;
  actionable: boolean;
  active: boolean;
  blockedByRequirementIds: readonly string[];
  needsEvidenceReview: boolean;
  evidenceReview: EvidenceReviewState;
  action?: CurriculumNextAction;
};

export type CurriculumStageProgress = {
  stage: CurriculumStage;
  requirements: readonly CurriculumRequirementProgress[];
  requiredEvidence: EvidenceCoverage;
  optionalEvidence: EvidenceCoverage;
  conditionalEvidence: EvidenceCoverage;
  isComplete: boolean;
};

export type CurriculumLaneProgress = {
  lane: CurriculumLane;
  requirements: readonly CurriculumRequirementProgress[];
  requiredEvidence: EvidenceCoverage;
  optionalEvidence: EvidenceCoverage;
  conditionalEvidence: EvidenceCoverage;
  isComplete: boolean;
  nextAction?: CurriculumNextAction;
};

export type CurriculumProgress = {
  curriculumId: CurriculumDefinition["id"];
  curriculumVersion: number;
  requiredEvidence: EvidenceCoverage;
  optionalEvidence: EvidenceCoverage;
  conditionalEvidence: EvidenceCoverage & {
    activatedCompleted: number;
    activatedTotal: number;
  };
  requirements: readonly CurriculumRequirementProgress[];
  stages: readonly CurriculumStageProgress[];
  lanes: readonly CurriculumLaneProgress[];
  nextActions: readonly CurriculumNextAction[];
  primaryNextAction?: CurriculumNextAction;
};

type EvaluationContext = {
  completedLessonIds: ReadonlySet<string>;
  solvedCodingUnitIds: ReadonlySet<string>;
  careerStoryPromptIds: ReadonlySet<string>;
  evidenceByCompetencyId: ReadonlyMap<
    string,
    EvidenceSnapshot["competencyEvidence"]
  >;
  nowMs: number;
};

type RuleEvaluation = {
  satisfied: boolean;
  evidenceReview: EvidenceReviewState;
};

const EMPTY_REVIEW_STATE: EvidenceReviewState = {
  staleAttempts: 0,
  submittedAttempts: 0,
  insufficientDepthAttempts: 0,
  expiredAttempts: 0,
};

type EvaluationOptions = {
  now?: Date | string;
};

export function createEvidenceSnapshot(
  snapshot: Partial<EvidenceSnapshot> = {},
): EvidenceSnapshot {
  const seenEvidenceIds = new Set<string>();
  const competencyEvidence = (snapshot.competencyEvidence ?? []).filter(
    (attempt) => {
      if (!attempt.id) return true;
      if (seenEvidenceIds.has(attempt.id)) return false;
      seenEvidenceIds.add(attempt.id);
      return true;
    },
  );

  return {
    completedLessonIds: [...new Set(snapshot.completedLessonIds ?? [])],
    solvedCodingUnitIds: [...new Set(snapshot.solvedCodingUnitIds ?? [])],
    careerStoryPromptIds: [...new Set(snapshot.careerStoryPromptIds ?? [])],
    competencyEvidence,
    activatedConditionalRequirementIds: [
      ...new Set(snapshot.activatedConditionalRequirementIds ?? []),
    ],
  };
}

function resolveNowMs(now: Date | string | undefined) {
  const value = now === undefined ? Date.now() : new Date(now).getTime();
  if (!Number.isFinite(value)) {
    throw new Error("커리큘럼 evidence 판정 시각이 올바르지 않습니다.");
  }
  return value;
}

function toEvaluationContext(
  snapshot: EvidenceSnapshot,
  now?: Date | string,
): EvaluationContext {
  const evidenceByCompetencyId = new Map<
    string,
    EvidenceSnapshot["competencyEvidence"]
  >();

  for (const attempt of snapshot.competencyEvidence) {
    const existing = evidenceByCompetencyId.get(attempt.competencyId) ?? [];
    evidenceByCompetencyId.set(attempt.competencyId, [...existing, attempt]);
  }

  return {
    completedLessonIds: new Set(snapshot.completedLessonIds),
    solvedCodingUnitIds: new Set(snapshot.solvedCodingUnitIds),
    careerStoryPromptIds: new Set(snapshot.careerStoryPromptIds),
    evidenceByCompetencyId,
    nowMs: resolveNowMs(now),
  };
}

function isAttemptFresh(
  completedAt: string | undefined,
  validForDays: number | undefined,
  nowMs: number,
) {
  if (validForDays === undefined) return true;
  if (!completedAt) return false;

  const completedAtMs = new Date(completedAt).getTime();
  if (!Number.isFinite(completedAtMs) || completedAtMs > nowMs) return false;
  return completedAtMs >= nowMs - validForDays * 24 * 60 * 60 * 1_000;
}

function evaluateAtomicRule(
  rule: AtomicCompletionRule,
  competency: CompetencyDefinition,
  targetDepth: MasteryDepth,
  context: EvaluationContext,
): RuleEvaluation {
  if (rule.kind === "lesson-completed") {
    return {
      satisfied:
        rule.demonstratedDepth >= targetDepth &&
        context.completedLessonIds.has(rule.lessonId),
      evidenceReview: EMPTY_REVIEW_STATE,
    };
  }

  if (rule.kind === "all-problems-solved") {
    return {
      satisfied: context.solvedCodingUnitIds.has(rule.unitId),
      evidenceReview: EMPTY_REVIEW_STATE,
    };
  }

  if (rule.kind === "career-stories") {
    const completedStories = rule.promptIds.filter((promptId) =>
      context.careerStoryPromptIds.has(promptId),
    ).length;
    return {
      satisfied: completedStories >= rule.minimumStories,
      evidenceReview: EMPTY_REVIEW_STATE,
    };
  }

  const attempts = context.evidenceByCompetencyId.get(competency.id) ?? [];
  const currentCriteriaAttempts = attempts.filter(
    (attempt) => attempt.criteriaVersion === competency.criteriaVersion,
  );
  const acceptedAttempts = currentCriteriaAttempts.filter(
    (attempt) =>
      attempt.status === "self_verified" &&
      attempt.demonstratedDepth >= targetDepth &&
      isAttemptFresh(attempt.completedAt, rule.validForDays, context.nowMs),
  );
  // Retained legacy rows can share content. Count distinct eligible work while
  // preserving every historical row for review and individual deletion.
  const acceptedAttemptCount = new Set(
    acceptedAttempts.map(
      (attempt, index) => attempt.contentFingerprint ?? `attempt:${index}`,
    ),
  ).size;

  const assessmentResults = rule.requireAssessmentPass
    ? acceptedAttempts.map((attempt) => evaluateAssessment(competency.id, attempt.assessment)).filter((result) => result.recorded)
    : [];
  const assessmentAttemptCount = new Set(assessmentResults.map((result) => result.attemptKey)).size;
  const passedAssessment = assessmentResults.some((result) => result.passed);

  return {
    satisfied: rule.requireAssessmentPass
      ? assessmentAttemptCount >= (rule.minimumAttempts ?? 1) && passedAssessment
      : acceptedAttemptCount >= (rule.minimumAttempts ?? 1),
    evidenceReview: {
      staleAttempts: attempts.filter(
        (attempt) => attempt.criteriaVersion !== competency.criteriaVersion,
      ).length,
      submittedAttempts: currentCriteriaAttempts.filter(
        (attempt) => attempt.status === "submitted",
      ).length,
      insufficientDepthAttempts: currentCriteriaAttempts.filter(
        (attempt) =>
          attempt.status === "self_verified" &&
          attempt.demonstratedDepth < targetDepth,
      ).length,
      expiredAttempts: currentCriteriaAttempts.filter(
        (attempt) =>
          attempt.status === "self_verified" &&
          attempt.demonstratedDepth >= targetDepth &&
          !isAttemptFresh(
            attempt.completedAt,
            rule.validForDays,
            context.nowMs,
          ),
      ).length,
    },
  };
}

function mergeReviewStates(
  evaluations: readonly RuleEvaluation[],
): EvidenceReviewState {
  return evaluations.reduce<EvidenceReviewState>(
    (total, evaluation) => ({
      staleAttempts:
        total.staleAttempts + evaluation.evidenceReview.staleAttempts,
      submittedAttempts:
        total.submittedAttempts + evaluation.evidenceReview.submittedAttempts,
      insufficientDepthAttempts:
        total.insufficientDepthAttempts +
        evaluation.evidenceReview.insufficientDepthAttempts,
      expiredAttempts:
        total.expiredAttempts + evaluation.evidenceReview.expiredAttempts,
    }),
    { ...EMPTY_REVIEW_STATE },
  );
}

export function evaluateCompletionRule(
  rule: CompletionRule,
  competency: CompetencyDefinition,
  targetDepth: MasteryDepth,
  snapshot: EvidenceSnapshot,
  options: EvaluationOptions = {},
): RuleEvaluation {
  return evaluateRuleWithContext(
    rule,
    competency,
    targetDepth,
    toEvaluationContext(snapshot, options.now),
  );
}

function evaluateRuleWithContext(
  rule: CompletionRule,
  competency: CompetencyDefinition,
  targetDepth: MasteryDepth,
  context: EvaluationContext,
): RuleEvaluation {
  if (rule.kind !== "all-of" && rule.kind !== "any-of") {
    return evaluateAtomicRule(rule, competency, targetDepth, context);
  }

  const evaluations = rule.rules.map((candidate) =>
    evaluateAtomicRule(candidate, competency, targetDepth, context),
  );
  return {
    satisfied:
      rule.kind === "all-of"
        ? evaluations.every((evaluation) => evaluation.satisfied)
        : evaluations.some((evaluation) => evaluation.satisfied),
    evidenceReview: mergeReviewStates(evaluations),
  };
}

function matchingSource(
  competency: CompetencyDefinition,
  rule: AtomicCompletionRule,
): LearningSourceRef {
  const source =
    rule.kind === "lesson-completed"
      ? competency.sourceRefs.find(
          (candidate) =>
            candidate.kind === "lesson" && candidate.id === rule.lessonId,
        )
      : rule.kind === "all-problems-solved"
        ? competency.sourceRefs.find(
            (candidate) =>
              candidate.kind === "coding-unit" && candidate.id === rule.unitId,
          )
        : rule.kind === "career-stories"
          ? competency.sourceRefs.find(
              (candidate) =>
                candidate.kind === "career-unit" &&
                candidate.id === rule.unitId,
            )
          : competency.sourceRefs.find(
              (candidate) => candidate.kind === "guided-activity",
            );

  return source ?? competency.sourceRefs[0]!;
}

function nextAtomicRule(
  rule: CompletionRule,
  competency: CompetencyDefinition,
  targetDepth: MasteryDepth,
  context: EvaluationContext,
): AtomicCompletionRule {
  if (rule.kind !== "all-of" && rule.kind !== "any-of") {
    return rule;
  }

  const unsatisfiedRules = rule.rules.filter(
    (candidate) =>
      !evaluateAtomicRule(candidate, competency, targetDepth, context)
        .satisfied,
  );
  if (rule.kind === "any-of") {
    return (
      unsatisfiedRules.find(
        (candidate) =>
          candidate.kind !== "lesson-completed" ||
          candidate.demonstratedDepth >= targetDepth,
      ) ??
      unsatisfiedRules[0] ??
      rule.rules[0]!
    );
  }
  return unsatisfiedRules[0] ?? rule.rules[0]!;
}

function coverage(
  requirements: readonly CurriculumRequirementProgress[],
  include: (requirement: CurriculumRequirementProgress) => boolean,
): EvidenceCoverage {
  const included = requirements.filter(include);
  const completed = included.filter(
    (requirement) => requirement.satisfied,
  ).length;
  return {
    completed,
    total: included.length,
    percentage:
      included.length === 0
        ? 0
        : Math.round((completed / included.length) * 100),
  };
}

function firstNextAction(
  requirements: readonly CurriculumRequirementProgress[],
): CurriculumNextAction | undefined {
  const activeRequired = requirements.find(
    (progress) =>
      progress.active &&
      progress.requirement.importance !== "optional" &&
      !progress.satisfied,
  );
  if (activeRequired) {
    return activeRequired.actionable ? activeRequired.action : undefined;
  }

  const optional = requirements.find(
    (progress) =>
      progress.requirement.importance === "optional" && !progress.satisfied,
  );
  return optional?.actionable ? optional.action : undefined;
}

function toCompetencyMap(
  competencies:
    ReadonlyMap<string, CompetencyDefinition> | readonly CompetencyDefinition[],
): ReadonlyMap<string, CompetencyDefinition> {
  if (!Array.isArray(competencies)) {
    return competencies as ReadonlyMap<string, CompetencyDefinition>;
  }

  return new Map(competencies.map((competency) => [competency.id, competency]));
}

export function calculateCurriculumProgress(
  curriculum: CurriculumDefinition,
  competencies:
    ReadonlyMap<string, CompetencyDefinition> | readonly CompetencyDefinition[],
  rawSnapshot: EvidenceSnapshot,
  options: {
    activatedConditionalRequirementIds?: readonly string[];
    now?: Date | string;
  } = {},
): CurriculumProgress {
  const snapshot = createEvidenceSnapshot(rawSnapshot);
  const context = toEvaluationContext(snapshot, options.now);
  const competencyMap = toCompetencyMap(competencies);
  const activatedConditionalRequirementIds = new Set([
    ...snapshot.activatedConditionalRequirementIds,
    ...(options.activatedConditionalRequirementIds ?? []),
  ]);
  const satisfactionByRequirementId = new Map<string, boolean>();
  const requirementProgress: CurriculumRequirementProgress[] = [];

  for (const stage of curriculum.stages) {
    for (const requirement of stage.requirements) {
      const competency = competencyMap.get(requirement.competencyId);
      if (!competency) {
        throw new Error(
          `커리큘럼 progress 계산 중 competency를 찾을 수 없습니다: ${requirement.competencyId}`,
        );
      }

      const evaluation = evaluateRuleWithContext(
        competency.defaultCompletionRule,
        competency,
        requirement.targetDepth,
        context,
      );
      const blockedByRequirementIds =
        requirement.prerequisiteRequirementIds.filter(
          (id) => satisfactionByRequirementId.get(id) !== true,
        );
      const active =
        requirement.importance !== "conditional" ||
        activatedConditionalRequirementIds.has(requirement.id);
      const atomicRule = nextAtomicRule(
        competency.defaultCompletionRule,
        competency,
        requirement.targetDepth,
        context,
      );
      const actionable =
        active && !evaluation.satisfied && blockedByRequirementIds.length === 0;
      const progress: CurriculumRequirementProgress = {
        requirement,
        competency,
        stageId: stage.id,
        satisfied: evaluation.satisfied,
        actionable,
        active,
        blockedByRequirementIds,
        needsEvidenceReview:
          !evaluation.satisfied &&
          (evaluation.evidenceReview.staleAttempts > 0 ||
            evaluation.evidenceReview.submittedAttempts > 0 ||
            evaluation.evidenceReview.insufficientDepthAttempts > 0 ||
            evaluation.evidenceReview.expiredAttempts > 0),
        evidenceReview: evaluation.evidenceReview,
        action: actionable
          ? {
              requirementId: requirement.id,
              competencyId: competency.id,
              stageId: stage.id,
              laneId: requirement.laneId,
              title: competency.title,
              importance: requirement.importance,
              targetDepth: requirement.targetDepth,
              estimatedMinutes: competency.estimatedMinutes,
              sourceRef: matchingSource(competency, atomicRule),
              completionKind: atomicRule.kind,
            }
          : undefined,
      };

      requirementProgress.push(progress);
      satisfactionByRequirementId.set(requirement.id, evaluation.satisfied);
    }
  }

  const isRequiredForCoverage = (progress: CurriculumRequirementProgress) =>
    progress.requirement.importance === "required" ||
    (progress.requirement.importance === "conditional" && progress.active);
  const isOptional = (progress: CurriculumRequirementProgress) =>
    progress.requirement.importance === "optional";
  const isConditional = (progress: CurriculumRequirementProgress) =>
    progress.requirement.importance === "conditional";

  const stages = curriculum.stages.map((stage) => {
    const stageRequirements = requirementProgress.filter(
      (progress) => progress.stageId === stage.id,
    );
    const requiredEvidence = coverage(stageRequirements, isRequiredForCoverage);
    return {
      stage,
      requirements: stageRequirements,
      requiredEvidence,
      optionalEvidence: coverage(stageRequirements, isOptional),
      conditionalEvidence: coverage(stageRequirements, isConditional),
      isComplete:
        requiredEvidence.total === 0 ||
        requiredEvidence.completed === requiredEvidence.total,
    } satisfies CurriculumStageProgress;
  });

  const lanes = curriculum.lanes.map((lane) => {
    const laneRequirements = requirementProgress.filter(
      (progress) => progress.requirement.laneId === lane.id,
    );
    const requiredEvidence = coverage(laneRequirements, isRequiredForCoverage);
    return {
      lane,
      requirements: laneRequirements,
      requiredEvidence,
      optionalEvidence: coverage(laneRequirements, isOptional),
      conditionalEvidence: coverage(laneRequirements, isConditional),
      isComplete:
        requiredEvidence.total === 0 ||
        requiredEvidence.completed === requiredEvidence.total,
      nextAction: firstNextAction(laneRequirements),
    } satisfies CurriculumLaneProgress;
  });

  const nextActions = lanes.flatMap((lane) =>
    lane.nextAction ? [lane.nextAction] : [],
  );
  const conditionalEvidence = coverage(requirementProgress, isConditional);
  const activatedConditionalEvidence = coverage(
    requirementProgress,
    (progress) => isConditional(progress) && progress.active,
  );

  return {
    curriculumId: curriculum.id,
    curriculumVersion: curriculum.version,
    requiredEvidence: coverage(requirementProgress, isRequiredForCoverage),
    optionalEvidence: coverage(requirementProgress, isOptional),
    conditionalEvidence: {
      ...conditionalEvidence,
      activatedCompleted: activatedConditionalEvidence.completed,
      activatedTotal: activatedConditionalEvidence.total,
    },
    requirements: requirementProgress,
    stages,
    lanes,
    nextActions,
    primaryNextAction:
      nextActions.find((action) => action.importance !== "optional") ??
      nextActions[0],
  };
}

export function getNextCurriculumActions(
  progress: CurriculumProgress,
): readonly CurriculumNextAction[] {
  return progress.nextActions;
}
