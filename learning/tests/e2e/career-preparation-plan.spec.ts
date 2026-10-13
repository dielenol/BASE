import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { resetLearningTestProfile } from "./test-database";

test("deadline plan connects the weekly schedule to actionable guides without changing the primary route", async ({ page }) => {
  await page.goto("/learning/roadmap?route=frontend-career");
  const plan = page.getByRole("region", { name: "2027년 8월 이직을 위한 학습 계획" });
  await expect(plan.getByText("하루 2시간 · 주 14시간")).toBeVisible();
  const schedule = plan.getByRole("button", { name: /요일별 2시간 배분/ });
  await schedule.focus();
  await page.keyboard.press("Enter");
  await expect(schedule).toHaveAttribute("aria-expanded", "true");
  await expect(plan.getByRole("heading", { name: "목표일까지 준비할 결과" })).toBeVisible();
  await plan.getByRole("link", { name: "낯선 코드 실기", exact: true }).click();
  await expect(page).toHaveURL(/\/learning\/workshops\/guided-activity-frontend-codebase-interview$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("region", { name: "실습 후 기록" }).getByRole("link", { name: "Frontend Career · 이 활동에 실습 증거 저장" }).click();
  await expect(page).toHaveURL(/#requirement-fe-frontend-codebase-interview$/);
  await expect(page.getByRole("main").locator("#requirement-fe-frontend-codebase-interview")).toBeVisible();
  await page.goto("/learning/roadmap?route=fullstack-ax");
  await expect(plan).toHaveCount(0);
});

test("monthly review teaches the review and saves evidence through its own requirement", async ({ page }) => {
  test.setTimeout(90_000);
  await resetLearningTestProfile();
  await page.goto("/learning/roadmap?route=frontend-career");
  await page.getByRole("link", { name: "이번 달 준비 상태 점검" }).click();
  for (const name of ["한 달 동안 확보할 평가 기록", "월말 120분 점검 순서", "직접 작성할 월간 양식", "실패와 복구·완료 기록"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/45일 이내/)).toBeVisible();
  await page.getByRole("region", { name: "실습 후 기록" }).getByRole("link", { name: "Frontend Career · 이 활동에 실습 증거 저장" }).click();
  const requirement = page.getByRole("main").locator("#requirement-fe-monthly-career-review");
  await requirement.locator("summary").click();
  await requirement.getByLabel("비식별 증거 요약", { exact: true }).fill("브라우저 검증용 가상 월간 점검: 코테·실기는 미실행으로 구분했고 다음 주 화요일의 기준선 평가와 토요일 경력 답변 녹음을 계획했습니다. 실제 채용 성과가 아닙니다.");
  for (const depth of [1, 2]) await requirement.getByRole("checkbox", { name: new RegExp(`^D${depth}\\s`) }).check();
  await requirement.getByRole("checkbox", { name: /자기검증 루브릭/ }).check();
  await requirement.getByRole("button", { name: "증거 시도 저장", exact: true }).click();
  await expect(requirement.getByText(/자기검증 증거를 저장했습니다/)).toBeVisible();
  await page.reload();
  await expect(requirement.getByText("증거 충족", { exact: true })).toBeVisible();
  await requirement.locator("summary").click();
  await expect(requirement.getByText(/브라우저 검증용 가상 월간 점검/)).toBeVisible();
});

for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
  test(`${profile}: deadline plan wraps and all schedule links remain accessible`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Fold checks run once per screen");
    const context = await browser.newContext({ ...devices[profile], baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/learning/roadmap?route=frontend-career");
      const plan = page.locator("#career-preparation-plan");
      await plan.getByRole("button", { name: /요일별 2시간 배분/ }).click();
      await expect(plan.getByRole("link", { name: "경력·회고 학습 열기" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      const result = await new AxeBuilder({ page }).include("#career-preparation-plan").analyze();
      expect(result.violations.filter((issue) => ["serious", "critical"].includes(issue.impact ?? ""))).toEqual([]);
      await plan.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("career-plan-fold.png") });
      await plan.getByRole("link", { name: /첫 2시간 계획 세우기/ }).click();
      await expect(page.getByRole("heading", { name: "첫 120분에 순서대로 할 일", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    } finally {
      await context.close();
    }
  });
}
