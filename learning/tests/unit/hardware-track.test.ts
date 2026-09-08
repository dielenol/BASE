import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  hardwareGlossaryCategories,
  hardwareGlossaryEntries,
} from "@learning/lib/hardware/glossary";
import {
  validateHardwareGlossaryCoverage,
  validateHardwareUnits,
} from "@learning/lib/hardware/validation";

const hardwareDirectory = path.join(process.cwd(), "content/hardware");

/** registry는 MDX를 import하므로 테스트에서는 파일 원본을 직접 읽는다. */
async function readHardwareUnits() {
  const fileNames = (await readdir(hardwareDirectory))
    .filter((fileName) => fileName.endsWith(".mdx"))
    .sort();

  return Promise.all(
    fileNames.map(async (fileName) => ({
      fileName,
      source: await readFile(path.join(hardwareDirectory, fileName), "utf8"),
    })),
  );
}

const units = await readHardwareUnits();

function declaredGlossaryIds(source: string) {
  const block =
    source.match(/\n {2}glossaryIds: \[[\s\S]*?\n {2}\],/)?.[0] ?? "";
  return [...block.matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]!);
}

function resourceCount(source: string) {
  return (
    source.match(/\n {2}resources: \[[\s\S]*?\n {2}\],/)?.[0].match(/\burl:/g)
      ?.length ?? 0
  );
}

const baseUnit = {
  id: "hardware-unit-test",
  slug: "test-unit",
  order: 1,
  area: "system" as const,
  title: "테스트 단원",
  summary: "검증 테스트에서 사용하는 충분히 긴 요약 문장입니다.",
  estimatedMinutes: 60,
  prerequisites: [],
  outcomes: ["첫 번째 목표", "두 번째 목표", "세 번째 목표"],
  glossaryIds: ["clock", "bottleneck", "firmware", "isa"],
  tags: ["hardware"],
  resources: [
    { title: "Wikipedia", url: "https://en.wikipedia.org/wiki/Computer" },
    { title: "MDN", url: "https://developer.mozilla.org" },
  ],
};

describe("hardware track content", () => {
  it("ships fourteen units on the same teaching structure", () => {
    expect(units).toHaveLength(14);

    for (const { fileName, source } of units) {
      expect(source, `${fileName}: problem statement`).toContain(
        "## 이 단원이 푸는 문제",
      );
      expect(source, `${fileName}: activity legend`).toContain(
        "<ActivityLegend />",
      );
      expect(source, `${fileName}: concept summary`).toMatch(/^## 개념 요약$/m);
      expect(source, `${fileName}: guided activity`).toContain('kind="guided"');
      expect(source, `${fileName}: diagnostic activity`).toContain(
        'kind="diagnostic"',
      );
      expect(source, `${fileName}: independent activity`).toContain(
        'kind="independent"',
      );
      expect(source, `${fileName}: misconceptions`).toMatch(/^## 흔한 오해$/m);
      expect(source, `${fileName}: self check`).toContain("<PracticeChecklist");
      expect(source, `${fileName}: reveal`).toContain("<PracticeReveal");
      expect(source, `${fileName}: reading guide`).toMatch(
        /^## 공식 자료 읽기 가이드$/m,
      );
    }
  });

  it("gives every listed resource exactly one reading pointer", () => {
    for (const { fileName, source } of units) {
      const guide = source.split("## 공식 자료 읽기 가이드")[1] ?? "";
      expect(
        guide.match(/^\d+\. /gm)?.length ?? 0,
        `${fileName}: one reading pointer per resource`,
      ).toBe(resourceCount(source));
    }
  });

  it("teaches every glossary term it declares", () => {
    for (const { fileName, source } of units) {
      const declared = declaredGlossaryIds(source);
      expect(declared.length, `${fileName}: declares terms`).toBeGreaterThan(3);

      const taught = new Set(
        [...source.matchAll(/<GlossaryTerm id="([a-z0-9-]+)"/g)].map(
          (match) => match[1]!,
        ),
      );
      const untaught = declared.filter((id) => !taught.has(id));
      expect(untaught, `${fileName}: 본문에서 다루지 않은 용어`).toEqual([]);

      const knownIds = new Set(
        hardwareGlossaryEntries.map((entry) => entry.id),
      );
      const unknown = [...taught].filter((id) => !knownIds.has(id));
      expect(unknown, `${fileName}: 용어집에 없는 GlossaryTerm`).toEqual([]);
    }
  });

  it("keeps MDX prose free of unescaped braces outside code fences", () => {
    for (const { fileName, source } of units) {
      const body = source.split(/^# /m).slice(1).join("# ");
      const withoutFences = body.replace(/```[\s\S]*?```/g, "");
      const withoutJsx = withoutFences
        .replace(/<(ActivityIntro|PracticeChecklist)[\s\S]*?\/>/g, "")
        .replace(/<\/?[A-Za-z][^>]*>/g, "");
      const offenders = [...withoutJsx.matchAll(/[^`]\{[^}]/g)].map(
        (match) => match[0],
      );
      expect(offenders, `${fileName}: MDX가 해석할 중괄호`).toEqual([]);
    }
  });
});

describe("hardware unit validation", () => {
  it("rejects a unit whose glossary term is missing", () => {
    expect(() =>
      validateHardwareUnits(
        [
          {
            metadata: {
              ...baseUnit,
              glossaryIds: ["clock", "nope", "isa", "firmware"],
            },
          },
        ],
        new Set(hardwareGlossaryEntries.map((entry) => entry.id)),
      ),
    ).toThrow("하드웨어 용어집에 없습니다");
  });

  it("rejects duplicate ids and non-sequential order", () => {
    expect(() =>
      validateHardwareUnits([
        { metadata: baseUnit },
        { metadata: { ...baseUnit, slug: "other", order: 2 } },
      ]),
    ).toThrow("중복 hardware unit id");

    expect(() =>
      validateHardwareUnits([{ metadata: { ...baseUnit, order: 3 } }]),
    ).toThrow("1부터 연속");
  });

  it("rejects a prerequisite that comes later in the track", () => {
    expect(() =>
      validateHardwareUnits([
        {
          metadata: {
            ...baseUnit,
            prerequisites: ["hardware-unit-later"],
          },
        },
        {
          metadata: {
            ...baseUnit,
            id: "hardware-unit-later",
            slug: "later",
            order: 2,
            prerequisites: [],
          },
        },
      ]),
    ).toThrow("더 앞 order여야 합니다");
  });
});

describe("hardware glossary", () => {
  it("covers every category with unique, fully written entries", () => {
    const ids = hardwareGlossaryEntries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(hardwareGlossaryEntries.length).toBeGreaterThanOrEqual(200);

    const categories = new Set(
      hardwareGlossaryEntries.map((entry) => entry.category),
    );
    expect(categories.size).toBe(hardwareGlossaryCategories.length);

    for (const entry of hardwareGlossaryEntries) {
      expect(
        entry.definition.length,
        `${entry.id}: definition`,
      ).toBeGreaterThan(40);
      expect(
        entry.whyItMatters.length,
        `${entry.id}: whyItMatters`,
      ).toBeGreaterThan(40);
      expect(entry.lookFor.length, `${entry.id}: lookFor`).toBeGreaterThan(30);
      expect(entry.aliases.length, `${entry.id}: aliases`).toBeGreaterThan(0);
      expect(entry.related.length, `${entry.id}: related`).toBeGreaterThan(1);
      expect(entry.sources.length, `${entry.id}: sources`).toBeGreaterThan(0);
    }
  });

  it("rejects a dangling related reference", () => {
    expect(() =>
      validateHardwareGlossaryCoverage(
        [{ id: "clock", related: ["not-a-real-term"] }],
        [{ metadata: { ...baseUnit, glossaryIds: ["clock"] } }],
      ),
    ).toThrow("용어집에 없습니다");
  });

  it("rejects a term no unit claims", () => {
    expect(() =>
      validateHardwareGlossaryCoverage(
        [
          { id: "clock", related: ["bottleneck"] },
          { id: "bottleneck", related: ["clock"] },
        ],
        [{ metadata: { ...baseUnit, glossaryIds: ["clock"] } }],
      ),
    ).toThrow("연결되지 않은 하드웨어 용어");
  });
});
