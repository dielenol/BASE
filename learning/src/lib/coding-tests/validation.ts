import { codingTestProblemSchema, codingTestUnitMetaSchema } from "./schemas";

export type RawCodingTestEntry = {
  metadata: unknown;
  problems: unknown;
};

export function validateCodingTestEntries(
  entries: readonly RawCodingTestEntry[],
  knownLessonIds?: ReadonlySet<string>,
) {
  const parsed = entries.map((entry) => ({
    metadata: codingTestUnitMetaSchema.parse(entry.metadata),
    problems: codingTestProblemSchema.array().length(2).parse(entry.problems),
  }));
  const unitIds = new Set<string>();
  const unitSlugs = new Set<string>();
  const orders = new Set<number>();
  const problemIds = new Set<string>();
  const problemSlugs = new Set<string>();

  for (const entry of parsed) {
    if (unitIds.has(entry.metadata.id)) {
      throw new Error(`중복 coding test unit id: ${entry.metadata.id}`);
    }
    if (unitSlugs.has(entry.metadata.slug)) {
      throw new Error(`중복 coding test unit slug: ${entry.metadata.slug}`);
    }
    if (orders.has(entry.metadata.order)) {
      throw new Error(`중복 coding test unit order: ${entry.metadata.order}`);
    }
    unitIds.add(entry.metadata.id);
    unitSlugs.add(entry.metadata.slug);
    orders.add(entry.metadata.order);

    for (const problem of entry.problems) {
      if (problemIds.has(problem.id)) {
        throw new Error(`중복 coding test problem id: ${problem.id}`);
      }
      if (problemSlugs.has(problem.slug)) {
        throw new Error(`중복 coding test problem slug: ${problem.slug}`);
      }
      problemIds.add(problem.id);
      problemSlugs.add(problem.slug);
    }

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

  for (const entry of parsed) {
    for (const prerequisite of entry.metadata.prerequisites) {
      if (!unitIds.has(prerequisite)) {
        throw new Error(
          `${entry.metadata.id}의 선수 coding test unit ${prerequisite}가 존재하지 않습니다.`,
        );
      }
      if (prerequisite === entry.metadata.id) {
        throw new Error(
          `${entry.metadata.id}는 자신을 선수 unit으로 가질 수 없습니다.`,
        );
      }
    }
  }

  const byId = new Map(parsed.map((entry) => [entry.metadata.id, entry]));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string) {
    if (visiting.has(id)) {
      throw new Error(`coding test 선수 unit 순환 참조: ${id}`);
    }
    if (visited.has(id)) return;

    visiting.add(id);
    for (const prerequisite of byId.get(id)?.metadata.prerequisites ?? []) {
      visit(prerequisite);
    }
    visiting.delete(id);
    visited.add(id);
  }

  for (const id of unitIds) visit(id);

  const sorted = parsed.toSorted((a, b) => a.metadata.order - b.metadata.order);
  for (const [index, entry] of sorted.entries()) {
    const expectedOrder = index + 1;
    if (entry.metadata.order !== expectedOrder) {
      throw new Error(
        `coding test unit order는 1부터 연속이어야 합니다. ${entry.metadata.id}: ${entry.metadata.order}`,
      );
    }
  }

  return sorted;
}
