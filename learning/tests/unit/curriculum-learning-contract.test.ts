import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { lessonCheckRegistry } from "@learning/lib/content/check-questions";

const curriculumDirectory = path.join(process.cwd(), "content/curriculum");

const READING_GUIDE_HEADING = "## 공식 자료 읽기 가이드";

async function readLessons(pattern: RegExp) {
  const fileNames = (await readdir(curriculumDirectory))
    .filter((fileName) => pattern.test(fileName))
    .sort();

  return Promise.all(
    fileNames.map(async (fileName) => ({
      fileName,
      source: await readFile(path.join(curriculumDirectory, fileName), "utf8"),
    })),
  );
}

async function readAdvancedLessons() {
  return readLessons(/^week-(?:0[2-9]|1[0-6])-\d{2}-.+\.mdx$/);
}

async function readAllLessons() {
  return readLessons(/^week-\d{2}-\d{2}-.+\.mdx$/);
}

/**
 * Blanks out fenced code block contents so heading scans ignore `## ` lines
 * inside samples. Length is preserved, so indexes map back to the source.
 */
function maskCodeFences(source: string) {
  return source.replace(/^```[\s\S]*?^```/gm, (block) =>
    block.replace(/[^\n]/g, " "),
  );
}

/** Returns the body between an `## ` heading and the next one, or null when absent. */
function sectionBody(source: string, heading: RegExp) {
  const masked = maskCodeFences(source);
  const match = masked.match(heading);
  if (match?.index === undefined) return null;

  const start = match.index + match[0].length;
  const nextHeading = masked.slice(start).search(/^## /m);
  return nextHeading === -1
    ? source.slice(start)
    : source.slice(start, start + nextHeading);
}

/** Counts `resources` entries whether Prettier expanded or collapsed the array. */
function countMetadataResources(source: string) {
  const declaration = source.search(/^ *resources: \[/m);
  if (declaration === -1) return 0;

  const open = source.indexOf("[", declaration);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "[") depth += 1;
    else if (source[index] === "]" && (depth -= 1) === 0) {
      return source.slice(open, index).match(/\burl:/g)?.length ?? 0;
    }
  }
  return 0;
}

describe("Week 2~16 learning contract", () => {
  it("keeps every lesson on the same observable learning flow", async () => {
    const lessons = await readAdvancedLessons();

    expect(lessons).toHaveLength(30);
    for (const { fileName, source } of lessons) {
      expect(source, `${fileName}: learning path`).toContain("## 학습 경로");
      expect(source, `${fileName}: activity legend`).toContain(
        "<ActivityLegend />",
      );
      expect(source, `${fileName}: concept section`).toContain("## 개념 요약");
      expect(source, `${fileName}: shared lab`).toContain("<LessonLab");
      expect(source, `${fileName}: guided activity`).toContain("guided={{");
      expect(source, `${fileName}: diagnostic activity`).toContain(
        "diagnostic={{",
      );
      expect(source, `${fileName}: independent activity`).toContain(
        "independent={{",
      );
      expect(source, `${fileName}: hidden comparison evidence`).toContain(
        "example: {",
      );
      expect(source, `${fileName}: self-check criteria`).toContain(
        "checklist: [",
      );
      const checklist = source.match(
        /checklist:\s*\[([\s\S]*?)\],\s*example:\s*\{/,
      )?.[1];
      expect(checklist, `${fileName}: checklist block`).toBeDefined();
      expect(
        checklist!.match(/^\s*["']/gm)?.length ?? 0,
        `${fileName}: concrete self-check count`,
      ).toBeGreaterThanOrEqual(6);
      expect(
        source.match(/<GlossaryTerm\s+id=["'][^"']+["']/g)?.length ?? 0,
        `${fileName}: inline glossary links`,
      ).toBeGreaterThanOrEqual(2);
      expect(
        source,
        `${fileName}: legacy ambiguous practice heading`,
      ).not.toMatch(/^## (?:최소 (?:예제|흐름|모델|구조)|실습)$/m);
    }
  });

  it("gives every lesson a concrete example and a pre-practice plan", async () => {
    const lessons = await readAdvancedLessons();

    for (const { fileName, source } of lessons) {
      const example = sectionBody(source, /^## 핵심 .+$/m);

      expect(example, `${fileName}: concrete example section`).not.toBeNull();
      expect(example, `${fileName}: example code block`).toContain("```");
      expect(source, `${fileName}: misconception section`).toMatch(
        /^## 개념에서 자주 생기는 오해$/m,
      );
      expect(source, `${fileName}: pre-practice section`).toMatch(
        /^## 실습 전 .+$/m,
      );
    }
  });

  it("keeps the activity timebox equal to the lesson estimate", async () => {
    const lessons = await readAdvancedLessons();

    for (const { fileName, source } of lessons) {
      const lessonMinutes = Number(
        source.match(
          /export const metadata = \{[\s\S]*?estimatedMinutes:\s*(\d+),/,
        )?.[1],
      );
      const pathMinutes = source.match(
        /\*\*개념 (\d+)분 → 따라 하기 (\d+)분 → 진단 연습 (\d+)분 → 독립 실습 (\d+)분\*\*/,
      );

      expect(
        pathMinutes,
        `${fileName}: four-part activity timebox`,
      ).not.toBeNull();
      expect(
        pathMinutes!.slice(1).reduce((sum, value) => sum + Number(value), 0),
        `${fileName}: activity minutes sum`,
      ).toBe(lessonMinutes);
    }
  });

  it("pairs recall with an evidence-based scenario check", async () => {
    const lessons = await readAdvancedLessons();

    for (const { fileName, source } of lessons) {
      const lessonId = source.match(/id:\s*["'](lesson-[^"']+)["']/)?.[1];
      const scenarioQuestion = lessonId
        ? lessonCheckRegistry[lessonId]?.[1]
        : undefined;

      expect(scenarioQuestion, `${fileName}: scenario question`).toBeDefined();
      expect(
        scenarioQuestion!.prompt.length,
        `${fileName}: scenario question detail`,
      ).toBeGreaterThanOrEqual(45);
      expect(
        scenarioQuestion!.explanation.length,
        `${fileName}: evidence explanation detail`,
      ).toBeGreaterThanOrEqual(40);
    }
  });

  it("separates assignment-sized work from the lesson practice", async () => {
    const lessons = await readAdvancedLessons();
    const assignmentLessons = lessons.filter(({ source }) =>
      source.includes("export const assignment = {"),
    );

    expect(assignmentLessons).toHaveLength(15);
    for (const { fileName, source } of assignmentLessons) {
      const assignmentMinutes = source.match(
        /export const assignment = \{[\s\S]*?estimatedMinutes:\s*(\d+),[\s\S]*?\};/,
      )?.[1];

      expect(
        assignmentMinutes,
        `${fileName}: assignment minutes`,
      ).toBeDefined();
      const moduleId = source.match(/module:\s*"(week-\d{2})"/)?.[1];
      expect(source, `${fileName}: full assignment workshop link`).toContain(
        `/learning/workshops/${moduleId}`,
      );
      expect(source, `${fileName}: lab assignment duration`).toContain(
        `assignmentMinutes: ${assignmentMinutes}`,
      );
    }
  });
});

describe("official resource reading guide", () => {
  it("closes every lesson with one pointer per registered resource", async () => {
    const lessons = await readAllLessons();

    expect(lessons).toHaveLength(32);
    for (const { fileName, source } of lessons) {
      const guide = sectionBody(
        source,
        new RegExp(`^${READING_GUIDE_HEADING}$`, "m"),
      );

      expect(guide, `${fileName}: reading guide section`).not.toBeNull();
      expect(
        guide!.match(/^\d+\. /gm)?.length ?? 0,
        `${fileName}: one reading pointer per resource`,
      ).toBe(countMetadataResources(source));
      const masked = maskCodeFences(source);
      expect(
        masked.slice(masked.indexOf(READING_GUIDE_HEADING)),
        `${fileName}: reading guide is the closing section`,
      ).not.toMatch(/^## (?!공식 자료 읽기 가이드)/m);
    }
  });
});
