import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

const curriculumDirectory = path.join(process.cwd(), "learning/content/curriculum");
const advancedLessons = readdirSync(curriculumDirectory)
  .filter((fileName) => /^week-(?:0[2-9]|1[0-6])-\d{2}-.+\.mdx$/.test(fileName))
  .sort()
  .map((fileName) => {
    const source = readFileSync(
      path.join(curriculumDirectory, fileName),
      "utf8",
    );
    const slug = source.match(/slug:\s*["']([^"']+)["']/)?.[1];
    const title = source.match(/title:\s*["']([^"']+)["']/)?.[1];

    if (!slug || !title) {
      throw new Error(
        `${fileName}에서 lesson slug 또는 title을 읽지 못했습니다.`,
      );
    }

    return { fileName, slug, title };
  });

test("Week 2~16 route inventory contains every advanced lesson", () => {
  expect(advancedLessons).toHaveLength(30);
});

for (const lesson of advancedLessons) {
  test(`${lesson.fileName} renders the complete learning flow`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(`/learning/learn/${lesson.slug}`);

    expect(response?.ok(), `${lesson.slug}: route response`).toBe(true);
    await expect(
      page.getByRole("heading", { name: lesson.title, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "이 레슨의 활동 이름" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^따라 하기:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^진단 연습:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^독립 실습:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "용어 검색하기" }).last(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "실습 후 예시 보기" }),
    ).toHaveCount(2);
    expect(await page.getByRole("checkbox").count()).toBeGreaterThanOrEqual(6);
    expect(pageErrors, `${lesson.slug}: uncaught page errors`).toEqual([]);
  });
}
