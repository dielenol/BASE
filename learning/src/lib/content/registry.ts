import type { ComponentType } from "react";

import Week0101, {
  assignment as assignment0101,
  metadata as metadata0101,
} from "../../../content/curriculum/week-01-01-web-request-response.mdx";
import Week0102, {
  assignment as assignment0102,
  metadata as metadata0102,
} from "../../../content/curriculum/week-01-02-semantic-html.mdx";
import Week0201, {
  assignment as assignment0201,
  metadata as metadata0201,
} from "../../../content/curriculum/week-02-01-responsive-layout.mdx";
import Week0202, {
  assignment as assignment0202,
  metadata as metadata0202,
} from "../../../content/curriculum/week-02-02-accessibility-complexity.mdx";
import Week0301, {
  assignment as assignment0301,
  metadata as metadata0301,
} from "../../../content/curriculum/week-03-01-execution-context-scope.mdx";
import Week0302, {
  assignment as assignment0302,
  metadata as metadata0302,
} from "../../../content/curriculum/week-03-02-closure-prototype-modules.mdx";
import Week0401, {
  assignment as assignment0401,
  metadata as metadata0401,
} from "../../../content/curriculum/week-04-01-event-loop-promises.mdx";
import Week0402, {
  assignment as assignment0402,
  metadata as metadata0402,
} from "../../../content/curriculum/week-04-02-errors-unit-testing.mdx";
import Week0501, {
  assignment as assignment0501,
  metadata as metadata0501,
} from "../../../content/curriculum/week-05-01-type-narrowing-unions.mdx";
import Week0502, {
  assignment as assignment0502,
  metadata as metadata0502,
} from "../../../content/curriculum/week-05-02-generics-runtime-validation.mdx";
import Week0601, {
  assignment as assignment0601,
  metadata as metadata0601,
} from "../../../content/curriculum/week-06-01-react-rendering-state.mdx";
import Week0602, {
  assignment as assignment0602,
  metadata as metadata0602,
} from "../../../content/curriculum/week-06-02-composition-forms-accessibility.mdx";
import Week0701, {
  assignment as assignment0701,
  metadata as metadata0701,
} from "../../../content/curriculum/week-07-01-rsc-client-boundaries.mdx";
import Week0702, {
  assignment as assignment0702,
  metadata as metadata0702,
} from "../../../content/curriculum/week-07-02-app-router-data-flow.mdx";
import Week0801, {
  assignment as assignment0801,
  metadata as metadata0801,
} from "../../../content/curriculum/week-08-01-server-boundaries-validation.mdx";
import Week0802, {
  assignment as assignment0802,
  metadata as metadata0802,
} from "../../../content/curriculum/week-08-02-authentication-authorization.mdx";
import Week0901, {
  assignment as assignment0901,
  metadata as metadata0901,
} from "../../../content/curriculum/week-09-01-relational-modeling.mdx";
import Week0902, {
  assignment as assignment0902,
  metadata as metadata0902,
} from "../../../content/curriculum/week-09-02-joins-migrations.mdx";
import Week1001, {
  assignment as assignment1001,
  metadata as metadata1001,
} from "../../../content/curriculum/week-10-01-transactions-concurrency.mdx";
import Week1002, {
  assignment as assignment1002,
  metadata as metadata1002,
} from "../../../content/curriculum/week-10-02-indexes-idempotency.mdx";
import Week1101, {
  assignment as assignment1101,
  metadata as metadata1101,
} from "../../../content/curriculum/week-11-01-test-pyramid.mdx";
import Week1102, {
  assignment as assignment1102,
  metadata as metadata1102,
} from "../../../content/curriculum/week-11-02-resilient-error-states.mdx";
import Week1201, {
  assignment as assignment1201,
  metadata as metadata1201,
} from "../../../content/curriculum/week-12-01-web-security-secrets.mdx";
import Week1202, {
  assignment as assignment1202,
  metadata as metadata1202,
} from "../../../content/curriculum/week-12-02-cicd-observability.mdx";
import Week1301, {
  assignment as assignment1301,
  metadata as metadata1301,
} from "../../../content/curriculum/week-13-01-llm-context-prompts.mdx";
import Week1302, {
  assignment as assignment1302,
  metadata as metadata1302,
} from "../../../content/curriculum/week-13-02-structured-output-evals.mdx";
import Week1401, {
  assignment as assignment1401,
  metadata as metadata1401,
} from "../../../content/curriculum/week-14-01-streaming-hints.mdx";
import Week1402, {
  assignment as assignment1402,
  metadata as metadata1402,
} from "../../../content/curriculum/week-14-02-rubric-feedback-observability.mdx";
import Week1501, {
  assignment as assignment1501,
  metadata as metadata1501,
} from "../../../content/curriculum/week-15-01-rag-grounding.mdx";
import Week1502, {
  assignment as assignment1502,
  metadata as metadata1502,
} from "../../../content/curriculum/week-15-02-tools-human-security.mdx";
import Week1601, {
  assignment as assignment1601,
  metadata as metadata1601,
} from "../../../content/curriculum/week-16-01-performance-accessibility.mdx";
import Week1602, {
  assignment as assignment1602,
  metadata as metadata1602,
} from "../../../content/curriculum/week-16-02-release-storytelling.mdx";

import { curriculumModules, moduleById } from "./catalog";
import { validateLessonChecks } from "./check-questions";
import type { AssignmentTemplate, LessonMeta } from "./schemas";
import { lessonMetaSchema } from "./schemas";
import { validateCurriculumEntries } from "./validation";

type RawLesson = {
  Content: ComponentType;
  metadata: unknown;
  assignment: unknown;
};

const rawLessons: RawLesson[] = [
  { Content: Week0101, metadata: metadata0101, assignment: assignment0101 },
  { Content: Week0102, metadata: metadata0102, assignment: assignment0102 },
  { Content: Week0201, metadata: metadata0201, assignment: assignment0201 },
  { Content: Week0202, metadata: metadata0202, assignment: assignment0202 },
  { Content: Week0301, metadata: metadata0301, assignment: assignment0301 },
  { Content: Week0302, metadata: metadata0302, assignment: assignment0302 },
  { Content: Week0401, metadata: metadata0401, assignment: assignment0401 },
  { Content: Week0402, metadata: metadata0402, assignment: assignment0402 },
  { Content: Week0501, metadata: metadata0501, assignment: assignment0501 },
  { Content: Week0502, metadata: metadata0502, assignment: assignment0502 },
  { Content: Week0601, metadata: metadata0601, assignment: assignment0601 },
  { Content: Week0602, metadata: metadata0602, assignment: assignment0602 },
  { Content: Week0701, metadata: metadata0701, assignment: assignment0701 },
  { Content: Week0702, metadata: metadata0702, assignment: assignment0702 },
  { Content: Week0801, metadata: metadata0801, assignment: assignment0801 },
  { Content: Week0802, metadata: metadata0802, assignment: assignment0802 },
  { Content: Week0901, metadata: metadata0901, assignment: assignment0901 },
  { Content: Week0902, metadata: metadata0902, assignment: assignment0902 },
  { Content: Week1001, metadata: metadata1001, assignment: assignment1001 },
  { Content: Week1002, metadata: metadata1002, assignment: assignment1002 },
  { Content: Week1101, metadata: metadata1101, assignment: assignment1101 },
  { Content: Week1102, metadata: metadata1102, assignment: assignment1102 },
  { Content: Week1201, metadata: metadata1201, assignment: assignment1201 },
  { Content: Week1202, metadata: metadata1202, assignment: assignment1202 },
  { Content: Week1301, metadata: metadata1301, assignment: assignment1301 },
  { Content: Week1302, metadata: metadata1302, assignment: assignment1302 },
  { Content: Week1401, metadata: metadata1401, assignment: assignment1401 },
  { Content: Week1402, metadata: metadata1402, assignment: assignment1402 },
  { Content: Week1501, metadata: metadata1501, assignment: assignment1501 },
  { Content: Week1502, metadata: metadata1502, assignment: assignment1502 },
  { Content: Week1601, metadata: metadata1601, assignment: assignment1601 },
  { Content: Week1602, metadata: metadata1602, assignment: assignment1602 },
];

const validated = validateCurriculumEntries(rawLessons);
const contentById = new Map(
  rawLessons.map((lesson) => [
    lessonMetaSchema.parse(lesson.metadata).id,
    lesson.Content,
  ]),
);

export type LessonRecord = {
  metadata: LessonMeta;
  assignment: AssignmentTemplate | null;
  Content: ComponentType;
};

export const lessons: readonly LessonRecord[] = validated.map((lesson) => ({
  ...lesson,
  Content: contentById.get(lesson.metadata.id)!,
}));

validateLessonChecks(lessons.map((lesson) => lesson.metadata.id));

export const assignments = lessons.flatMap((lesson) =>
  lesson.assignment ? [lesson.assignment] : [],
);

const lessonBySlug = new Map(
  lessons.map((lesson) => [lesson.metadata.slug, lesson]),
);
const lessonById = new Map(
  lessons.map((lesson) => [lesson.metadata.id, lesson]),
);
const assignmentById = new Map(
  assignments.map((assignment) => [assignment.id, assignment]),
);

export function getLessonBySlug(slug: string) {
  return lessonBySlug.get(slug);
}

export function getLessonById(id: string) {
  return lessonById.get(id);
}

export function getAssignmentTemplate(id: string) {
  return assignmentById.get(id);
}

export function getLessonsForModule(moduleId: string) {
  return lessons.filter((lesson) => lesson.metadata.module === moduleId);
}

export function getAdjacentLessons(lessonId: string) {
  const index = lessons.findIndex((lesson) => lesson.metadata.id === lessonId);
  return {
    previous: index > 0 ? lessons[index - 1] : undefined,
    next:
      index >= 0 && index < lessons.length - 1 ? lessons[index + 1] : undefined,
  };
}

export function getModuleForLesson(lesson: LessonMeta) {
  return moduleById.get(lesson.module);
}

export const curriculumStats = {
  modules: curriculumModules.length,
  lessons: lessons.length,
  assignments: assignments.length,
  estimatedMinutes: lessons.reduce(
    (total, lesson) => total + lesson.metadata.estimatedMinutes,
    0,
  ),
};
