import { access, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = process.cwd();
const workshopDirectory = path.join(root, "content", "workshops");
const codingLabDirectory = path.join(root, "learning-labs", "coding");

async function source(relativePath: string) {
  return readFile(path.join(root, relativePath), "utf8");
}

describe("Week 1~5 workshop learning contract", () => {
  it("provides five metadata-backed workshops with the full learner flow", async () => {
    for (let week = 1; week <= 5; week += 1) {
      const file = path.join(workshopDirectory, `week-0${week}.mdx`);
      const content = await readFile(file, "utf8");
      expect(content).toContain(`id: "week-0${week}"`);
      for (const heading of [
        "## 목적과 개념",
        "## 준비와 시작 위치",
        "## 순서",
        "## 실패와 복구",
        "## 완료 증거",
      ]) {
        expect(content, file).toContain(heading);
      }
    }
  });

  it("connects reviewed Week 2~5 lessons to an executable lab or workshop", async () => {
    const responsive = await source(
      "content/curriculum/week-02-01-responsive-layout.mdx",
    );
    const complexity = await source(
      "content/curriculum/week-02-02-accessibility-complexity.mdx",
    );
    const closure = await source(
      "content/curriculum/week-03-02-closure-prototype-modules.mdx",
    );
    const retry = await source(
      "content/curriculum/week-04-02-errors-unit-testing.mdx",
    );
    const schemas = await source(
      "content/curriculum/week-05-02-generics-runtime-validation.mdx",
    );

    expect(responsive).toContain("learning-labs/week-02/ax-layout-lab.html");
    expect(responsive).toContain("Enter를 눌러");
    expect(complexity).toContain("learning-labs/week-02/ax-layout-lab.html");
    expect(closure).toContain(
      "node --test learning-labs/week-03/transition.test.mjs",
    );
    expect(retry).toContain(
      "pnpm exec vitest run learning-labs/week-04/retry.test.ts",
    );
    expect(schemas).toContain(
      "pnpm exec vitest run learning-labs/week-05/domain-schemas.test.ts",
    );
  });
});

describe("Life OS runtime command contract", () => {
  it("runs learning tests with the config and working directory that collect them", async () => {
    const week11 = await source("content/workshops/week-11.mdx");
    const week14 = await source("content/workshops/week-14.mdx");
    const week15 = await source("content/workshops/week-15.mdx");
    const week16 = await source("content/workshops/week-16.mdx");

    expect(week11).toContain(
      "pnpm exec playwright test learning/tests/e2e/learning-flow.spec.ts",
    );
    expect(week11).toContain(
      "pnpm --dir learning exec vitest run tests/components/error-recovery.test.tsx",
    );
    expect(week11).toContain("AUTH_DEV_EMAIL=week11-empty@life-os.local");
    expect(week11).not.toContain("AUTH_BYPASS_USER_ID=week11-empty");
    expect(week14).toContain(
      "pnpm --dir learning exec vitest run tests/unit/hint-stream.test.ts",
    );
    expect(week15).toContain(
      "pnpm --dir learning exec vitest run tests/unit/ai-contracts.test.ts",
    );
    expect(week16).toContain(
      "pnpm exec playwright test learning/tests/e2e/learning-flow.spec.ts",
    );
  });
});

describe("coding practice learning contract", () => {
  it("provides a reference, blank solution, and tests for every unit", async () => {
    for (let unit = 1; unit <= 10; unit += 1) {
      const directory = path.join(
        codingLabDirectory,
        `${String(unit).padStart(2, "0")}-${
          [
            "complexity",
            "arrays-strings",
            "hash-prefix",
            "stack-queue",
            "sorting-search",
            "two-pointers",
            "backtracking",
            "graph-search",
            "heap-greedy",
            "dynamic-programming",
          ][unit - 1]
        }`,
      );
      for (const filename of [
        "reference.ts",
        "reference.test.ts",
        "solution.ts",
        "solution.practice.ts",
      ]) {
        await expect(
          access(path.join(directory, filename)),
        ).resolves.toBeUndefined();
      }
    }
  });

  it("links every coding unit to its runnable directory and keeps key ambiguity fixes", async () => {
    const names = [
      "01-complexity-problem-solving.mdx",
      "02-arrays-strings-simulation.mdx",
      "03-hash-prefix-sum.mdx",
      "04-stack-queue.mdx",
      "05-sorting-binary-search.mdx",
      "06-two-pointers-window.mdx",
      "07-recursion-backtracking.mdx",
      "08-graph-search.mdx",
      "09-heap-greedy.mdx",
      "10-dynamic-programming.mdx",
    ];
    for (const name of names) {
      expect(
        await source(path.join("content", "coding-tests", name)),
      ).toContain("## 실행 작업장과 완료 증거");
    }
    expect(
      await source("content/coding-tests/06-two-pointers-window.mdx"),
    ).toContain("[2, 2], target=4는 0");
    expect(await source("content/coding-tests/09-heap-greedy.mdx")).toContain(
      "## Min heap을 손으로 추적하기",
    );
  });
});

describe("guided technical activity learning contract", () => {
  const activities = [
    ["backend-api", ["server.mjs", "integration.test.mjs", "openapi.yaml"]],
    [
      "data-reliability",
      [
        "docker-compose.yml",
        "README.md",
        "sql/00-schema.sql",
        "migrations/001_add_external_ref.up.sql",
      ],
    ],
    [
      "system-design-failure-test",
      ["server.mjs", "load-test.mjs", "server.test.mjs"],
    ],
    ["os-runtime-network", ["runtime-observer.mjs"]],
    [
      "backend-protocol-auth",
      ["auth-server.mjs", "auth.test.mjs", "openapi.yaml"],
    ],
    [
      "cache-queue-data-operations",
      ["docker-compose.yml", "scripts/queue-drill.mjs", "README.md"],
    ],
    ["cloud-iac", ["main.tf", "variables.tf", "versions.tf", "README.md"]],
    [
      "web-language-tool",
      ["src/inspect-url.ts", "test/inspect-url.test.ts", "package.json"],
    ],
  ] as const;

  it("keeps technical guides linked to their actual starting files", async () => {
    for (const [slug, files] of activities) {
      const content = await source(
        `content/workshops/guided-activity-${slug}.mdx`,
      );
      // Metadata and all required IDs are compiled by validate-workshops.
      // Here the contract is the real starting path, not a particular heading.
      expect(content).toContain(`learning-labs/guided/${slug}`);
      for (const file of files)
        await expect(
          access(path.join(root, "learning-labs", "guided", slug, file)),
        ).resolves.toBeUndefined();
    }
  });

  it("makes unfinished coding solutions opt-in instead of hiding their assertions", async () => {
    const config = await source("vitest.practice.config.ts");
    expect(config).toContain("solution.practice.ts");
    expect(await source("content/workshops/coding-practice.mdx")).toContain(
      "--config vitest.practice.config.ts",
    );
  });
});

describe("Week 1~5 assignment coverage", () => {
  it("teaches each assignment's complete acceptance boundary in its workshop and lab", async () => {
    const required = {
      "week-01": ["landing-audit.html", "Shift+Tab", "390px", "Content-Type"],
      "week-02": ["320/768/1440", "200%", "roadmap-lookup.mjs", "상태"],
      "week-03": ["changes_requested", "unknown", "공개 API"],
      "week-04": ["RangeError", "task 3, sleep 2", "마지막 error"],
      "week-05": [
        "LessonMeta",
        "AssignmentSpec",
        "SubmissionInput",
        "시스템 오류",
      ],
    } as const;
    for (const [week, terms] of Object.entries(required)) {
      const content = await source(`content/workshops/${week}.mdx`);
      for (const term of terms) expect(content, week).toContain(term);
    }
  });
});
