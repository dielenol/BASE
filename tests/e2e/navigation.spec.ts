import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";

const learningLabels = ["학습 홈", "시작 준비", "커리큘럼", "코딩 테스트", "언어 학습", "용어 회상", "과제", "이직 준비", "컴퓨터 하드웨어", "주간 회고", "학습 설정"];

for (const initialScrollY of [0, 316]) {
  test(`keeps the security deep link visible while connection reads are delayed from scrollY=${initialScrollY}`, async ({ page }, testInfo) => {
    let releaseRead!: () => void;
    const ready = new Promise<void>((resolve) => { releaseRead = resolve; });
    let releaseHydration!: () => void;
    const hydrationReady = new Promise<void>((resolve) => { releaseHydration = resolve; });
    let blockedChunks = 0;
    await page.route(/\/_next\/static\/chunks\/.*\.js(?:\?.*)?$/, async (route) => {
      blockedChunks++;
      await hydrationReady;
      await route.continue();
    });
    await page.route("**/api/v1/agent/integrations", async (route) => {
      await ready;
      await route.continue();
    });
    try {
      await page.goto("/settings#settings-security", { waitUntil: "commit" });
      const security = page.locator("#app-main #settings-security");
      await expect(security).toBeAttached();
      await page.waitForLoadState("domcontentloaded");
      await expect.poll(() => blockedChunks).toBeGreaterThan(0);
      // Reproduce missed native positioning or stale reload scroll restoration before hydration.
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), initialScrollY);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(initialScrollY);
      await expect(security).not.toBeInViewport();
      releaseHydration();
      await expect(page.locator("#app-main #settings-agent").getByLabel("연결 이름")).toBeVisible();
      await expect(security).toBeInViewport();
      releaseRead();
      await expect(security).toBeInViewport();
      expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(page.viewportSize());
      await page.screenshot({ path: testInfo.outputPath("settings-security-deep-link.png"), scale: "css" });
      await page.reload();
      await expect(page.locator("#app-main #settings-agent").getByLabel("연결 이름")).toBeVisible();
      await expect(security).toBeInViewport();
      expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(page.viewportSize());
      await page.screenshot({ path: testInfo.outputPath("settings-security-reload.png"), scale: "css" });
    } finally {
      releaseHydration();
      releaseRead();
      await page.unrouteAll({ behavior: "wait" });
    }
  });
}

test("navigates query-based subpages and restores their selection with browser history", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  test.setTimeout(90_000);
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  for (const [parent, labels, urls] of [
    ["/tasks", ["루틴", "완료"], ["/tasks?view=routines", "/tasks?view=completed"]],
    ["/calendar", ["월", "일"], ["/calendar?view=month", "/calendar?view=day"]],
    ["/projects", ["검토 필요", "다음 행동 없음"], ["/projects?attention=review", "/projects?attention=no-next-action"]],
    ["/knowledge", ["일반 문서", "게임 문서"], ["/knowledge?scope=general", "/knowledge?scope=games"]],
  ] as const) {
    await page.goto(parent);
    for (const [index, label] of labels.entries()) {
      await navigation.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(urls[index]);
      await expect(navigation.locator('a[aria-current="page"]')).toHaveText(label);
      if (parent === "/knowledge") await expect(page.getByRole("combobox", { name: "문서 범위" })).toHaveText(label);
      if (parent === "/projects") await expect(page.getByRole("combobox", { name: "점검 대상" })).toHaveText(label);
    }
    await page.goBack();
    await expect(navigation.locator('a[aria-current="page"]')).toHaveText(labels[0]);
    await page.reload();
    await expect(navigation.locator('a[aria-current="page"]')).toHaveText(labels[0]);
  }
  await navigation.getByRole("list", { name: "지식 하위 페이지" }).getByRole("link", { name: "휴지통", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "지식 휴지통" })).toBeVisible();
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("휴지통");
});

test("connects every section shortcut to real content and tracks hash navigation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  test.setTimeout(120_000);
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  for (const [parent, section] of [
    ["/today", "Today"], ["/inbox", "인박스"], ["/review", "주간 리뷰"], ["/tools", "도구"], ["/settings", "설정"],
  ] as const) {
    await page.goto(parent);
    const children = navigation.getByRole("list", { name: `${section} 하위 페이지` });
    const targets = await children.getByRole("link").evaluateAll((links) => links.map((link) => ({
      href: link.getAttribute("href")!, label: link.textContent!,
    })));
    for (const target of targets) {
      const link = children.getByRole("link", { name: target.label, exact: true });
      await link.click();
      await expect(page).toHaveURL(target.href);
      await expect(navigation.locator('a[aria-current="page"]')).toHaveText(target.label);
      const hash = new URL(target.href, "https://life-os.test").hash;
      if (hash) {
        await expect(page.locator("#app-main").locator(hash)).toBeInViewport();
      } else {
        expect(target.href).toBe("/settings/recovery");
        await expect(page.getByRole("heading", { level: 1, name: "복구함", exact: true })).toBeVisible();
      }
    }
    await page.goBack();
    await expect(navigation.locator('a[aria-current="page"]')).toHaveText(targets.at(-2)!.label);
    await page.reload();
    await expect(navigation.locator('a[aria-current="page"]')).toHaveText(targets.at(-2)!.label);
  }
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/settings#settings-security");
  await expect(navigation.getByRole("link", { name: "보안", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.locator("aside").getByRole("button", { name: "로그아웃" })).toBeInViewport({ ratio: 1 });
  await page.locator("aside").screenshot({ path: testInfo.outputPath("sidebar-settings-short.png") });
  expect((await new AxeBuilder({ page }).include("aside").analyze()).violations).toEqual([]);
  await page.goto("/inbox?sort=title");
  await navigation.getByRole("link", { name: "정리 질문", exact: true }).click();
  await expect(page).toHaveURL("/inbox?sort=title#inbox-guide");
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("정리 질문");
});

test("shows registered game notebooks in the second depth", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  await page.goto("/games/notebooks");
  const notebook = page.locator("main").getByRole("link").filter({ has: page.locator('[data-slot="card-title"]') }).first();
  const name = await notebook.locator('[data-slot="card-title"]').innerText();
  const href = await notebook.getAttribute("href");
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  const link = navigation.getByRole("list", { name: "게임 하위 페이지" }).locator(`a[href="${href}"]`);
  await expect(link).toHaveText(name);
  await expect(link).toHaveAttribute("href", href!);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href}/pages/`));
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText(name);
  const breadcrumb = page.getByRole("navigation", { name: "문서 경로" });
  await expect(breadcrumb.getByRole("link", { name: "게임 노트북", exact: true })).toHaveAttribute("href", "/games/notebooks");
  await breadcrumb.getByRole("link", { name: "게임 노트북", exact: true }).click();
  await expect(page).toHaveURL(/\/games\/notebooks$/);
  await expect(navigation.getByRole("link", { name: "게임 노트북", exact: true })).toHaveAttribute("aria-current", "page");
});

test("persists sidebar groups and reveals the current destination", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/today");
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  await expect(navigation.getByRole("group", { name: "바로가기" }).locator("a:not(li a)")).toHaveCount(3);
  await expect(navigation.getByRole("button", { expanded: true })).toHaveCount(4);
  await expect(navigation.getByRole("group", { name: "일과 일정" }).getByRole("link")).toHaveText(["할 일", "프로젝트", "캘린더", "계획 지원", "주간 리뷰"]);
  await expect(navigation.getByRole("group", { name: "지식과 성장" }).getByRole("link")).toHaveText(["목표", "습관", "지식", "학습", "커리어"]);
  await expect(navigation.getByRole("group", { name: "생활과 취미" }).getByRole("link")).toHaveText(["생활 리포트", "가계", "게임"]);
  await expect(navigation.locator("a:not(li a)")).toHaveCount(18);
  await navigation.getByRole("link", { name: "게임", exact: true }).scrollIntoViewIfNeeded();
  await expect(navigation.getByRole("link", { name: "게임", exact: true })).toBeInViewport({ ratio: 1 });
  await page.locator("aside").screenshot({ path: testInfo.outputPath("sidebar-expanded.png") });

  const growth = navigation.getByRole("button", { name: "지식과 성장" });
  await growth.focus();
  await growth.press("Enter");
  await expect(growth).toBeFocused();
  await expect(growth).toHaveAttribute("aria-expanded", "false");
  await navigation.getByRole("button", { name: "생활과 취미" }).click();
  await page.reload();
  await expect(growth).toHaveAttribute("aria-expanded", "false");
  await expect(navigation.getByRole("button", { name: "생활과 취미" })).toHaveAttribute("aria-expanded", "false");
  await expect(navigation.getByRole("link", { name: "게임", exact: true })).toHaveCount(0);

  await page.goto("/games");
  await expect(navigation.getByRole("button", { name: "생활과 취미" })).toHaveAttribute("aria-expanded", "true");
  await expect(navigation.getByRole("link", { name: "게임 허브", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(growth).toHaveAttribute("aria-expanded", "false");
  await navigation.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(navigation.getByRole("button", { name: "생활과 취미" })).toHaveAttribute("aria-expanded", "false");

  await page.setViewportSize({ width: 1280, height: 600 });
  await growth.click();
  await navigation.getByRole("button", { name: "생활과 취미" }).click();
  await expect(navigation.getByRole("link", { name: "도구", exact: true })).toBeInViewport();
  await expect(navigation.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
  await expect(page.locator("aside").getByRole("button", { name: "로그아웃" })).toBeInViewport();
  await navigation.getByRole("link", { name: "게임", exact: true }).scrollIntoViewIfNeeded();
  await expect(navigation.getByRole("link", { name: "게임", exact: true })).toBeInViewport();
  await expect(navigation.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
  await page.locator("aside").screenshot({ path: testInfo.outputPath("sidebar-short-viewport.png") });
});

test("opens subpages in the sidebar and keeps deep destinations visible", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/today");
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  await navigation.getByRole("link", { name: "학습", exact: true }).click();
  await expect(page).toHaveURL(/\/learning$/);
  const learning = navigation.getByRole("list", { name: "학습 하위 페이지" });
  await expect(learning.getByRole("link")).toHaveText(learningLabels);
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("학습 홈");

  await learning.getByRole("link", { name: "시작 준비", exact: true }).click();
  await expect(page).toHaveURL(/\/learning\/start$/);
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("시작 준비");
  const toggle = navigation.getByRole("button", { name: "학습 하위 메뉴" });
  await toggle.focus();
  await toggle.press("Enter");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(learning).toHaveCount(0);
  await toggle.press("Space");
  await expect(learning.getByRole("link")).toHaveCount(11);

  await page.goto("/learning/learn/semantic-html");
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("커리큘럼");
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/learning/settings");
  await expect(learning.getByRole("link", { name: "학습 설정", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(navigation.getByRole("link", { name: "설정", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.locator("aside").getByRole("button", { name: "로그아웃" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator("aside").screenshot({ path: testInfo.outputPath("sidebar-learning-short.png") });

  await navigation.getByRole("link", { name: "가계", exact: true }).click();
  const ledger = navigation.getByRole("list", { name: "가계 하위 페이지" });
  await expect(learning).toHaveCount(0);
  await expect(ledger.getByRole("link")).toHaveText(["원장·분석", "고정 항목", "대출", "신용카드", "가용현금", "공유 가계부"]);
  await ledger.getByRole("link", { name: "신용카드", exact: true }).click();
  await expect(page).toHaveURL(/\/ledger\/cards$/);
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("신용카드");
  await page.goBack();
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText("원장·분석");
  await page.goBack();
  await expect(learning.getByRole("link", { name: "학습 설정", exact: true })).toBeInViewport({ ratio: 1 });
  const accessibility = await new AxeBuilder({ page }).include("aside").analyze();
  expect(accessibility.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("groups the more menu on Galaxy Fold cover and main screens", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Uses dedicated Fold device contexts");
  test.setTimeout(90_000);
  const storageState = await page.context().storageState();

  for (const [profile, device] of [
    ["cover", devices["Galaxy Z Fold 7 Cover"]],
    ["main", devices["Galaxy Z Fold 7"]],
  ] as const) {
    const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
    let releasePreferences!: () => void;
    const preferencesReady = new Promise<void>((resolve) => { releasePreferences = resolve; });
    try {
      // Keep the first hash jump separate from a late client-side settings load.
      for (const endpoint of ["notifications/preferences", "agent/integrations"]) await context.route(`**/api/v1/${endpoint}`, async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        const response = await route.fetch();
        await preferencesReady;
        await route.fulfill({ response });
      });
      const devicePage = await context.newPage();
      const errors: string[] = [];
      devicePage.on("pageerror", (error) => errors.push(error.message));
      await devicePage.goto("/today");
      const mobile = devicePage.getByRole("navigation", { name: "모바일 주 내비게이션" });
      await expect(mobile.getByRole("link")).toHaveText(["Today", "인박스", "할 일", "캘린더"]);
      await mobile.getByRole("button", { name: "더보기" }).click();
      const menu = devicePage.getByRole("dialog", { name: "BASE 메뉴" });

      for (const [label, links] of [
        ["일과 일정", ["할 일", "프로젝트", "캘린더", "계획 지원", "주간 리뷰"]],
        ["지식과 성장", ["목표", "습관", "지식", "학습", "커리어"]],
        ["생활과 취미", ["생활 리포트", "가계", "게임"]],
      ] as const) {
        const region = menu.getByRole("region", { name: label });
        await expect(region.getByRole("heading", { name: label })).toBeVisible();
        await expect(region.locator("a:not(li a)")).toHaveText([...links]);
        // Wait for the sheet transform to settle before measuring touch targets.
        await expect.poll(() => region.evaluate((element) => {
          const heading = element.querySelector("h3")!.getBoundingClientRect();
          const [first, second] = [...element.querySelector(".grid")!.children].map((tile) => tile.getBoundingClientRect());
          const links = [...element.querySelectorAll("a")].map((link) => link.getBoundingClientRect());
          return {
            aligned: Math.abs(first.top - second.top) < 1 && Math.abs(heading.left - first.left) < 1,
            touchSize: links.every((link) => link.height >= 44),
            separated: first.right <= second.left,
          };
        })).toEqual({ aligned: true, touchSize: true, separated: true });
      }
      await expect(menu.locator("a:not(li a)")).toHaveCount(18);
      await expect(menu.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
      await expect(menu.getByRole("button", { name: "로그아웃" })).toBeInViewport();
      expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await devicePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // Element captures can reset Chromium touch emulation for subsequent checks.
      await devicePage.screenshot({ path: testInfo.outputPath(`navigation-fold-${profile}.png`) });

      await menu.getByRole("link", { name: "게임", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/games$/);
      await expect(menu).toHaveCount(0);
      await expect(mobile.getByRole("button", { name: "더보기" })).toHaveAttribute("aria-current", "page");
      await mobile.getByRole("button", { name: "더보기" }).click();
      await expect(menu.getByRole("link", { name: "게임 허브", exact: true })).toHaveAttribute("aria-current", "page");

      const learningToggle = menu.getByRole("button", { name: "학습 하위 메뉴" });
      await learningToggle.click();
      await expect(learningToggle).toHaveAttribute("aria-expanded", "true");
      await expect(devicePage).toHaveURL(/\/games$/);
      const learning = menu.getByRole("list", { name: "학습 하위 페이지" });
      await expect(learning.getByRole("link")).toHaveText(learningLabels);
      await learning.getByRole("link", { name: "시작 준비", exact: true }).click();
      await expect(menu).toHaveCount(0);
      await expect(devicePage).toHaveURL(/\/learning\/start$/);
      await mobile.getByRole("button", { name: "더보기" }).click();
      await expect(learningToggle).toHaveAttribute("aria-expanded", "true");
      await expect(learning.getByRole("link", { name: "시작 준비", exact: true })).toHaveAttribute("aria-current", "page");
      // Measure after the sheet's opening transition has settled, retaining
      // the same touch-size and containment requirements with useful failures.
      await expect.poll(() => learning.getByRole("link").evaluateAll((links) => links.map((link) => {
        const bounds = link.getBoundingClientRect();
        return { label: link.textContent, height: bounds.height, fits: link.scrollWidth <= link.clientWidth };
      }).filter(({ height, fits }) => height < 44 || !fits))).toEqual([]);
      await learning.getByRole("link", { name: "학습 설정", exact: true }).scrollIntoViewIfNeeded();
      await expect(menu.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
      expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await devicePage.screenshot({ path: testInfo.outputPath(`navigation-fold-${profile}-learning.png`) });
      await learningToggle.click();
      const taskToggle = menu.getByRole("button", { name: "할 일 하위 메뉴" });
      await taskToggle.click();
      await menu.getByRole("list", { name: "할 일 하위 페이지" }).getByRole("link", { name: "루틴", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/tasks\?view=routines$/);
      await expect(menu).toHaveCount(0);
      await mobile.getByRole("button", { name: "더보기" }).click();
      await expect(menu.locator('a[aria-current="page"]')).toHaveText("루틴");
      await menu.getByRole("button", { name: "설정 하위 메뉴" }).click();
      await menu.getByRole("list", { name: "설정 하위 페이지" }).getByRole("link", { name: "보안", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/settings#settings-security$/);
      await expect(menu).toHaveCount(0);
      const security = devicePage.locator("#app-main #settings-security");
      await expect(security).toBeInViewport();
      await expect(devicePage.locator("#settings-agent").getByLabel("연결 이름")).toBeVisible();
      releasePreferences();
      await expect(devicePage.getByRole("switch", { name: "Today 요약 사용" })).toBeVisible();
      await expect(security).toBeInViewport();
      await mobile.getByRole("button", { name: "더보기" }).click();
      const settings = menu.getByRole("list", { name: "설정 하위 페이지" });
      await expect(settings.getByRole("link", { name: "보안", exact: true })).toHaveAttribute("aria-current", "page");
      await settings.getByRole("link", { name: "백업", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/settings#settings-backup$/);
      await expect(menu).toHaveCount(0);
      await expect(devicePage.locator("#settings-backup")).toBeInViewport();
      await mobile.getByRole("button", { name: "더보기" }).click();
      await expect(settings.getByRole("link", { name: "백업", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(settings.getByRole("link", { name: "백업", exact: true })).toBeFocused();
      await expect(settings.getByRole("link", { name: "백업", exact: true })).toBeInViewport({ ratio: 1 });
      // Focus and viewport checks can finish before the sheet's opening transform.
      await expect.poll(() => settings.getByRole("link").evaluateAll((links) => links.map((link) => ({
        label: link.textContent,
        height: link.getBoundingClientRect().height,
        fits: link.scrollWidth <= link.clientWidth,
      })).filter(({ height, fits }) => height < 44 || !fits))).toEqual([]);
      await expect(menu.getByRole("button", { name: "로그아웃" })).toBeInViewport();
      expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await devicePage.screenshot({ path: testInfo.outputPath(`navigation-fold-${profile}-settings.png`) });
      const accessibility = await new AxeBuilder({ page: devicePage }).include('[role="dialog"]').analyze();
      expect(accessibility.violations).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      releasePreferences();
      await context.unrouteAll({ behavior: "wait" });
      await context.close();
    }
  }
});
