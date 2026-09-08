import { careerUnits } from "@learning/lib/career/registry";
import { careerStoryPrompts } from "@learning/lib/career/story-prompts";
import { codingTestUnits } from "@learning/lib/coding-tests/registry";
import { lessons } from "@learning/lib/content/registry";
import {
  competencyDefinitions,
  guidedActivities as rawGuidedActivities,
} from "./competencies";
import { curriculumDefinitions } from "./definitions";
import {
  DEFAULT_CURRICULUM_ID,
  toCurriculumId,
  type CompetencyDefinition,
  type CurriculumDefinition,
  type GuidedActivity,
} from "./schemas";
import { validateCurriculumCatalog } from "./validation";

const validatedCatalog = validateCurriculumCatalog(
  {
    competencies: competencyDefinitions,
    guidedActivities: rawGuidedActivities,
    curricula: curriculumDefinitions,
  },
  {
    lessonIds: new Set(lessons.map((lesson) => lesson.metadata.id)),
    assignmentLessonIds: new Set(
      lessons.flatMap((lesson) =>
        lesson.assignment ? [lesson.metadata.id] : [],
      ),
    ),
    codingUnitIds: new Set(codingTestUnits.map((unit) => unit.metadata.id)),
    careerUnitIds: new Set(careerUnits.map((unit) => unit.metadata.id)),
    careerPromptIds: new Set(careerStoryPrompts.map((prompt) => prompt.id)),
  },
);

export const competencies: readonly CompetencyDefinition[] =
  validatedCatalog.competencies;
export const guidedActivities: readonly GuidedActivity[] =
  validatedCatalog.guidedActivities;
export const curricula: readonly CurriculumDefinition[] =
  validatedCatalog.curricula;

export const competencyById = new Map(
  competencies.map((competency) => [competency.id, competency]),
);
export const guidedActivityById = new Map(
  guidedActivities.map((activity) => [activity.id, activity]),
);
export const curriculumById = new Map(
  curricula.map((curriculum) => [curriculum.id, curriculum]),
);

export function getCurriculum(value: unknown): CurriculumDefinition {
  const curriculumId = toCurriculumId(value);
  return (
    curriculumById.get(curriculumId) ??
    curriculumById.get(DEFAULT_CURRICULUM_ID)!
  );
}

export function getCompetency(id: string) {
  return competencyById.get(id);
}

export function getGuidedActivity(id: string) {
  return guidedActivityById.get(id);
}

export { DEFAULT_CURRICULUM_ID, toCurriculumId } from "./schemas";
