import { careerUnitMetaSchema } from "./schemas";
import type { CareerStoryPrompt, InterviewQuestion } from "./schemas";

export type RawCareerUnit = { metadata: unknown };

export function validateCareerUnits(
  entries: readonly RawCareerUnit[],
  knownLessonIds?: ReadonlySet<string>,
) {
  const parsed = entries.map((entry) => ({
    metadata: careerUnitMetaSchema.parse(entry.metadata),
  }));

  const ids = new Set<string>();
  const slugs = new Set<string>();
  const orders = new Set<number>();

  for (const entry of parsed) {
    if (ids.has(entry.metadata.id)) {
      throw new Error(`중복 career unit id: ${entry.metadata.id}`);
    }
    if (slugs.has(entry.metadata.slug)) {
      throw new Error(`중복 career unit slug: ${entry.metadata.slug}`);
    }
    if (orders.has(entry.metadata.order)) {
      throw new Error(`중복 career unit order: ${entry.metadata.order}`);
    }
    ids.add(entry.metadata.id);
    slugs.add(entry.metadata.slug);
    orders.add(entry.metadata.order);

    if (knownLessonIds) {
      for (const lessonId of entry.metadata.relatedLessonIds) {
        if (!knownLessonIds.has(lessonId)) {
          throw new Error(
            `${entry.metadata.id}의 관련 lesson ${lessonId}가 존재하지 않습니다.`,
          );
        }
      }
    }
  }

  const sorted = parsed.toSorted((a, b) => a.metadata.order - b.metadata.order);
  for (const [index, entry] of sorted.entries()) {
    if (entry.metadata.order !== index + 1) {
      throw new Error(
        `career unit order는 1부터 연속이어야 합니다. ${entry.metadata.id}: ${entry.metadata.order}`,
      );
    }
  }

  return sorted;
}

export function validateCareerStoryPrompts(
  prompts: readonly CareerStoryPrompt[],
  knownUnitIds: ReadonlySet<string>,
) {
  const ids = new Set<string>();

  for (const entry of prompts) {
    if (ids.has(entry.id)) {
      throw new Error(`중복 career story prompt id: ${entry.id}`);
    }
    if (!knownUnitIds.has(entry.unitId)) {
      throw new Error(
        `${entry.id}의 career unit ${entry.unitId}가 존재하지 않습니다.`,
      );
    }
    ids.add(entry.id);
  }

  if (ids.size === 0) {
    throw new Error("career story prompt가 하나도 없습니다.");
  }

  return prompts;
}

export function validateInterviewQuestions(
  questions: readonly InterviewQuestion[],
  knownLessonIds: ReadonlySet<string>,
  knownGlossaryIds: ReadonlySet<string>,
) {
  const ids = new Set<string>();
  const areas = new Set<InterviewQuestion["area"]>();

  for (const entry of questions) {
    if (ids.has(entry.id)) {
      throw new Error(`중복 interview question id: ${entry.id}`);
    }
    if (!knownLessonIds.has(entry.lessonId)) {
      throw new Error(
        `${entry.id}의 lesson ${entry.lessonId}가 존재하지 않습니다.`,
      );
    }
    for (const glossaryId of entry.glossaryIds) {
      if (!knownGlossaryIds.has(glossaryId)) {
        throw new Error(
          `${entry.id}의 용어 ${glossaryId}가 용어집에 없습니다.`,
        );
      }
    }
    ids.add(entry.id);
    areas.add(entry.area);
  }

  if (areas.size < 8) {
    throw new Error(
      `면접 질문은 최소 8개 영역을 다뤄야 합니다. 현재 ${areas.size}개.`,
    );
  }

  return questions;
}
