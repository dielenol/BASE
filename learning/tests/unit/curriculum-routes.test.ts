import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  competencyDefinitions,
  guidedActivities,
} from "@learning/lib/curricula/competencies";
import {
  curriculumDefinitions,
  getCurriculumDefinition,
} from "@learning/lib/curricula/definitions";
import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import {
  calculateCurriculumProgress,
  createEvidenceSnapshot,
  evaluateCompletionRule,
} from "@learning/lib/curricula/progress";
import { guidedActivitySchema } from "@learning/lib/curricula/schemas";
import { validateCurriculumCatalog } from "@learning/lib/curricula/validation";

const root = process.cwd();

async function readIds(directory: string, pattern: RegExp) {
  const files = (await readdir(path.join(root, directory))).filter((file) =>
    file.endsWith(".mdx"),
  );
  const sources = await Promise.all(
    files.map((file) => readFile(path.join(root, directory, file), "utf8")),
  );
  return new Set(
    sources.flatMap((source) =>
      [...source.matchAll(pattern)].map((match) => match[1]!),
    ),
  );
}

const [lessonIds, assignmentLessonIds, codingUnitIds, careerUnitIds] =
  await Promise.all([
    readIds("content/curriculum", /id: "(lesson-[a-z0-9-]+)"/g),
    readIds("content/curriculum", /lessonId: "(lesson-[a-z0-9-]+)"/g),
    readIds("content/coding-tests", /id: "(coding-unit-[a-z0-9-]+)"/g),
    readIds("content/career", /id: "(career-unit-[a-z0-9-]+)"/g),
  ]);

const careerPromptSource = await readFile(
  path.join(root, "src/lib/career/story-prompts.ts"),
  "utf8",
);
const careerPromptIds = new Set(
  [...careerPromptSource.matchAll(/"(career-prompt-[a-z0-9-]+)"/g)].map(
    (match) => match[1]!,
  ),
);

const knownContent = {
  lessonIds,
  assignmentLessonIds,
  codingUnitIds,
  careerUnitIds,
  careerPromptIds,
};

const competencyById = new Map(
  competencyDefinitions.map((competency) => [competency.id, competency]),
);

describe("dual curriculum catalog", () => {
  it("validates the complete serializable catalog without importing MDX", () => {
    const validated = validateCurriculumCatalog(
      {
        competencies: competencyDefinitions,
        guidedActivities,
        curricula: curriculumDefinitions,
      },
      knownContent,
    );

    expect(validated.curricula.map((curriculum) => curriculum.id)).toEqual([
      "frontend-career",
      "fullstack-ax",
    ]);
    expect(validated.guidedActivities).toHaveLength(40);
  });

  it("reuses all 32 lessons, 10 coding units, and 5 career units", () => {
    const sourceIds = new Map<string, Set<string>>([
      ["lesson", new Set()],
      ["coding-unit", new Set()],
      ["career-unit", new Set()],
    ]);

    for (const competency of competencyDefinitions) {
      for (const source of competency.sourceRefs) {
        sourceIds.get(source.kind)?.add(source.id);
      }
    }

    expect(sourceIds.get("lesson")).toEqual(lessonIds);
    expect(sourceIds.get("coding-unit")).toEqual(codingUnitIds);
    expect(sourceIds.get("career-unit")).toEqual(careerUnitIds);

    const fullstack = getCurriculumDefinition("fullstack-ax");
    const fullstackCompetencyIds = new Set(
      fullstack.stages.flatMap((stage) =>
        stage.requirements.map((requirement) => requirement.competencyId),
      ),
    );
    for (const lessonId of lessonIds) {
      expect(
        fullstackCompetencyIds.has(`competency-${lessonId.slice(7)}`),
      ).toBe(true);
    }
  });

  it("binds lesson completion depth to real assignment-bearing lessons", () => {
    expect(lessonIds.size).toBe(32);
    expect(assignmentLessonIds.size).toBe(16);

    for (const lessonId of lessonIds) {
      const competency = competencyById.get(
        `competency-${lessonId.slice("lesson-".length)}`,
      )!;
      expect(competency.defaultCompletionRule.kind).toBe("any-of");
      if (competency.defaultCompletionRule.kind !== "any-of") continue;
      const lessonRule = competency.defaultCompletionRule.rules.find(
        (rule) => rule.kind === "lesson-completed",
      );
      expect(lessonRule?.kind).toBe("lesson-completed");
      if (lessonRule?.kind !== "lesson-completed") continue;
      expect(lessonRule.demonstratedDepth).toBe(
        assignmentLessonIds.has(lessonId) ? 3 : 2,
      );
    }

    const drifted = structuredClone(competencyDefinitions);
    const webRequest = drifted.find(
      (competency) => competency.id === "competency-web-request-response",
    )!;
    if (webRequest.defaultCompletionRule.kind !== "any-of") {
      throw new Error("test fixture requires an any-of lesson rule");
    }
    const driftedLessonRule = webRequest.defaultCompletionRule.rules.find(
      (rule) => rule.kind === "lesson-completed",
    );
    if (driftedLessonRule?.kind !== "lesson-completed") {
      throw new Error("test fixture requires a lesson-completed rule");
    }
    driftedLessonRule.demonstratedDepth = 3;

    expect(() =>
      validateCurriculumCatalog(
        {
          competencies: drifted,
          guidedActivities,
          curricula: curriculumDefinitions,
        },
        knownContent,
      ),
    ).toThrow("assignment 유무");
  });

  it("makes reviewed capability bundles and lifecycle gates required", () => {
    const frontend = getCurriculumDefinition("frontend-career");
    const fullstack = getCurriculumDefinition("fullstack-ax");
    const requiredIds = (curriculum: typeof frontend) =>
      new Set(
        curriculum.stages.flatMap((stage) =>
          stage.requirements.flatMap((requirement) =>
            requirement.importance === "required"
              ? [requirement.competencyId]
              : [],
          ),
        ),
      );
    const frontendRequired = requiredIds(frontend);
    const fullstackRequired = requiredIds(fullstack);

    for (const competencyId of [
      "competency-browser-platform",
      "competency-css-design-system",
      "competency-server-state-cache",
      "competency-frontend-build-performance-seo",
      "competency-frontend-core-integrated-flow",
      "competency-market-pilot",
      "competency-application-loop",
      "competency-reference-readiness",
      "competency-career-deadline-plan",
      "competency-frontend-codebase-interview",
      "competency-monthly-career-review",
      "competency-os-runtime-network",
      "competency-product-collaboration",
      "competency-quarterly-route-review",
      "competency-graph-search",
      "competency-heap-greedy",
      "competency-dynamic-programming",
    ]) {
      expect(frontendRequired.has(competencyId), competencyId).toBe(true);
    }

    for (const competencyId of [
      "competency-os-runtime-network",
      "competency-backend-protocol-auth",
      "competency-cache-queue-data-operations",
      "competency-cloud-iac",
      "competency-web-language-tool",
      "competency-quarterly-route-review",
      "competency-frontend-core-integrated-flow",
    ]) {
      expect(fullstackRequired.has(competencyId), competencyId).toBe(true);
    }

    expect(frontend.paceLabel).toContain("주 14시간");
    expect(fullstack.paceLabel).toContain("24~36주");
    expect(
      frontend.stages
        .flatMap((stage) => stage.requirements)
        .find(
          (requirement) =>
            requirement.competencyId === "competency-offer-reference",
        )?.importance,
    ).toBe("conditional");
  });

  it("contains the current checkpoint bundle with actionable guidance", () => {
    expect(guidedActivities.map((activity) => activity.id).sort()).toEqual(
      [
        "guided-activity-career-deadline-plan",
        "guided-activity-frontend-codebase-interview",
        "guided-activity-monthly-career-review",
        "guided-activity-agent-runtime",
        "guided-activity-ai-release-lifecycle",
        "guided-activity-company-interview-pack",
        "guided-activity-distributed-failure-semantics",
        "guided-activity-product-collaboration",
        "guided-activity-security-data-lifecycle",
        "guided-activity-ai-assisted-sdlc",
        "guided-activity-applied-ai",
        "guided-activity-application-loop",
        "guided-activity-ax-workflow",
        "guided-activity-backend-api",
        "guided-activity-backend-protocol-auth",
        "guided-activity-browser-platform",
        "guided-activity-cache-queue-data-operations",
        "guided-activity-cloud-iac",
        "guided-activity-css-design-system",
        "guided-activity-data-reliability",
        "guided-activity-end-to-end-capstone",
        "guided-activity-experience-vault",
        "guided-activity-frontend-build-performance-seo",
        "guided-activity-frontend-core-integrated-flow",
        "guided-activity-frontend-practical",
        "guided-activity-measurable-ai-feature",
        "guided-activity-market-pilot",
        "guided-activity-mock-interview",
        "guided-activity-offer-reference",
        "guided-activity-os-runtime-network",
        "guided-activity-production-frontend-case-study",
        "guided-activity-production-operations",
        "guided-activity-quarterly-route-review",
        "guided-activity-reference-readiness",
        "guided-activity-resume-portfolio",
        "guided-activity-server-state-cache",
        "guided-activity-system-design-failure-test",
        "guided-activity-target-jd-matrix",
        "guided-activity-timed-coding-mock",
        "guided-activity-web-language-tool",
      ].sort(),
    );

    for (const activity of guidedActivities) {
      expect(activity.outcome.length).toBeGreaterThan(20);
      expect(activity.action.length).toBeGreaterThan(20);
      expect(activity.evidencePrompt.length).toBeGreaterThan(20);
      expect(activity.privacyNotice).toContain("저장하지");
      expect(activity.estimatedMinutes).toBeGreaterThanOrEqual(15);
      for (const resource of activity.resources) {
        expect(new URL(resource.url).protocol).toMatch(/^https?:$/);
      }
    }

    for (const competencyId of [
      "competency-timed-coding-mock",
      "competency-mock-interview",
      "competency-application-loop",
    ]) {
      expect(competencyById.get(competencyId)?.defaultCompletionRule).toEqual({
        kind: "competency-evidence",
        minimumAttempts: 2,
        ...(competencyId === "competency-application-loop"
          ? {}
          : { requireAssessmentPass: true }),
      });
    }
    expect(
      competencyById.get("competency-quarterly-route-review")
        ?.defaultCompletionRule,
    ).toEqual({ kind: "competency-evidence", validForDays: 120 });
  });

  it("keeps Frontend Career FE-first while coding, market, and AX lanes run in parallel", () => {
    const curriculum = getCurriculumDefinition("frontend-career");
    const progress = calculateCurriculumProgress(
      curriculum,
      competencyById,
      createEvidenceSnapshot(),
    );

    expect(progress.lanes.map((lane) => lane.lane.id)).toEqual([
      "market-feedback",
      "career-execution",
      "frontend-core",
      "coding",
      "ax",
    ]);
    expect(
      progress.lanes.find((lane) => lane.lane.id === "market-feedback")
        ?.nextAction,
    ).toBeUndefined();
    expect(progress.primaryNextAction?.competencyId).toBe(
      "competency-target-jd-matrix",
    );
    expect(
      progress.lanes.find((lane) => lane.lane.id === "frontend-core")
        ?.nextAction?.competencyId,
    ).toBe("competency-web-request-response");
    expect(
      progress.lanes.find((lane) => lane.lane.id === "coding")?.nextAction
        ?.competencyId,
    ).toBe("competency-complexity");
    expect(
      progress.lanes.find((lane) => lane.lane.id === "ax")?.nextAction
        ?.competencyId,
    ).toBe("competency-llm-context-prompts");
  });

  it("falls back invalid stored and preview IDs to Frontend Career", () => {
    expect(getCurriculumDefinition("fullstack-ax").id).toBe("fullstack-ax");
    expect(getCurriculumDefinition("wrong-value").id).toBe("frontend-career");
    expect(getCurriculumDefinition(undefined).id).toBe("frontend-career");
  });

  it("rejects unsafe resources and invalid references or dependency order", () => {
    const activity = {
      ...guidedActivities[0],
      resources: guidedActivities[0]!.resources.map((resource, index) => ({
        ...resource,
        url: index === 0 ? "javascript:alert(1)" : resource.url,
      })),
    };
    expect(guidedActivitySchema.safeParse(activity).success).toBe(false);

    const reversed = structuredClone(curriculumDefinitions);
    const first = reversed[0]!.stages[0]!.requirements[0]!;
    const second = reversed[0]!.stages[0]!.requirements[1]!;
    first.prerequisiteRequirementIds = [second.id];
    expect(() =>
      validateCurriculumCatalog(
        {
          competencies: competencyDefinitions,
          guidedActivities,
          curricula: reversed,
        },
        knownContent,
      ),
    ).toThrow("먼저 선언");

    const missingLessons = new Set(lessonIds);
    missingLessons.delete("lesson-web-request-response");
    expect(() =>
      validateCurriculumCatalog(
        {
          competencies: competencyDefinitions,
          guidedActivities,
          curricula: curriculumDefinitions,
        },
        { ...knownContent, lessonIds: missingLessons },
      ),
    ).toThrow("존재하지 않는 lesson");
  });
});

describe("curriculum evidence progress", () => {
  it("shares one lesson completion across both routes", () => {
    const snapshot = createEvidenceSnapshot({
      completedLessonIds: ["lesson-web-request-response"],
    });
    const progresses = curriculumDefinitions.map((curriculum) =>
      calculateCurriculumProgress(curriculum, competencyById, snapshot),
    );

    for (const progress of progresses) {
      expect(
        progress.requirements.find(
          (entry) => entry.competency.id === "competency-web-request-response",
        )?.satisfied,
      ).toBe(true);
    }
  });

  it("accepts current self-verified experience at target depth instead of forcing a lesson", () => {
    const competency = competencyById.get("competency-react-rendering-state")!;
    const accepted = evaluateCompletionRule(
      competency.defaultCompletionRule,
      competency,
      4,
      createEvidenceSnapshot({
        competencyEvidence: [
          {
            competencyId: competency.id,
            criteriaVersion: competency.criteriaVersion,
            demonstratedDepth: 4,
            status: "self_verified",
          },
        ],
      }),
    );

    expect(accepted.satisfied).toBe(true);
  });

  it("does not accept stale, shallow, submitted, or too-few evidence attempts", () => {
    const base = competencyById.get("competency-ai-assisted-sdlc")!;
    const competency = {
      ...base,
      defaultCompletionRule: {
        kind: "competency-evidence" as const,
        minimumAttempts: 2,
      },
    };
    const snapshot = createEvidenceSnapshot({
      competencyEvidence: [
        {
          competencyId: competency.id,
          criteriaVersion: 2,
          demonstratedDepth: 4,
          status: "self_verified",
        },
        {
          competencyId: competency.id,
          criteriaVersion: 1,
          demonstratedDepth: 2,
          status: "self_verified",
        },
        {
          competencyId: competency.id,
          criteriaVersion: 1,
          demonstratedDepth: 4,
          status: "submitted",
        },
        {
          competencyId: competency.id,
          criteriaVersion: 1,
          demonstratedDepth: 4,
          status: "self_verified",
        },
      ],
    });
    const evaluation = evaluateCompletionRule(
      competency.defaultCompletionRule,
      competency,
      3,
      snapshot,
    );

    expect(evaluation.satisfied).toBe(false);
    expect(evaluation.evidenceReview).toEqual({
      staleAttempts: 1,
      submittedAttempts: 1,
      insufficientDepthAttempts: 1,
      expiredAttempts: 0,
    });

    const repeatedRow = {
      id: "same-attempt",
      competencyId: competency.id,
      criteriaVersion: 1,
      demonstratedDepth: 4 as const,
      status: "self_verified" as const,
    };
    expect(
      evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        3,
        createEvidenceSnapshot({
          competencyEvidence: [repeatedRow, repeatedRow],
        }),
      ).satisfied,
    ).toBe(false);
  });

  it("requires repeated priority application evidence and explicit integrated artifacts", () => {
    const application = competencyById.get("competency-application-loop")!;
    const applicationAttempt = (id: string) => ({
      id,
      competencyId: application.id,
      criteriaVersion: application.criteriaVersion,
      demonstratedDepth: 3 as const,
      status: "self_verified" as const,
    });
    expect(
      evaluateCompletionRule(
        application.defaultCompletionRule,
        application,
        3,
        createEvidenceSnapshot({
          competencyEvidence: [applicationAttempt("application-1")],
        }),
      ).satisfied,
    ).toBe(false);
    expect(
      evaluateCompletionRule(
        application.defaultCompletionRule,
        application,
        3,
        createEvidenceSnapshot({
          competencyEvidence: [
            applicationAttempt("application-1"),
            applicationAttempt("application-2"),
          ],
        }),
      ).satisfied,
    ).toBe(true);

    for (const [curriculumId, competencyId] of [
      ["frontend-career", "competency-frontend-core-integrated-flow"],
      ["fullstack-ax", "competency-web-language-tool"],
    ] as const) {
      const empty = calculateCurriculumProgress(
        getCurriculumDefinition(curriculumId),
        competencyById,
        createEvidenceSnapshot(),
      );
      expect(
        empty.requirements.find((entry) => entry.competency.id === competencyId)
          ?.satisfied,
      ).toBe(false);

      const competency = competencyById.get(competencyId)!;
      const completed = calculateCurriculumProgress(
        getCurriculumDefinition(curriculumId),
        competencyById,
        createEvidenceSnapshot({
          competencyEvidence: [
            {
              competencyId,
              criteriaVersion: competency.criteriaVersion,
              demonstratedDepth: 3,
              status: "self_verified",
            },
          ],
        }),
      );
      expect(
        completed.requirements.find(
          (entry) => entry.competency.id === competencyId,
        )?.satisfied,
      ).toBe(true);
    }
  });

  it("preserves legacy history without counting duplicate content as repeated work", () => {
    const competency = competencyById.get("competency-application-loop")!;
    const snapshot = createEvidenceSnapshot({
      competencyEvidence: [
        {
          id: "legacy-first",
          competencyId: competency.id,
          criteriaVersion: competency.criteriaVersion,
          demonstratedDepth: 3,
          status: "self_verified",
          contentFingerprint: createEvidenceFingerprint(
            "같은 지원 활동의 결과와 회고를 상세하게 기록했습니다.",
            null,
          ),
        },
        {
          id: "legacy-duplicate",
          competencyId: competency.id,
          criteriaVersion: competency.criteriaVersion,
          demonstratedDepth: 4,
          status: "self_verified",
          contentFingerprint: createEvidenceFingerprint(
            "\uFEFF같은\n지원\u00A0활동의 결과와 회고를 상세하게 기록했습니다.\t",
            null,
          ),
        },
      ],
    });

    expect(snapshot.competencyEvidence.map((attempt) => attempt.id)).toEqual([
      "legacy-first",
      "legacy-duplicate",
    ]);
    expect(
      evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        3,
        snapshot,
      ).satisfied,
    ).toBe(false);
    expect(
      evaluateCompletionRule(
        { kind: "competency-evidence" },
        competency,
        4,
        snapshot,
      ).satisfied,
    ).toBe(true);
  });

  it.each([
    {
      summary: "다른 지원 활동의 결과와 다음 계획을 상세하게 기록했습니다.",
      url: null,
    },
    {
      summary: "지원 활동의 결과와 회고를 상세하게 기록했습니다.",
      url: "https://example.com/2",
    },
  ])(
    "counts distinct summary or URL as repeated work: $summary $url",
    ({ summary, url }) => {
      const competency = competencyById.get("competency-application-loop")!;
      const snapshot = createEvidenceSnapshot({
        competencyEvidence: [
          createEvidenceFingerprint(
            "지원 활동의 결과와 회고를 상세하게 기록했습니다.",
            null,
          ),
          createEvidenceFingerprint(summary, url),
        ].map((contentFingerprint, index) => ({
          id: `attempt-${index}`,
          competencyId: competency.id,
          criteriaVersion: competency.criteriaVersion,
          demonstratedDepth: 3,
          status: "self_verified",
          contentFingerprint,
        })),
      });

      expect(
        evaluateCompletionRule(
          competency.defaultCompletionRule,
          competency,
          3,
          snapshot,
        ).satisfied,
      ).toBe(true);
    },
  );

  it("filters criteria, status, competency, depth and age before deduplicating content", () => {
    const competency = competencyById.get("competency-application-loop")!;
    const contentFingerprint = createEvidenceFingerprint(
      "지원 활동의 결과와 회고를 상세하게 기록했습니다.",
      null,
    );
    const accepted = {
      competencyId: competency.id,
      criteriaVersion: competency.criteriaVersion,
      demonstratedDepth: 3 as const,
      status: "self_verified" as const,
      completedAt: "2026-09-01T00:00:00.000Z",
      contentFingerprint,
    };
    const snapshot = createEvidenceSnapshot({
      competencyEvidence: [
        {
          ...accepted,
          id: "stale",
          criteriaVersion: competency.criteriaVersion + 1,
        },
        { ...accepted, id: "submitted", status: "submitted" },
        {
          ...accepted,
          id: "other",
          competencyId: "competency-ai-assisted-sdlc",
        },
        { ...accepted, id: "shallow", demonstratedDepth: 2 },
        { ...accepted, id: "expired", completedAt: "2025-01-01T00:00:00.000Z" },
        { ...accepted, id: "accepted" },
      ],
    });
    const rule = {
      kind: "competency-evidence" as const,
      minimumAttempts: 2,
      validForDays: 30,
    };
    const options = { now: "2026-09-07T00:00:00.000Z" };
    const evaluation = evaluateCompletionRule(
      rule,
      competency,
      3,
      snapshot,
      options,
    );

    expect(evaluation.satisfied).toBe(false);
    expect(evaluation.evidenceReview).toEqual({
      staleAttempts: 1,
      submittedAttempts: 1,
      insufficientDepthAttempts: 1,
      expiredAttempts: 1,
    });
    expect(
      evaluateCompletionRule(
        rule,
        competency,
        3,
        createEvidenceSnapshot({
          competencyEvidence: [
            ...snapshot.competencyEvidence,
            {
              ...accepted,
              id: "different-work",
              contentFingerprint: createEvidenceFingerprint(
                "새 지원 활동을 반복하고 결과를 비교하여 상세하게 기록했습니다.",
                null,
              ),
            },
          ],
        }),
        options,
      ).satisfied,
    ).toBe(true);
  });

  it("supports an all-of gate without weakening the any-of experience path", () => {
    const base = competencyById.get("competency-web-request-response")!;
    const competency = {
      ...base,
      defaultCompletionRule: {
        kind: "all-of" as const,
        rules: [
          {
            kind: "lesson-completed" as const,
            lessonId: "lesson-web-request-response",
            demonstratedDepth: 2 as const,
          },
          { kind: "competency-evidence" as const },
        ],
      },
    };
    const onlyLesson = createEvidenceSnapshot({
      completedLessonIds: ["lesson-web-request-response"],
    });
    const lessonAndEvidence = createEvidenceSnapshot({
      completedLessonIds: ["lesson-web-request-response"],
      competencyEvidence: [
        {
          competencyId: competency.id,
          criteriaVersion: competency.criteriaVersion,
          demonstratedDepth: 2,
          status: "self_verified",
        },
      ],
    });

    expect(
      evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        2,
        onlyLesson,
      ).satisfied,
    ).toBe(false);
    expect(
      evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        2,
        lessonAndEvidence,
      ).satisfied,
    ).toBe(true);
  });

  it("caps lesson evidence at D2 or D3 and recommends evidence instead of an impossible lesson branch", () => {
    const d2Competency = competencyById.get("competency-web-request-response")!;
    const d3Competency = competencyById.get("competency-semantic-html")!;

    expect(
      evaluateCompletionRule(
        d2Competency.defaultCompletionRule,
        d2Competency,
        3,
        createEvidenceSnapshot({
          completedLessonIds: ["lesson-web-request-response"],
        }),
      ).satisfied,
    ).toBe(false);
    expect(
      evaluateCompletionRule(
        d3Competency.defaultCompletionRule,
        d3Competency,
        3,
        createEvidenceSnapshot({
          completedLessonIds: ["lesson-semantic-html"],
        }),
      ).satisfied,
    ).toBe(true);
    expect(
      evaluateCompletionRule(
        d3Competency.defaultCompletionRule,
        d3Competency,
        4,
        createEvidenceSnapshot({
          completedLessonIds: ["lesson-semantic-html"],
        }),
      ).satisfied,
    ).toBe(false);

    const progress = calculateCurriculumProgress(
      getCurriculumDefinition("frontend-career"),
      competencyById,
      createEvidenceSnapshot({
        completedLessonIds: ["lesson-react-rendering-state"],
      }),
    );
    const reactRequirement = progress.requirements.find(
      (entry) => entry.competency.id === "competency-react-rendering-state",
    );
    expect(reactRequirement?.satisfied).toBe(false);
    expect(reactRequirement?.action?.completionKind).toBe(
      "competency-evidence",
    );
  });

  it("expires the quarterly review after 120 days using a deterministic clock", () => {
    const competency = competencyById.get("competency-quarterly-route-review")!;
    const now = new Date("2026-08-24T00:00:00.000Z");
    const completedAt = (daysAgo: number) =>
      new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1_000).toISOString();
    const attempt = (completedAtValue?: string) => ({
      competencyId: competency.id,
      criteriaVersion: competency.criteriaVersion,
      demonstratedDepth: 3 as const,
      status: "self_verified" as const,
      completedAt: completedAtValue,
    });

    expect(
      evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        3,
        createEvidenceSnapshot({
          competencyEvidence: [attempt(completedAt(120))],
        }),
        { now },
      ).satisfied,
    ).toBe(true);

    for (const expiredAttempt of [attempt(completedAt(121)), attempt()]) {
      const evaluation = evaluateCompletionRule(
        competency.defaultCompletionRule,
        competency,
        3,
        createEvidenceSnapshot({ competencyEvidence: [expiredAttempt] }),
        { now },
      );
      expect(evaluation.satisfied).toBe(false);
      expect(evaluation.evidenceReview.expiredAttempts).toBe(1);
    }

    const progress = calculateCurriculumProgress(
      getCurriculumDefinition("fullstack-ax"),
      competencyById,
      createEvidenceSnapshot({
        competencyEvidence: [attempt(completedAt(121))],
      }),
      { now },
    );
    const quarterly = progress.requirements.find(
      (entry) => entry.competency.id === competency.id,
    );
    expect(quarterly?.needsEvidenceReview).toBe(true);
    expect(quarterly?.evidenceReview.expiredAttempts).toBe(1);
  });

  it("counts only required evidence and activated conditional requirements", () => {
    const curriculum = getCurriculumDefinition("frontend-career");
    const inactive = calculateCurriculumProgress(
      curriculum,
      competencyById,
      createEvidenceSnapshot(),
    );
    const offerId = "requirement-fe-offer-reference";
    const active = calculateCurriculumProgress(
      curriculum,
      competencyById,
      createEvidenceSnapshot({
        activatedConditionalRequirementIds: [offerId],
      }),
    );

    expect(inactive.optionalEvidence.total).toBeGreaterThan(0);
    expect(inactive.conditionalEvidence.total).toBe(2);
    expect(inactive.conditionalEvidence.activatedTotal).toBe(0);
    expect(active.requiredEvidence.total).toBe(
      inactive.requiredEvidence.total + 1,
    );
    expect(active.conditionalEvidence.activatedTotal).toBe(1);
  });

  it("runs market pilot after C0 and priority applications only after production proof", () => {
    const c0EvidenceIds = [
      "competency-target-jd-matrix",
      "competency-experience-vault",
      "competency-resume-portfolio",
    ];
    const c0Progress = calculateCurriculumProgress(
      getCurriculumDefinition("frontend-career"),
      competencyById,
      createEvidenceSnapshot({
        competencyEvidence: c0EvidenceIds.map((competencyId) => ({
          competencyId,
          criteriaVersion: competencyById.get(competencyId)!.criteriaVersion,
          demonstratedDepth: 3,
          status: "self_verified" as const,
        })),
      }),
    );

    const c0MarketLane = c0Progress.lanes.find(
      (lane) => lane.lane.id === "market-feedback",
    );
    expect(c0MarketLane?.nextAction?.competencyId).toBe(
      "competency-market-pilot",
    );
    expect(c0Progress.primaryNextAction?.competencyId).toBe(
      "competency-market-pilot",
    );

    const proofProgress = calculateCurriculumProgress(
      getCurriculumDefinition("frontend-career"),
      competencyById,
      createEvidenceSnapshot({
        competencyEvidence: [
          ...c0EvidenceIds.map((competencyId) => ({
            competencyId,
            criteriaVersion: competencyById.get(competencyId)!.criteriaVersion,
            demonstratedDepth: 3 as const,
            status: "self_verified" as const,
          })),
          {
            competencyId: "competency-market-pilot",
            criteriaVersion: 1,
            demonstratedDepth: 2,
            status: "self_verified",
          },
          {
            competencyId: "competency-production-frontend-case-study",
            criteriaVersion: 1,
            demonstratedDepth: 4,
            status: "self_verified",
          },
        ],
      }),
    );
    const proofMarketLane = proofProgress.lanes.find(
      (lane) => lane.lane.id === "market-feedback",
    );
    expect(proofMarketLane?.nextAction?.competencyId).toBe(
      "competency-application-loop",
    );
    expect(proofMarketLane?.nextAction?.stageId).toBe("c2-production-ax");
  });
});
