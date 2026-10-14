import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

test.skip(({ isMobile }) => Boolean(isMobile), "Dedicated Fold contexts cover mobile viewports");

async function expectLandingContent(page: Page) {
  await expect(page).toHaveTitle("로그인 · BASE");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("오늘 할 일,");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("남겨 둔 기록.");
  await expect(page.getByRole("heading", { level: 2, name: "BASE 열기" })).toBeVisible();
  await expect(page.getByTestId("life-orbit")).toBeVisible();
  await expect(page.getByRole("link", { name: "BASE 사용 안내" })).toHaveAttribute("href", "/about");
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
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect(await manifest.json()).toMatchObject({ name: "BASE", short_name: "BASE", start_url: "/today" });
  await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "BASE");

  const bypass = page.getByRole("link", { name: "개발 모드로 들어가기" });
  const google = page.getByRole("button", { name: "Google로 로그인" });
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

async function canvasChecksum(page: Page) {
  return page.locator("canvas[data-flow-state]").evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
    let checksum = 0;
    for (let index = 0; index < pixels.length; index += 97) checksum = (checksum * 31 + pixels[index]) >>> 0;
    return checksum;
  });
}

async function orbitNodePositions(page: Page) {
  return page.getByTestId("orbit-stage").evaluate((stage) =>
    [...stage.querySelectorAll<HTMLElement>("[style*='--ox']")].map((node) => node.style.getPropertyValue("--ox")),
  );
}

/** "settled" once the element and every ancestor are fully opaque and unblurred. */
async function settledState(target: Locator) {
  return target.evaluate((element) => {
    for (let node: Element | null = element; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      // Filter interpolation ends on blur(0px), which renders exactly like none.
      const blurred = style.filter !== "none" && style.filter !== "blur(0px)";
      if (style.opacity !== "1" || blurred) return `${node.tagName.toLowerCase()} opacity ${style.opacity} filter ${style.filter}`;
    }
    return "settled";
  });
}

test("surfaces authentication errors and pauses every moving layer together", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/sign-in?error=Configuration");

  await expect(page.locator("main").getByRole("alert")).toContainText("Google 로그인을 완료하지 못했습니다.");
  const landing = page.locator("[data-motion-paused]");
  const flow = page.locator("canvas[data-flow-state]");
  const stage = page.getByTestId("orbit-stage");
  await expect(landing).toHaveAttribute("data-motion-paused", "false");
  await expect(flow).toHaveAttribute("data-flow-state", "running");
  await expect.poll(() => stage.evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length,
  )).toBeGreaterThan(0);
  const movingNodes = await orbitNodePositions(page);
  await expect.poll(() => orbitNodePositions(page)).not.toEqual(movingNodes);

  const pause = page.getByRole("button", { name: "모션 일시정지" });
  await expect(pause).not.toHaveAttribute("aria-pressed");
  await pause.click();
  await expect(landing).toHaveAttribute("data-motion-paused", "true");
  await expect(flow).toHaveAttribute("data-flow-state", "paused");
  await expect.poll(() => landing.evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length,
  )).toBe(0);
  const frozenNodes = await orbitNodePositions(page);
  const frozenFlow = await canvasChecksum(page);
  await page.waitForTimeout(400);
  expect(await orbitNodePositions(page)).toEqual(frozenNodes);
  expect(await canvasChecksum(page)).toBe(frozenFlow);

  await page.getByRole("button", { name: "모션 재생" }).click();
  await expect(landing).toHaveAttribute("data-motion-paused", "false");
  await expect(flow).toHaveAttribute("data-flow-state", "running");
  await expect.poll(() => canvasChecksum(page)).not.toBe(frozenFlow);
  await expect.poll(() => stage.evaluate((element) =>
    element.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length,
  )).toBeGreaterThan(0);
});

test("settles the opening sequence instead of freezing it when paused mid-intro", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Stretch CSS animations 50x so the pause lands while every entrance is still in flight.
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Animation.enable");
  await devtools.send("Animation.setPlaybackRate", { playbackRate: 0.02 });
  await page.goto("/sign-in");
  // The local clock renders a <time> only after hydration, when the toggle can respond.
  await expect(page.locator("time")).toBeAttached();
  const heading = page.getByRole("heading", { level: 2, name: "BASE 열기" });
  const action = page.getByRole("link", { name: "개발 모드로 들어가기" })
    .or(page.getByRole("button", { name: "Google로 로그인" }));
  expect(await settledState(heading)).not.toBe("settled");

  // The header is still gliding in at this speed, so skip the stable-element wait.
  await page.getByRole("button", { name: "모션 일시정지" }).click({ force: true });
  await expect(page.locator("[data-motion-paused]")).toHaveAttribute("data-motion-paused", "true");
  await expect.poll(() => settledState(heading)).toBe("settled");
  await expect.poll(() => settledState(action)).toBe("settled");
  expect(await page.locator("h1 [style*='--i']").evaluateAll((glyphs) => glyphs.every((glyph) => {
    const style = getComputedStyle(glyph);
    return style.opacity === "1" && new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform).isIdentity;
  }))).toBe(true);

  // Resuming only restarts the loops; the settled opening must not replay or fade back out.
  await page.getByRole("button", { name: "모션 재생" }).click({ force: true });
  await expect(page.locator("[data-motion-paused]")).toHaveAttribute("data-motion-paused", "false");
  expect(await settledState(heading)).toBe("settled");
  expect(await settledState(action)).toBe("settled");
});

test("respects reduced motion at desktop size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/sign-in");

  await expect(page.getByRole("button", { name: "모션 일시정지" })).toBeHidden();
  await expect(page.locator("canvas[data-flow-state]")).toHaveAttribute("data-flow-state", "still");
  const animations = await page.locator("body").evaluate((element) => element.getAnimations({ subtree: true }).length);
  expect(animations).toBe(0);
  const settledNodes = await orbitNodePositions(page);
  await page.waitForTimeout(300);
  expect(await orbitNodePositions(page)).toEqual(settledNodes);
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
      await expect(devicePage.getByRole("heading", { level: 2, name: "BASE 열기" })).toBeInViewport();
      const action = devicePage.getByRole("link", { name: "개발 모드로 들어가기" })
        .or(devicePage.getByRole("button", { name: "Google로 로그인" }));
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
