import { assignmentTemplateSchema, lessonMetaSchema } from "./schemas";

type RawEntry = {
  metadata: unknown;
  assignment: unknown;
};

export function validateCurriculumEntries(entries: readonly RawEntry[]) {
  const parsed = entries.map((entry) => ({
    metadata: lessonMetaSchema.parse(entry.metadata),
    assignment:
      entry.assignment == null
        ? null
        : assignmentTemplateSchema.parse(entry.assignment),
  }));

  const ids = new Set<string>();
  const slugs = new Set<string>();
  const assignmentIds = new Set<string>();

  for (const entry of parsed) {
    if (ids.has(entry.metadata.id)) {
      throw new Error(`중복 lesson id: ${entry.metadata.id}`);
    }
    if (slugs.has(entry.metadata.slug)) {
      throw new Error(`중복 lesson slug: ${entry.metadata.slug}`);
    }
    ids.add(entry.metadata.id);
    slugs.add(entry.metadata.slug);

    if (entry.assignment) {
      if (assignmentIds.has(entry.assignment.id)) {
        throw new Error(`중복 assignment id: ${entry.assignment.id}`);
      }
      if (entry.assignment.lessonId !== entry.metadata.id) {
        throw new Error(
          `${entry.assignment.id}의 lessonId가 ${entry.metadata.id}와 다릅니다.`,
        );
      }
      assignmentIds.add(entry.assignment.id);
    }
  }

  for (const entry of parsed) {
    for (const prerequisite of entry.metadata.prerequisites) {
      if (!ids.has(prerequisite)) {
        throw new Error(
          `${entry.metadata.id}의 선수 lesson ${prerequisite}가 존재하지 않습니다.`,
        );
      }
      if (prerequisite === entry.metadata.id) {
        throw new Error(
          `${entry.metadata.id}는 자신을 선수 lesson으로 가질 수 없습니다.`,
        );
      }
    }
  }

  const byId = new Map(parsed.map((entry) => [entry.metadata.id, entry]));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string) {
    if (visiting.has(id)) {
      throw new Error(`선수 lesson 순환 참조: ${id}`);
    }
    if (visited.has(id)) return;

    visiting.add(id);
    for (const prerequisite of byId.get(id)?.metadata.prerequisites ?? []) {
      visit(prerequisite);
    }
    visiting.delete(id);
    visited.add(id);
  }

  for (const id of ids) visit(id);

  return parsed.toSorted((a, b) => a.metadata.order - b.metadata.order);
}
