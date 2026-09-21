import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";

async function expectReadableLearning(page: Page) {
  const results = await new AxeBuilder({ page }).include(".learning-space").analyze();
  expect(results.violations.filter((item) => ["serious", "critical"].includes(item.impact ?? ""))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const theme of ["light", "dark"] as const) {
  test(`${theme}: learning headings, concepts and outcomes are distinct without changing other areas`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Fold contexts cover mobile themes");
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await page.goto("/learning/start");
    await expect(page.locator("html")).toHaveClass(new RegExp(theme));
    const rootPrimary = await page.locator("body").evaluate((element) => getComputedStyle(element).getPropertyValue("--primary"));
    const colors = await page.evaluate(() => [
      ".learning-space h1",
      '#week0-environment [data-learning-tone="concept"] h3',
      '#week0-environment-folder [data-learning-tone="success"] strong',
      '#week0-environment-folder [data-learning-tone="warning"] strong',
    ].map((selector) => getComputedStyle(document.querySelector(selector)!).color));
    expect(new Set(colors).size).toBe(4);
    await expectReadableLearning(page);
    await page.screenshot({ path: testInfo.outputPath(`learning-heading-${theme}.png`) });
    await page.locator("#week0-environment-folder").screenshot({ path: testInfo.outputPath(`learning-practice-${theme}.png`) });

    await page.goto("/learning/learn/semantic-html");
    await expectReadableLearning(page);
    const legend = page.getByRole("region", { name: "이 레슨의 활동 이름" });
    await expect(legend.getByText("개념 학습", { exact: true })).toBeVisible();
    await expect(legend.getByText("진단 연습", { exact: true })).toBeVisible();
    await legend.screenshot({ path: testInfo.outputPath(`learning-activities-${theme}.png`) });

    await page.goto("/learning");
    await expectReadableLearning(page);
    await page.getByRole("navigation", { name: "주 내비게이션", exact: true }).getByRole("link", { name: "가계", exact: true }).click();
    await expect(page).toHaveURL(/\/ledger$/);
    expect(await page.locator("main").evaluate((element) => getComputedStyle(element).getPropertyValue("--primary"))).toBe(rootPrimary);
    expect(errors).toEqual([]);
  });
}

test("learning color panels fit Fold cover and main screens in both themes", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold device contexts");
  test.setTimeout(90_000);
  const storageState = await page.context().storageState();
  for (const [profile, device] of [
    ["cover", devices["Galaxy Z Fold 7 Cover"]],
    ["main", devices["Galaxy Z Fold 7"]],
  ] as const) {
    const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
    try {
      const devicePage = await context.newPage();
      await devicePage.goto("/learning/start");
      for (const theme of ["light", "dark"] as const) {
        await devicePage.evaluate((value) => localStorage.setItem("theme", value), theme);
        await devicePage.reload();
        await expect(devicePage.locator("html")).toHaveClass(new RegExp(theme));
        await expectReadableLearning(devicePage);
        const step = devicePage.locator("#week0-environment-folder");
        await expect(step.getByText("예상 결과", { exact: true })).toBeVisible();
        await expect(step.getByText("막혔을 때", { exact: true })).toBeVisible();
        await step.screenshot({ path: testInfo.outputPath(`learning-${profile}-${theme}.png`) });
      }
    } finally {
      await context.close();
    }
  }
});
