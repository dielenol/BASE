import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";

test("a lesson plans a Life OS task and recorded study time appears in Today", async ({ page }) => {
  await page.goto("/today");
  // Card uses an explicit accessible name; HTML divs are selected by that stable boundary.
  const card = page.locator('[aria-label="학습 요약"]');
  await expect(card).toContainText("주간 목표");
  const beforeMinutes = Number((await card.innerText()).match(/(\d+)분/)?.[1]);
  expect(Number.isFinite(beforeMinutes)).toBe(true);
  await page.goto("/learning/learn/semantic-html");
  const planned = page.waitForResponse((response) => response.url().endsWith("/api/learning/plan") && response.request().method() === "POST");
  await page.getByRole("button", { name: "할 일에 학습 계획 추가", exact: true }).click();
  const response = await planned;
  expect([200, 201]).toContain(response.status());
  const { taskId } = await response.json();
  await expect(page.getByRole("status").filter({ hasText: /학습 계획|같은 날짜 계획/ })).toBeVisible();
  await page.getByRole("link", { name: "할 일 확인", exact: true }).click();
  await expect(page.getByText("시맨틱 HTML과 접근 가능한 문서 학습", { exact: true }).first()).toBeVisible();
  const taskResponse = await page.request.get(`/api/v1/tasks/${taskId}`);
  expect(taskResponse.ok()).toBe(true);

  await page.goto("/learning");
  await page.getByLabel("학습 시간", { exact: true }).fill("17");
  await page.getByLabel("한 줄 기록").fill("Life OS Today 연결 브라우저 검증");
  await page.getByRole("button", { name: "학습 시간 기록", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /기록/ })).toBeVisible();
  await page.goto("/today");
  await expect(page.locator('[aria-label="학습 요약"]')).toContainText(`${beforeMinutes + 17}분`);
  await page.goto("/review");
  await expect(page.locator('[aria-label="학습 요약"]')).toContainText(`${beforeMinutes + 17}분`);
});

test("learning mutation rejects a foreign origin in the same Life OS session", async ({ request }) => {
  const response = await request.post("/api/learning/plan", { headers: { origin: "https://unrelated.invalid" }, data: { lessonSlug: "semantic-html", plannedOn: "2099-01-01", durationMinutes: 40 } });
  expect(response.status()).toBe(401);
});

for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
  test(`${profile}: learning navigation and prose fit in light and dark themes`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold contexts already cover both screens once");
    const context = await browser.newContext({ ...devices[profile], baseURL });
    const page = await context.newPage();
    try {
      for (const theme of ["light", "dark"] as const) {
        // One init script per context would otherwise compete with the previous theme.
        await page.goto("/learning");
        await page.evaluate((value) => localStorage.setItem("theme", value), theme);
        await page.goto("/learning/workshops/week-05");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(1);
        if (profile.includes("Cover")) await page.getByRole("button", { name: "학습 메뉴", exact: true }).click();
        await expect(page.getByRole("navigation", { name: "학습 메뉴" }).getByRole("link", { name: "커리큘럼", exact: true })).toBeVisible();
        const result = await new AxeBuilder({ page }).analyze();
        expect(result.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);
      }
    } finally { await context.close(); }
  });
}
