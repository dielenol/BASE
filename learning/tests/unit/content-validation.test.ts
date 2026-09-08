import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { curriculumModules } from "@learning/lib/content/catalog";
import {
  lessonCheckRegistry,
  validateLessonChecks,
} from "@learning/lib/content/check-questions";
import { validateCurriculumEntries } from "@learning/lib/content/validation";

const baseMeta = {
  id: "lesson-test-a",
  slug: "test-a",
  track: "web",
  module: "week-01",
  order: 1,
  title: "테스트 lesson A",
  summary: "검증 테스트에서 사용하는 충분히 긴 요약 문장입니다.",
  estimatedMinutes: 30,
  prerequisites: [] as string[],
  outcomes: ["첫 번째 목표", "두 번째 목표"],
  tags: ["test"],
  resources: [{ title: "MDN", url: "https://developer.mozilla.org" }],
};

describe("curriculum registry", () => {
  it("contains the fixed v1 curriculum", () => {
    const directory = path.join(process.cwd(), "content", "curriculum");
    const filenames = readdirSync(directory).filter((file) =>
      file.endsWith(".mdx"),
    );
    const assignments = filenames.filter((file) =>
      readFileSync(path.join(directory, file), "utf8").includes(
        "export const assignment = {",
      ),
    );
    expect(curriculumModules).toHaveLength(16);
    expect(filenames).toHaveLength(32);
    expect(assignments).toHaveLength(16);

    const lessonIds = filenames.map((file) => {
      const source = readFileSync(path.join(directory, file), "utf8");
      const match = source.match(/id: "(lesson-[a-z0-9-]+)"/);
      if (!match) throw new Error(`lesson id 누락: ${file}`);
      return match[1]!;
    });
    expect(() => validateLessonChecks(lessonIds)).not.toThrow();
    expect(Object.keys(lessonCheckRegistry)).toHaveLength(32);
    expect(
      Object.values(lessonCheckRegistry).flatMap((questions) => questions),
    ).toHaveLength(64);
  });

  it("rejects duplicate permanent lesson IDs", () => {
    expect(() =>
      validateCurriculumEntries([
        { metadata: baseMeta, assignment: null },
        {
          metadata: { ...baseMeta, slug: "test-b", order: 2 },
          assignment: null,
        },
      ]),
    ).toThrow("중복 lesson id");
  });

  it("rejects circular prerequisites", () => {
    const second = {
      ...baseMeta,
      id: "lesson-test-b",
      slug: "test-b",
      order: 2,
      prerequisites: [baseMeta.id],
    };
    expect(() =>
      validateCurriculumEntries([
        {
          metadata: { ...baseMeta, prerequisites: [second.id] },
          assignment: null,
        },
        { metadata: second, assignment: null },
      ]),
    ).toThrow("순환 참조");
  });
});
