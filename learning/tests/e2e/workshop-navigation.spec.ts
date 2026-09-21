import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openRoadmapRequirement } from "./roadmap-navigation";

test("guided activity opens teaching steps and returns to the correct curriculum evidence", async ({
  page,
}) => {
  await openRoadmapRequirement(page, "frontend-career", "requirement-fe-browser-platform");
  const activity = page.locator("#requirement-fe-browser-platform");
  await activity
    .getByRole("link", { name: "개념·예시·단계별 실습 가이드 열기" })
    .click();
  await expect(page).toHaveURL(
    /\/learning\/workshops\/guided-activity-browser-platform$/,
    { timeout: 15_000 },
  );
  await expect(
    page.getByRole("heading", { name: "먼저 이해하기", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "준비와 실행 위치", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "직접 바꾸기와 검증", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Frontend Career · 이 활동에 실습 증거 저장" })
    .click();
  await expect(page).toHaveURL(
    /route=frontend-career&stage=c1-frontend-core#requirement-fe-browser-platform$/,
  );
  await expect(page.locator("#requirement-fe-browser-platform")).toBeVisible();
});

test("lessons and coding track expose their executable workshop before completion", async ({
  page,
}) => {
  await page.goto("/learning/learn/closure-prototype-and-modules");
  await page
    .getByRole("link", {
      name: "이번 주 필수 과제 · 처음부터 따라 하기",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/\/learning\/workshops\/week-03$/);
  await expect(
    page.getByRole("region", { name: "실습 후 기록" }),
  ).toBeVisible();
  await page.goto("/learning/coding-tests");
  await page
    .getByRole("link", {
      name: "풀이 폴더 만들기 · 20문제 실행과 테스트 방법",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/\/learning\/workshops\/coding-practice$/);
  await expect(
    page.getByText("vitest.practice.config.ts", { exact: false }).first(),
  ).toBeVisible();
});

test("unknown workshop renders not-found content and prevents indexing", async ({
  page,
}) => {
  await page.goto("/learning/workshops/unknown-workshop");
  // App Router may have already streamed a 200 shell; notFound then renders
  // its error boundary and adds noindex (installed Next not-found docs).
  await expect(
    page.getByRole("heading", { name: "학습 페이지를 찾을 수 없습니다", exact: true }),
  ).toBeVisible();
  await expect(page.locator("main")).toHaveCount(1);
  await expect(
    page.locator('meta[name="robots"][content="noindex"]').first(),
  ).toBeAttached();
  await expect(page.getByRole("region", { name: "실습 후 기록" })).toHaveCount(
    0,
  );
});

for (const slug of ["week-05", "week-08", "guided-activity-applied-ai"]) {
  test(`${slug} workshop keeps code, tables and navigation usable on mobile`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/learning/workshops/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.getByRole("region", { name: "실습 후 기록" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.filter((issue) =>
        ["serious", "critical"].includes(issue.impact ?? ""),
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
}
