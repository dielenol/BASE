import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { curriculumDefinitions } from "../../src/lib/curricula/definitions";

for (const curriculum of curriculumDefinitions) {
  test(`${curriculum.id}: an immediate stage click wins over default URL normalization`, async ({ page }) => {
    const destination = curriculum.stages.at(-1)!;
    await page.goto(`/learning/roadmap?route=${curriculum.id}`);
    // Click the server-rendered link immediately; waiting for a pinned URL
    // would hide a hydration effect that cancels an in-flight Link navigation.
    await page.getByRole("link", { name: `${destination.title} 상세 활동 보기`, exact: true }).click();
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", destination.id);
    await expect(page).toHaveURL((url) => url.searchParams.get("stage") === destination.id);
    await page.reload();
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", destination.id);
  });

  test(`${curriculum.id}: the server sends only one stage and history restores the selection`, async ({ page }) => {
    const first = curriculum.stages[0]!;
    const second = curriculum.stages[1]!;
    const response = await page.goto(`/learning/roadmap?route=${curriculum.id}&stage=${first.id}`);
    expect(response?.ok()).toBe(true);
    const html = await response!.text();
    expect([...html.matchAll(/id="requirement-[^"]+"/g)]).toHaveLength(first.requirements.length);
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveCount(1);
    await expect(page.getByRole("main").locator('[id^="requirement-"]')).toHaveCount(first.requirements.length);
    for (const stage of curriculum.stages) {
      await expect(page.getByRole("heading", { name: stage.title, exact: true })).toBeVisible();
    }
    const next = page.getByRole("link", { name: `${second.title} 상세 활동 보기`, exact: true });
    await next.focus();
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", second.id);
    await expect(page.getByRole("main").locator('[id^="requirement-"]')).toHaveCount(second.requirements.length);
    await expect(next).toHaveAttribute("aria-current", "step");
    await page.goBack();
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", first.id);
    await page.goForward();
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", second.id);
    await page.reload();
    await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", second.id);
  });
}

test("default stage is pinned and old requirement and stage bookmarks still open their content", async ({ page }) => {
  await page.goto("/learning/roadmap?route=frontend-career&stage=unknown");
  await expect(page).toHaveURL(/stage=c\d-[^&#]+$/);
  await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveCount(1);

  await page.goto("/learning/roadmap?route=frontend-career#requirement-fe-mock-interview");
  await expect(page).toHaveURL(/stage=c4-interview#requirement-fe-mock-interview$/);
  await expect(page.getByRole("main").locator("#requirement-fe-mock-interview")).toBeInViewport();
  await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveCount(1);

  await page.evaluate(() => { window.location.hash = "stage-c1-frontend-core"; });
  await expect(page).toHaveURL(/stage=c1-frontend-core#stage-c1-frontend-core$/);
  await expect(page.getByRole("main").locator("#requirement-fe-browser-platform")).toBeVisible();
  await expect(page.getByRole("main").locator("#requirement-fe-mock-interview")).toHaveCount(0);
});

for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
  test(`${profile}: roadmap stage controls wrap, focus and navigate`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold contexts run once per screen");
    const context = await browser.newContext({ ...devices[profile], baseURL, storageState: testInfo.project.use.storageState });
    try {
      const page = await context.newPage();
      await page.goto("/learning/roadmap?route=frontend-career&stage=c0-target-baseline");
      const stageLink = page.getByRole("link", { name: "C2. Production Frontend·인접 인프라·AX 상세 활동 보기", exact: true });
      await stageLink.focus();
      await expect(stageLink).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(stageLink).toHaveAttribute("aria-current", "step");
      await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", "c2-production-ax");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      const result = await new AxeBuilder({ page }).include('section[aria-labelledby="previewed-curriculum"]').analyze();
      expect(result.violations.filter((issue) => ["serious", "critical"].includes(issue.impact ?? ""))).toEqual([]);
      await stageLink.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("roadmap-stage-fold.png") });
    } finally {
      await context.close();
    }
  });
}
