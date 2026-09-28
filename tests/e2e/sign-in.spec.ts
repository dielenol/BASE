import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.skip(({ isMobile }) => Boolean(isMobile), "Dedicated Fold contexts cover mobile viewports");

async function expectLandingContent(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toContainText("흩어진 하루를,");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("하나의 흐름으로.");
  await expect(page.getByRole("heading", { level: 2, name: "내 Life OS 열기" })).toBeVisible();
  await expect(page.getByTestId("life-orbit")).toBeVisible();
  await expect(page.getByRole("link", { name: "Life OS 알아보기" })).toHaveAttribute("href", "/about");
  await expect(page.getByRole("link", { name: /개인정보/ })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: /약관/ })).toHaveAttribute("href", "/terms");
  // Audit the settled UI; entrance fades briefly blend text into the background.
  await expect.poll(() => page.locator("main").evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) =>
      animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity,
    ).length,
  )).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("renders the landing page and keeps the sign-in control keyboard accessible", async ({ page }, testInfo) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/sign-in");
  await expectLandingContent(page);

  const bypass = page.getByRole("link", { name: "개발 모드로 들어가기" });
  const google = page.getByRole("button", { name: "Google로 계속" });
  if (await bypass.count()) {
    await expect(bypass).toHaveAttribute("href", "/today");
    await expect(google).toHaveCount(0);
  } else {
    await expect(google).toBeEnabled();
  }

  const action = (await bypass.count()) ? bypass : google;
  await page.keyboard.press("Tab");
  for (let attempt = 0; attempt < 12 && !(await action.evaluate((element) => element === document.activeElement)); attempt++) {
    await page.keyboard.press("Tab");
  }
  await expect(action).toBeFocused();

  const accessibility = await new AxeBuilder({ page }).include("main").analyze();
  expect(accessibility.violations.filter((violation) =>
    ["serious", "critical"].includes(violation.impact ?? ""),
  )).toEqual([]);
  expect(browserErrors).toEqual([]);
  await page.getByRole("heading", { level: 1 }).click();
  const screenshotPath = testInfo.outputPath("sign-in-desktop.png");
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach("sign-in-desktop", { path: screenshotPath, contentType: "image/png" });
});

test("surfaces authentication errors and allows motion to pause and resume", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/sign-in?error=Configuration");

  await expect(page.locator("main").getByRole("alert")).toContainText("Google 로그인을 완료하지 못했습니다.");
  const orbit = page.getByTestId("life-orbit");
  const pause = page.getByRole("button", { name: "모션 일시정지" });
  await expect(orbit).toHaveAttribute("data-motion-paused", "false");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  const stage = page.getByTestId("orbit-stage");
  await expect.poll(() => stage.evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length,
  )).toBeGreaterThan(0);
  await pause.click();
  await expect(orbit).toHaveAttribute("data-motion-paused", "true");
  await expect.poll(() => stage.evaluate((element) =>
    element.getAnimations({ subtree: true }).every((animation) => animation.playState === "paused"),
  )).toBe(true);
  const play = page.getByRole("button", { name: "모션 재생" });
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await play.click();
  await expect(orbit).toHaveAttribute("data-motion-paused", "false");
  await expect.poll(() => stage.evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length,
  )).toBeGreaterThan(0);
});

test("respects reduced motion at desktop size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/sign-in");

  await expect(page.getByRole("button", { name: "모션 일시정지" })).toBeHidden();
  const animations = await page.locator("body").evaluate((element) => element.getAnimations({ subtree: true }).length);
  expect(animations).toBe(0);
});

test("fits Galaxy Z Fold cover and main screens", async ({ browser, page }, testInfo) => {
  const storageState = await page.context().storageState();
  const profiles = [
    { name: "cover", width: 344, height: 882 },
    { name: "main", width: 690, height: 829 },
  ] as const;

  for (const profile of profiles) {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      storageState,
      viewport: { width: profile.width, height: profile.height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    try {
      const devicePage = await context.newPage();
      await devicePage.goto("/sign-in");
      await expectLandingContent(devicePage);
      await expect(devicePage.getByRole("heading", { level: 2, name: "내 Life OS 열기" })).toBeInViewport();
      const action = devicePage.getByRole("link", { name: "개발 모드로 들어가기" })
        .or(devicePage.getByRole("button", { name: "Google로 계속" }));
      await expect(action).toBeInViewport();
      const accessibility = await new AxeBuilder({ page: devicePage }).include("main").analyze();
      expect(accessibility.violations.filter((violation) =>
        ["serious", "critical"].includes(violation.impact ?? ""),
      ), profile.name).toEqual([]);
      const screenshotPath = testInfo.outputPath(`sign-in-fold-${profile.name}.png`);
      await devicePage.screenshot({ path: screenshotPath, fullPage: true });
      await testInfo.attach(`sign-in-fold-${profile.name}`, {
        path: screenshotPath,
        contentType: "image/png",
      });
    } finally {
      await context.close();
    }
  }
});
