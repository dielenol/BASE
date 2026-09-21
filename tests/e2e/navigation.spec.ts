import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";

const learningLabels = ["학습 홈", "시작 준비", "커리큘럼", "코딩 테스트", "용어 회상", "과제", "이직 준비", "컴퓨터 하드웨어", "주간 회고", "학습 설정"];

test("persists sidebar groups and reveals the current destination", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop sidebar interaction");
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/today");
  const navigation = page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  await expect(navigation.getByRole("group", { name: "바로가기" }).getByRole("link")).toHaveCount(2);
  await expect(navigation.getByRole("button", { expanded: true })).toHaveCount(3);
  await expect(navigation.getByRole("group", { name: "일과 일정" }).getByRole("link")).toHaveText(["할 일", "프로젝트", "캘린더", "주간 리뷰"]);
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
  await expect(navigation.getByRole("link", { name: "게임", exact: true })).toHaveAttribute("aria-current", "page");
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
  await expect(learning.getByRole("link")).toHaveCount(10);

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
  await expect(ledger.getByRole("link")).toHaveText(["원장·분석", "고정 항목", "대출", "신용카드", "가용현금"]);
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
    try {
      const devicePage = await context.newPage();
      const errors: string[] = [];
      devicePage.on("pageerror", (error) => errors.push(error.message));
      await devicePage.goto("/today");
      const mobile = devicePage.getByRole("navigation", { name: "모바일 주 내비게이션" });
      await expect(mobile.getByRole("link")).toHaveText(["Today", "인박스", "할 일", "캘린더"]);
      await mobile.getByRole("button", { name: "더보기" }).click();
      const menu = devicePage.getByRole("dialog", { name: "Life OS 메뉴" });

      for (const [label, links] of [
        ["일과 일정", ["프로젝트", "주간 리뷰"]],
        ["지식과 성장", ["지식", "학습"]],
        ["생활과 취미", ["가계", "게임"]],
      ] as const) {
        const region = menu.getByRole("region", { name: label });
        await expect(region.getByRole("heading", { name: label })).toBeVisible();
        await expect(region.getByRole("link")).toHaveText([...links]);
        const geometry = await region.evaluate((element) => {
          const heading = element.querySelector("h3")!.getBoundingClientRect();
          const [first, second] = [...element.querySelector(".grid")!.children].map((tile) => tile.getBoundingClientRect());
          const links = [...element.querySelectorAll("a")].map((link) => link.getBoundingClientRect());
          return {
            aligned: Math.abs(first.top - second.top) < 1 && Math.abs(heading.left - first.left) < 1,
            touchHeight: Math.min(...links.map((link) => link.height)),
            separated: first.right <= second.left,
          };
        });
        expect(geometry.aligned).toBe(true);
        expect(geometry.touchHeight).toBeGreaterThanOrEqual(44);
        expect(geometry.separated).toBe(true);
      }
      await expect(menu.getByRole("link")).toHaveCount(8);
      await expect(menu.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
      await expect(menu.getByRole("button", { name: "로그아웃" })).toBeInViewport();
      expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await devicePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await menu.screenshot({ path: testInfo.outputPath(`navigation-fold-${profile}.png`) });

      await menu.getByRole("link", { name: "게임", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/games$/);
      await expect(menu).toHaveCount(0);
      await expect(mobile.getByRole("button", { name: "더보기" })).toHaveAttribute("aria-current", "page");
      await mobile.getByRole("button", { name: "더보기" }).click();
      await expect(menu.getByRole("link", { name: "게임", exact: true })).toHaveAttribute("aria-current", "page");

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
      const childGeometry = await learning.getByRole("link").evaluateAll((links) => links.map((link) => {
        const bounds = link.getBoundingClientRect();
        return { height: bounds.height, fits: link.scrollWidth <= link.clientWidth };
      }));
      expect(childGeometry.every(({ height, fits }) => height >= 44 && fits)).toBe(true);
      await learning.getByRole("link", { name: "학습 설정", exact: true }).scrollIntoViewIfNeeded();
      await expect(menu.getByRole("link", { name: "설정", exact: true })).toBeInViewport();
      expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await menu.screenshot({ path: testInfo.outputPath(`navigation-fold-${profile}-learning.png`) });
      const accessibility = await new AxeBuilder({ page: devicePage }).include('[role="dialog"]').analyze();
      expect(accessibility.violations).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});
