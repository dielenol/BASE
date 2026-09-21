import type { CurriculumProgress } from "./progress";
import type { CurriculumDefinition } from "./schemas";

export type RoadmapStageAnchors = {
  id: string;
  requirementIds: readonly string[];
};

export function selectRoadmapStage(
  curriculum: CurriculumDefinition,
  progress: CurriculumProgress,
  requestedStage: string | string[] | undefined,
) {
  return (
    curriculum.stages.find((stage) => stage.id === requestedStage) ??
    curriculum.stages.find(
      (stage) => stage.id === progress.primaryNextAction?.stageId,
    ) ??
    curriculum.stages[0]!
  );
}

export function roadmapStageHref(
  curriculumId: CurriculumDefinition["id"],
  stageId: string,
  anchor = `stage-${stageId}`,
) {
  const params = new URLSearchParams({ route: curriculumId, stage: stageId });
  return `/learning/roadmap?${params}#${encodeURIComponent(anchor)}`;
}

export function stageForRoadmapHash(
  stages: readonly RoadmapStageAnchors[],
  hash: string,
) {
  let anchor: string;
  try {
    anchor = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return undefined;
  }
  return stages.find(
    (stage) =>
      anchor === `stage-${stage.id}` || stage.requirementIds.includes(anchor),
  )?.id;
}
