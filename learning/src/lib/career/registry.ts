import type { ComponentType } from "react";

import EvidenceBankContent, {
  metadata as evidenceBankMetadata,
} from "../../../content/career/01-evidence-bank.mdx";
import InterviewProtocolContent, {
  metadata as interviewProtocolMetadata,
} from "../../../content/career/02-interview-protocol.mdx";
import SystemDesignContent, {
  metadata as systemDesignMetadata,
} from "../../../content/career/03-frontend-system-design.mdx";
import LiveCodingContent, {
  metadata as liveCodingMetadata,
} from "../../../content/career/04-live-coding-protocol.mdx";
import QuestionIndexContent, {
  metadata as questionIndexMetadata,
} from "../../../content/career/05-question-index.mdx";

import { lessons } from "@learning/lib/content/registry";
import { glossaryEntries } from "@learning/lib/content/glossary";
import { interviewQuestions } from "./question-index";
import { careerUnitMetaSchema, type CareerUnitMeta } from "./schemas";
import { careerStoryPrompts } from "./story-prompts";
import {
  validateCareerStoryPrompts,
  validateCareerUnits,
  validateInterviewQuestions,
} from "./validation";

type RawCareerUnit = { Content: ComponentType; metadata: unknown };

const rawUnits: RawCareerUnit[] = [
  { Content: EvidenceBankContent, metadata: evidenceBankMetadata },
  { Content: InterviewProtocolContent, metadata: interviewProtocolMetadata },
  { Content: SystemDesignContent, metadata: systemDesignMetadata },
  { Content: LiveCodingContent, metadata: liveCodingMetadata },
  { Content: QuestionIndexContent, metadata: questionIndexMetadata },
];

const knownLessonIds = new Set(lessons.map((lesson) => lesson.metadata.id));
const knownGlossaryIds = new Set(glossaryEntries.map((entry) => entry.id));

const validated = validateCareerUnits(rawUnits, knownLessonIds);
const contentById = new Map(
  rawUnits.map((unit) => [
    careerUnitMetaSchema.parse(unit.metadata).id,
    unit.Content,
  ]),
);

validateCareerStoryPrompts(
  careerStoryPrompts,
  new Set(validated.map((unit) => unit.metadata.id)),
);
validateInterviewQuestions(
  interviewQuestions,
  knownLessonIds,
  knownGlossaryIds,
);

export type CareerUnitRecord = {
  metadata: CareerUnitMeta;
  Content: ComponentType;
};

export const careerUnits: readonly CareerUnitRecord[] = validated.map(
  (unit) => ({
    metadata: unit.metadata,
    Content: contentById.get(unit.metadata.id)!,
  }),
);

const unitBySlug = new Map(
  careerUnits.map((unit) => [unit.metadata.slug, unit]),
);

export function getCareerUnitBySlug(slug: string) {
  return unitBySlug.get(slug);
}

export function getAdjacentCareerUnits(unitId: string) {
  const index = careerUnits.findIndex((unit) => unit.metadata.id === unitId);
  return {
    previous: index > 0 ? careerUnits[index - 1] : undefined,
    next:
      index >= 0 && index < careerUnits.length - 1
        ? careerUnits[index + 1]
        : undefined,
  };
}

export const careerStats = {
  units: careerUnits.length,
  prompts: careerStoryPrompts.length,
  questions: interviewQuestions.length,
  estimatedMinutes: careerUnits.reduce(
    (total, unit) => total + unit.metadata.estimatedMinutes,
    0,
  ),
};
