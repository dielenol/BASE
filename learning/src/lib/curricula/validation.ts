import {
  competencyDefinitionSchema,
  curriculumDefinitionSchema,
  guidedActivitySchema,
  type AtomicCompletionRule,
  type CompetencyDefinition,
  type CompletionRule,
  type CurriculumDefinition,
  type GuidedActivity,
  type LearningSourceRef,
} from "./schemas";

export type KnownCurriculumContentIds = {
  lessonIds: ReadonlySet<string>;
  assignmentLessonIds: ReadonlySet<string>;
  codingUnitIds: ReadonlySet<string>;
  careerUnitIds: ReadonlySet<string>;
  careerPromptIds: ReadonlySet<string>;
};

export type CurriculumCatalogInput = {
  competencies: readonly unknown[];
  guidedActivities: readonly unknown[];
  curricula: readonly unknown[];
};

export type ValidatedCurriculumCatalog = {
  competencies: readonly CompetencyDefinition[];
  guidedActivities: readonly GuidedActivity[];
  curricula: readonly CurriculumDefinition[];
};

function assertUnique(values: readonly string[], label: string) {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      throw new Error(`중복 ${label}: ${value}`);
    }
    seen.add(value);
  }
}

function sourceKey(source: LearningSourceRef) {
  return `${source.kind}:${source.id}`;
}

function atomicRules(rule: CompletionRule): readonly AtomicCompletionRule[] {
  return rule.kind === "all-of" || rule.kind === "any-of" ? rule.rules : [rule];
}

function hasEvidenceRule(rule: CompletionRule) {
  return atomicRules(rule).some(
    (candidate) => candidate.kind === "competency-evidence",
  );
}

function assertKnownSource(
  competency: CompetencyDefinition,
  source: LearningSourceRef,
  guidedActivityIds: ReadonlySet<string>,
  known: KnownCurriculumContentIds,
) {
  const knownIds =
    source.kind === "lesson"
      ? known.lessonIds
      : source.kind === "coding-unit"
        ? known.codingUnitIds
        : source.kind === "career-unit"
          ? known.careerUnitIds
          : guidedActivityIds;

  if (!knownIds.has(source.id)) {
    throw new Error(
      `${competency.id}가 존재하지 않는 ${source.kind} source를 참조합니다: ${source.id}`,
    );
  }
}

function assertCompletionRule(
  competency: CompetencyDefinition,
  known: KnownCurriculumContentIds,
) {
  const sources = new Set(competency.sourceRefs.map(sourceKey));

  for (const rule of atomicRules(competency.defaultCompletionRule)) {
    if (rule.kind === "lesson-completed") {
      if (!known.lessonIds.has(rule.lessonId)) {
        throw new Error(
          `${competency.id} completion rule의 lesson이 존재하지 않습니다: ${rule.lessonId}`,
        );
      }
      if (!sources.has(`lesson:${rule.lessonId}`)) {
        throw new Error(
          `${competency.id} completion rule의 lesson이 sourceRefs에 없습니다: ${rule.lessonId}`,
        );
      }
      const expectedDepth = known.assignmentLessonIds.has(rule.lessonId)
        ? 3
        : 2;
      if (rule.demonstratedDepth !== expectedDepth) {
        throw new Error(
          `${competency.id} lesson-completed 깊이는 assignment 유무에 따라 D${expectedDepth}여야 합니다: ${rule.lessonId}`,
        );
      }
    }

    if (rule.kind === "all-problems-solved") {
      if (!known.codingUnitIds.has(rule.unitId)) {
        throw new Error(
          `${competency.id} completion rule의 coding unit이 존재하지 않습니다: ${rule.unitId}`,
        );
      }
      if (!sources.has(`coding-unit:${rule.unitId}`)) {
        throw new Error(
          `${competency.id} completion rule의 coding unit이 sourceRefs에 없습니다: ${rule.unitId}`,
        );
      }
    }

    if (rule.kind === "career-stories") {
      if (!known.careerUnitIds.has(rule.unitId)) {
        throw new Error(
          `${competency.id} completion rule의 career unit이 존재하지 않습니다: ${rule.unitId}`,
        );
      }
      if (!sources.has(`career-unit:${rule.unitId}`)) {
        throw new Error(
          `${competency.id} completion rule의 career unit이 sourceRefs에 없습니다: ${rule.unitId}`,
        );
      }
      if (rule.minimumStories > rule.promptIds.length) {
        throw new Error(
          `${competency.id} career-stories minimumStories가 prompt 수보다 큽니다.`,
        );
      }
      assertUnique(rule.promptIds, `${competency.id} career prompt id`);
      for (const promptId of rule.promptIds) {
        if (!known.careerPromptIds.has(promptId)) {
          throw new Error(
            `${competency.id} completion rule의 career prompt가 존재하지 않습니다: ${promptId}`,
          );
        }
      }
    }
  }
}

function assertAllKnownSourcesAreUsed(
  competencies: readonly CompetencyDefinition[],
  known: KnownCurriculumContentIds,
) {
  const referenced = new Set(
    competencies.flatMap((competency) => competency.sourceRefs.map(sourceKey)),
  );
  const groups: readonly [string, ReadonlySet<string>, string][] = [
    ["lesson", known.lessonIds, "lesson"],
    ["coding-unit", known.codingUnitIds, "coding unit"],
    ["career-unit", known.careerUnitIds, "career unit"],
  ];

  for (const [kind, ids, label] of groups) {
    for (const id of ids) {
      if (!referenced.has(`${kind}:${id}`)) {
        throw new Error(
          `커리큘럼 competency가 ${label}을 사용하지 않습니다: ${id}`,
        );
      }
    }
  }
}

export function validateCurriculumCatalog(
  input: CurriculumCatalogInput,
  known: KnownCurriculumContentIds,
  options: { requireAllKnownSources?: boolean } = {},
): ValidatedCurriculumCatalog {
  const guidedActivities = input.guidedActivities.map((activity) =>
    guidedActivitySchema.parse(activity),
  );
  const competencies = input.competencies.map((competency) =>
    competencyDefinitionSchema.parse(competency),
  );
  const curricula = input.curricula.map((curriculum) =>
    curriculumDefinitionSchema.parse(curriculum),
  );

  assertUnique(
    guidedActivities.map((activity) => activity.id),
    "guided activity id",
  );
  assertUnique(
    competencies.map((competency) => competency.id),
    "competency id",
  );
  assertUnique(
    curricula.map((curriculum) => curriculum.id),
    "curriculum id",
  );

  const guidedActivityIds = new Set(
    guidedActivities.map((activity) => activity.id),
  );
  const competencyIds = new Set(
    competencies.map((competency) => competency.id),
  );

  for (const assignmentLessonId of known.assignmentLessonIds) {
    if (!known.lessonIds.has(assignmentLessonId)) {
      throw new Error(
        `assignment lesson이 알려진 lesson 목록에 없습니다: ${assignmentLessonId}`,
      );
    }
  }

  for (const competency of competencies) {
    assertUnique(
      competency.sourceRefs.map(sourceKey),
      `${competency.id} source`,
    );
    for (const source of competency.sourceRefs) {
      assertKnownSource(competency, source, guidedActivityIds, known);
    }
    assertCompletionRule(competency, known);

    if (
      competency.sourceRefs.some(
        (source) => source.kind === "guided-activity",
      ) &&
      !hasEvidenceRule(competency.defaultCompletionRule)
    ) {
      throw new Error(
        `${competency.id} guided activity는 competency-evidence 완료 규칙이 필요합니다.`,
      );
    }
  }

  const referencedGuidedActivityIds = new Set(
    competencies.flatMap((competency) =>
      competency.sourceRefs
        .filter((source) => source.kind === "guided-activity")
        .map((source) => source.id),
    ),
  );
  for (const activity of guidedActivities) {
    if (!referencedGuidedActivityIds.has(activity.id)) {
      throw new Error(
        `guided activity가 competency source로 연결되지 않았습니다: ${activity.id}`,
      );
    }
  }

  const allRequirementCompetencyIds = new Set<string>();
  for (const curriculum of curricula) {
    assertUnique(
      curriculum.lanes.map((lane) => lane.id),
      `${curriculum.id} lane id`,
    );
    assertUnique(
      curriculum.stages.map((stage) => stage.id),
      `${curriculum.id} stage id`,
    );
    assertUnique(
      curriculum.changeLog.map((change) => String(change.version)),
      `${curriculum.id} changelog version`,
    );
    if (
      !curriculum.changeLog.some(
        (change) => change.version === curriculum.version,
      )
    ) {
      throw new Error(
        `${curriculum.id} 현재 version ${curriculum.version}의 changelog가 없습니다.`,
      );
    }

    const laneIds = new Set(curriculum.lanes.map((lane) => lane.id));
    const flattenedRequirements = curriculum.stages.flatMap(
      (stage) => stage.requirements,
    );
    const requirementIds = flattenedRequirements.map(
      (requirement) => requirement.id,
    );
    assertUnique(requirementIds, `${curriculum.id} requirement id`);
    assertUnique(
      flattenedRequirements.map((requirement) => requirement.competencyId),
      `${curriculum.id} requirement competency`,
    );
    const requirementIndex = new Map(
      requirementIds.map((id, index) => [id, index]),
    );

    for (const [index, requirement] of flattenedRequirements.entries()) {
      if (!competencyIds.has(requirement.competencyId)) {
        throw new Error(
          `${curriculum.id} requirement가 존재하지 않는 competency를 참조합니다: ${requirement.competencyId}`,
        );
      }
      const competency = competencies.find(
        (candidate) => candidate.id === requirement.competencyId,
      )!;
      if (
        requirement.targetDepth === 4 &&
        !hasEvidenceRule(competency.defaultCompletionRule)
      ) {
        throw new Error(
          `${requirement.id}의 D4 판정에는 competency-evidence 규칙이 필요합니다.`,
        );
      }
      if (!laneIds.has(requirement.laneId)) {
        throw new Error(
          `${curriculum.id} requirement가 존재하지 않는 lane을 참조합니다: ${requirement.laneId}`,
        );
      }
      allRequirementCompetencyIds.add(requirement.competencyId);

      assertUnique(
        requirement.prerequisiteRequirementIds,
        `${requirement.id} prerequisite`,
      );
      for (const prerequisiteId of requirement.prerequisiteRequirementIds) {
        const prerequisiteIndex = requirementIndex.get(prerequisiteId);
        if (prerequisiteIndex === undefined) {
          throw new Error(
            `${requirement.id} prerequisite가 같은 curriculum에 없습니다: ${prerequisiteId}`,
          );
        }
        if (prerequisiteIndex >= index) {
          throw new Error(
            `${requirement.id} prerequisite는 자신보다 먼저 선언되어야 합니다: ${prerequisiteId}`,
          );
        }
      }
    }
  }

  for (const competency of competencies) {
    if (
      competency.status === "active" &&
      !allRequirementCompetencyIds.has(competency.id)
    ) {
      throw new Error(
        `active competency가 어떤 curriculum requirement에도 연결되지 않았습니다: ${competency.id}`,
      );
    }
  }

  if (options.requireAllKnownSources ?? true) {
    assertAllKnownSourcesAreUsed(competencies, known);
  }

  return { competencies, guidedActivities, curricula };
}

export function completionRuleAllowsEvidence(rule: CompletionRule): boolean {
  return hasEvidenceRule(rule);
}
