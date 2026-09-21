import { describe, expect, it } from "vitest";

import { competencyDefinitions } from "@learning/lib/curricula/competencies";
import { curriculumDefinitions } from "@learning/lib/curricula/definitions";
import {
  roadmapStageHref,
  selectRoadmapStage,
  stageForRoadmapHash,
} from "@learning/lib/curricula/navigation";
import { calculateCurriculumProgress, createEvidenceSnapshot } from "@learning/lib/curricula/progress";

const competencies = new Map(competencyDefinitions.map((item) => [item.id, item]));

describe("roadmap stage navigation", () => {
  for (const curriculum of curriculumDefinitions) {
    const progress = calculateCurriculumProgress(curriculum, competencies, createEvidenceSnapshot({}));
    const anchors = curriculum.stages.map((stage) => ({
      id: stage.id,
      requirementIds: stage.requirements.map((requirement) => requirement.id),
    }));

    it(`${curriculum.id}: chooses the next action and respects an explicit stage`, () => {
      expect(selectRoadmapStage(curriculum, progress, undefined).id).toBe(progress.primaryNextAction?.stageId);
      const lastStage = curriculum.stages.at(-1)!;
      expect(selectRoadmapStage(curriculum, progress, lastStage.id)).toBe(lastStage);
      const movedNextAction = { ...progress, primaryNextAction: { ...progress.primaryNextAction!, stageId: lastStage.id } };
      expect(selectRoadmapStage(curriculum, movedNextAction, curriculum.stages[0]!.id)).toBe(curriculum.stages[0]);
    });

    it(`${curriculum.id}: rejects unknown, duplicate and other-route stages`, () => {
      const fallback = selectRoadmapStage(curriculum, progress, undefined);
      for (const value of ["unknown", [curriculum.stages[0]!.id], curriculumDefinitions.find((item) => item.id !== curriculum.id)!.stages[0]!.id]) {
        expect(selectRoadmapStage(curriculum, progress, value)).toBe(fallback);
      }
      expect(selectRoadmapStage(curriculum, { ...progress, primaryNextAction: undefined }, undefined)).toBe(curriculum.stages[0]);
    });

    it(`${curriculum.id}: every requirement and stage fragment resolves to its owner`, () => {
      for (const stage of curriculum.stages) {
        expect(stageForRoadmapHash(anchors, `#stage-${stage.id}`)).toBe(stage.id);
        for (const requirement of stage.requirements) {
          const href = new URL(roadmapStageHref(curriculum.id, stage.id, requirement.id), "http://localhost");
          expect(href.searchParams.get("route")).toBe(curriculum.id);
          expect(href.searchParams.get("stage")).toBe(stage.id);
          expect(stageForRoadmapHash(anchors, href.hash)).toBe(stage.id);
        }
      }
      expect(stageForRoadmapHash(anchors, "#unknown")).toBeUndefined();
      expect(stageForRoadmapHash(anchors, "#%invalid")).toBeUndefined();
      expect(stageForRoadmapHash(anchors, "#requirement-other-route")).toBeUndefined();
    });
  }
});
