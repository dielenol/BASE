import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { interviewQuestions } from "@learning/lib/career/question-index";
import { careerStoryPrompts } from "@learning/lib/career/story-prompts";
import {
  validateCareerStoryPrompts,
  validateCareerUnits,
  validateInterviewQuestions,
} from "@learning/lib/career/validation";
import { glossaryEntries } from "@learning/lib/content/glossary";

const careerDirectory = path.join(process.cwd(), "content/career");
const curriculumDirectory = path.join(process.cwd(), "content/curriculum");

const glossaryIds = new Set(glossaryEntries.map((entry) => entry.id));

/** registry는 MDX를 import하므로 테스트에서는 파일에서 직접 id를 읽는다. */
async function readLessonIds() {
  const fileNames = (await readdir(curriculumDirectory)).filter((fileName) =>
    fileName.endsWith(".mdx"),
  );
  const sources = await Promise.all(
    fileNames.map((fileName) =>
      readFile(path.join(curriculumDirectory, fileName), "utf8"),
    ),
  );

  return new Set(
    sources.flatMap(
      (source) => source.match(/id: "(lesson-[a-z0-9-]+)"/)?.slice(1) ?? [],
    ),
  );
}

const lessonIds = await readLessonIds();

async function readCareerUnits() {
  const fileNames = (await readdir(careerDirectory))
    .filter((fileName) => fileName.endsWith(".mdx"))
    .sort();

  return Promise.all(
    fileNames.map(async (fileName) => ({
      fileName,
      source: await readFile(path.join(careerDirectory, fileName), "utf8"),
    })),
  );
}

const baseUnit = {
  id: "career-unit-test",
  slug: "test-unit",
  order: 1,
  kind: "protocol",
  title: "테스트 단원",
  summary: "검증 테스트에서 사용하는 충분히 긴 요약 문장입니다.",
  estimatedMinutes: 60,
  relatedLessonIds: ["lesson-web-request-response"],
  outcomes: ["첫 번째 목표", "두 번째 목표"],
  tags: ["career"],
  resources: [{ title: "MDN", url: "https://developer.mozilla.org" }],
};

describe("career track content", () => {
  it("keeps every unit on the same teaching structure", async () => {
    const units = await readCareerUnits();

    expect(units).toHaveLength(5);
    for (const { fileName, source } of units) {
      expect(source, `${fileName}: problem statement`).toContain(
        "## 이 단원이 푸는 문제",
      );
      expect(source, `${fileName}: activity legend`).toContain(
        "<ActivityLegend />",
      );
      expect(source, `${fileName}: self check`).toContain("<PracticeChecklist");
      expect(source, `${fileName}: reading guide`).toMatch(
        /^## 공식 자료 읽기 가이드$/m,
      );

      const guide = source.split("## 공식 자료 읽기 가이드")[1] ?? "";
      const resourceCount =
        source
          .match(/\n {2}resources: \[[\s\S]*?\n {2}\],/)?.[0]
          .match(/\burl:/g)?.length ?? 0;
      expect(
        guide.match(/^\d+\. /gm)?.length ?? 0,
        `${fileName}: one reading pointer per resource`,
      ).toBe(resourceCount);
    }
  });

  it("rejects a unit whose related lesson does not exist", () => {
    expect(() =>
      validateCareerUnits(
        [{ metadata: { ...baseUnit, relatedLessonIds: ["lesson-nope"] } }],
        lessonIds,
      ),
    ).toThrow("존재하지 않습니다");
  });

  it("rejects duplicate unit ids and non-sequential order", () => {
    expect(() =>
      validateCareerUnits(
        [
          { metadata: baseUnit },
          { metadata: { ...baseUnit, slug: "other", order: 2 } },
        ],
        lessonIds,
      ),
    ).toThrow("중복 career unit id");

    expect(() =>
      validateCareerUnits([{ metadata: { ...baseUnit, order: 3 } }], lessonIds),
    ).toThrow("1부터 연속");
  });
});

describe("career story prompts", () => {
  it("binds every prompt to a registered unit", () => {
    expect(careerStoryPrompts.length).toBeGreaterThanOrEqual(6);
    expect(() =>
      validateCareerStoryPrompts(
        careerStoryPrompts,
        new Set(["career-unit-evidence-bank"]),
      ),
    ).not.toThrow();
  });

  it("rejects a prompt pointing at a missing unit", () => {
    expect(() =>
      validateCareerStoryPrompts(
        careerStoryPrompts,
        new Set(["career-unit-x"]),
      ),
    ).toThrow("존재하지 않습니다");
  });

  it("keeps prompt ids unique", () => {
    const ids = careerStoryPrompts.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("interview question index", () => {
  it("links every question to a real lesson and real glossary terms", () => {
    expect(() =>
      validateInterviewQuestions(interviewQuestions, lessonIds, glossaryIds),
    ).not.toThrow();
  });

  it("rejects a question whose glossary term is missing", () => {
    const broken = [
      { ...interviewQuestions[0]!, glossaryIds: ["not-a-real-term"] },
    ];
    expect(() =>
      validateInterviewQuestions(broken, lessonIds, glossaryIds),
    ).toThrow("용어집에 없습니다");
  });

  it("rejects a question whose lesson is missing", () => {
    const broken = [{ ...interviewQuestions[0]!, lessonId: "lesson-nope" }];
    expect(() =>
      validateInterviewQuestions(broken, lessonIds, glossaryIds),
    ).toThrow("존재하지 않습니다");
  });

  it("covers the curriculum broadly instead of clustering in one area", () => {
    const areas = new Set(interviewQuestions.map((entry) => entry.area));
    expect(areas.size).toBeGreaterThanOrEqual(8);
    expect(areas.has("system-design")).toBe(true);

    const lessonsCovered = new Set(
      interviewQuestions.map((entry) => entry.lessonId),
    );
    expect(lessonsCovered.size).toBeGreaterThanOrEqual(15);
  });

  it("gives every question a follow-up so recall goes past the first answer", () => {
    for (const entry of interviewQuestions) {
      expect(entry.followUp.length, `${entry.id}: follow-up`).toBeGreaterThan(
        10,
      );
      expect(entry.mustCover.length, `${entry.id}: criteria`).toBeGreaterThan(
        1,
      );
    }
  });
});
