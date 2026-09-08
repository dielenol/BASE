export function buildLessonLookup(lessons) {
  return new Map(lessons.map((lesson) => [lesson.id, lesson]));
}
export function findLesson(lookup, id) {
  return lookup.get(id) ?? null;
}
