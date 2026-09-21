import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { resetLearningTestProfile } from "./test-database";
import { openRoadmapRequirement } from "./roadmap-navigation";

test("mock evidence keeps failed attempts separate from passing the practice gate", async ({ page }) => {
  test.setTimeout(90_000);
  await resetLearningTestProfile();
  await page.goto("/learning/workshops/guided-activity-company-interview-pack");
  await expect(page.getByRole("heading", { name: "회사별 면접·HR 준비 패키지", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "직접 작성할 빈 양식 — 회사 별칭별로 하나씩", exact: true })).toBeVisible();
  await page.goto("/learning/workshops/guided-activity-mock-interview");
  await expect(page.getByRole("heading", { name: "실행 전에 고정할 기준과 앱 기록", exact: true })).toBeVisible();
  await openRoadmapRequirement(page, "frontend-career", "requirement-fe-mock-interview");
  const requirement = page.locator("#requirement-fe-mock-interview");
  await requirement.scrollIntoViewIfNeeded();

  async function recordAttempt(key: string, communication: number) {
    const panel = requirement.locator("details");
    if (!(await panel.evaluate((element) => element.hasAttribute("open")))) await panel.locator("summary").click();
    await requirement.getByLabel("비식별 증거 요약").fill(`가상 브라우저 회귀 검사 ${key}: 질문별 근거와 설명의 공백을 확인하고 다음 실행의 개선 항목을 기록했습니다. 실제 면접 성과가 아닙니다.`);
    await requirement.getByLabel("사전 기준 문서 링크").fill("https://example.com/test-protocol");
    await requirement.getByLabel("시도 식별자").fill(key);
    await requirement.getByLabel("시험 종료까지 걸린 시간 (분)").fill("40");
    for (const name of ["정확성", "근거", "대안"]) await requirement.getByLabel(`${name} 최저점 (0~2)`).fill("2");
    await requirement.getByLabel("전달 최저점 (0~2)").fill(String(communication));
    for (const name of ["기술", "행동", "설계", "라이브 코딩"]) await requirement.getByRole("checkbox", { name, exact: true }).check();
    for (const depth of [1, 2, 3]) await requirement.getByRole("checkbox", { name: new RegExp(`^D${depth}\\s`) }).check();
    await requirement.getByRole("checkbox", { name: /자기검증 루브릭/ }).check();
    await requirement.getByRole("button", { name: "증거 시도 저장" }).click();
    await expect(requirement.getByText(/자기검증 증거를 저장했습니다\./)).toBeVisible();
    await page.reload();
  }

  await recordAttempt("browser-first", 0);
  await recordAttempt("browser-second", 0);
  await expect(requirement.getByText("증거 충족", { exact: true })).toHaveCount(0);
  await recordAttempt("browser-third", 2);
  await expect(requirement.getByText("증거 충족", { exact: true })).toBeVisible();
  const panel = requirement.locator("details");
  if (!(await panel.evaluate((element) => element.hasAttribute("open")))) await panel.locator("summary").click();
  await expect(requirement.getByText("연습 기준 미통과 (자기보고)", { exact: true })).toHaveCount(2);
  await expect(requirement.getByText("연습 기준 통과 (자기보고)", { exact: true })).toHaveCount(1);
});

for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
  test(`${profile}: assessment controls remain readable and operable`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold contexts run once per screen");
    const context = await browser.newContext({ ...devices[profile], baseURL });
    const page = await context.newPage();
    try {
      await resetLearningTestProfile();
      await openRoadmapRequirement(page, "frontend-career", "requirement-fe-mock-interview");
      const requirement = page.locator("#requirement-fe-mock-interview");
      await requirement.locator("summary").click();
      await requirement.getByLabel("비식별 증거 요약").fill("Fold 화면 검사를 위한 가상 초안입니다. 실제 면접·채용 성과가 아니며 평가 입력과 기존 증거 삭제 버튼의 가독성을 확인합니다.");
      await requirement.getByRole("button", { name: "증거 시도 저장" }).click();
      await expect(requirement.getByRole("button", { name: "이 증거 삭제 (복구할 수 없음)" })).toBeVisible();
      const fields = requirement.getByRole("group", { name: "연습 평가 기록 (자기보고)", exact: true });
      await fields.getByLabel("사전 기준 문서 링크").fill("https://example.com/fold-protocol");
      await fields.getByLabel("시도 식별자").fill("fold-practice");
      await fields.getByRole("checkbox", { name: "기술", exact: true }).check();
      await expect(fields.getByRole("checkbox", { name: "기술", exact: true })).toBeChecked();
      await fields.getByLabel("정확성 최저점 (0~2)").focus();
      await expect(fields.getByLabel("정확성 최저점 (0~2)")).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      const result = await new AxeBuilder({ page }).include("#requirement-fe-mock-interview").analyze();
      expect(result.violations.filter((issue) => ["serious", "critical"].includes(issue.impact ?? ""))).toEqual([]);
      await fields.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("assessment-fold.png") });
      await page.evaluate(() => localStorage.setItem("theme", "dark"));
      await page.reload();
      await expect(page.locator("html")).toHaveClass(/dark/);
      // A streamed replacement can briefly contain the same card twice before
      // React swaps the completed boundary into the document.
      await expect(requirement).toHaveCount(1);
      await requirement.locator("summary").click();
      await expect(requirement.getByRole("button", { name: "이 증거 삭제 (복구할 수 없음)" })).toBeVisible();
      const darkResult = await new AxeBuilder({ page }).include("#requirement-fe-mock-interview").analyze();
      expect(darkResult.violations.filter((issue) => ["serious", "critical"].includes(issue.impact ?? ""))).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
