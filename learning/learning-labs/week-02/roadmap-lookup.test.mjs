import test from "node:test";
import assert from "node:assert/strict";
import { buildLessonLookup, findLesson } from "./roadmap-lookup.mjs";
test("Map으로 id를 바로 조회하고 없는 id는 null", () => {
  const lookup = buildLessonLookup([
    { id: "w1", title: "요청" },
    { id: "w2", title: "레이아웃" },
  ]);
  assert.equal(findLesson(lookup, "w2").title, "레이아웃");
  assert.equal(findLesson(lookup, "none"), null);
});
