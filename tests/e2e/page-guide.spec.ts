import { expect, test } from "@playwright/test";

test("waits for hydration before enabling the guide on a slow first load", async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/_next/**/*.js*", async (route) => {
    await scriptsReady;
    await route.continue();
  });

  try {
    await page.goto("/calendar", { waitUntil: "commit" });
    const trigger = page.getByRole("main").locator("[data-page-guide-trigger]");
    await expect(trigger).toBeVisible();
    await expect(trigger).toBeDisabled();

    releaseScripts();
    await trigger.click();
    await expect(page.locator("[data-page-guide-dialog]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-page-guide-dialog]")).toBeHidden();
  } finally {
    releaseScripts();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("shows the right desktop guide and preserves existing header actions", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop guide behavior");

  await page.goto("/today");
  const header = page.getByRole("main").locator("header:has([data-page-guide-trigger])");
  const headerActions = (await header.locator("button, a").allTextContents()).map((text) => text.trim());
  expect(headerActions.indexOf("사용법")).toBeGreaterThanOrEqual(0);
  expect(headerActions.indexOf("사용법")).toBeLessThan(headerActions.indexOf("주간 리뷰"));

  const trigger = header.locator("[data-page-guide-trigger]");
  await trigger.click();
  const dialog = page.locator("[data-page-guide-dialog]");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: /사용법$/ })).toBeVisible();
  await expect(dialog.getByText("Today는 별도 목록이 아니라 오늘 실행해야 하는 같은 할 일을 꺼내 보는 화면입니다.")).toBeVisible();
  await expect(dialog.getByRole("tab", { name: "전체 흐름" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.locator("[data-page-guide-system]")).toBeVisible();
  await expect(dialog.locator("[data-page-guide-role]:visible")).toHaveCount(4);
  await expect(dialog.locator("[data-page-guide-flow-steps] > li")).toHaveCount(5);
  await expect(dialog.getByText("예시 · 여름휴가 준비")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "확인했어요" })).toBeInViewport();

  await dialog.getByRole("tab", { name: "사용 원칙" }).click();
  await expect(dialog.locator("[data-page-guide-principles]")).toBeVisible();
  await expect(dialog.locator("[data-page-guide-principle-list] > article")).toHaveCount(5);
  await expect(dialog.locator("[data-page-guide-caution-list] > li")).toHaveCount(4);
  await expect(dialog.getByText("외부 약속이나 실제 불이익 때문에 그날까지 끝내야 할 때만 사용하세요.", { exact: false })).toBeVisible();
  await expect(dialog.getByText("예시 · Life-OS 운영·개선")).toBeVisible();

  await dialog.getByRole("tab", { name: "이 페이지" }).click();
  await expect(dialog.locator("[data-page-guide-page]")).toBeVisible();
  await expect(dialog.locator("[data-page-guide-page-steps] > li")).toHaveCount(3);
  await expect(dialog.getByText("예상 시간이 없는 작업은 오늘의 작업 시간 합계에서 제외되므로, 실행량을 판단하려면 예상 시간을 입력하세요.")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await trigger.click();
  await dialog.getByRole("button", { name: "사용법 닫기" }).click();
  await expect(dialog).toBeHidden();

  await trigger.click();
  await dialog.getByRole("button", { name: "확인했어요" }).click();
  await expect(dialog).toBeHidden();

  await header.getByRole("link", { name: "주간 리뷰" }).click();
  await expect(page).toHaveURL(/\/review$/);

  await page.goto("/calendar");
  await page.getByRole("main").locator("[data-page-guide-trigger]").click();
  await expect(page.locator("[data-page-guide-dialog]").getByText("가족 일정과 Life OS 작업 블록을 한 시간축에서 계획하고 조정합니다.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/ledger");
  await page.getByRole("main").locator("[data-page-guide-trigger]").click();
  await expect(page.locator("[data-page-guide-dialog]").getByText("거래를 정리하고 기간별 추이와 예산을 함께 확인합니다.")).toBeVisible();
  await expect(page.locator("[data-page-guide-dialog]").getByText("파일 가져오기는 preview를 확인하기 전까지 DB를 변경하지 않습니다.")).toBeVisible();
});

test("shows the same work system guide on all four connected pages", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop work system guide");

  for (const route of ["/today", "/inbox", "/tasks", "/projects"]) {
    await page.goto(route);
    await page.getByRole("main").locator("[data-page-guide-trigger]").click();
    const dialog = page.locator("[data-page-guide-dialog]");
    const system = dialog.locator("[data-page-guide-system]");
    await expect(system).toBeVisible();
    await expect(system.getByRole("heading", { name: "네 화면은 하나의 작업 시스템입니다" })).toBeVisible();
    await expect(system.locator("[data-page-guide-role]:visible")).toHaveCount(4);
    await expect(system.getByText("Today와 프로젝트에 보이는 항목은 복사본이 아닙니다.", { exact: false })).toBeVisible();
    await dialog.getByRole("tab", { name: "사용 원칙" }).click();
    await expect(dialog.locator("[data-page-guide-principles]")).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "날짜와 상태는 약속의 종류로 고릅니다" })).toBeVisible();
    await page.keyboard.press("Escape");
  }
});

test("uses a scrollable bottom sheet without horizontal overflow on mobile", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile guide layout");
  await page.setViewportSize({ width: 390, height: 600 });

  await page.goto("/today");
  const trigger = page.getByRole("main").locator("[data-page-guide-trigger]");
  await expect(trigger).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await trigger.evaluate((element) => {
    const header = element.closest("header");
    return header ? header.scrollWidth <= header.clientWidth : false;
  })).toBe(true);

  await trigger.click();
  const dialog = page.locator("[data-page-guide-dialog]");
  const scrollArea = dialog.locator("[data-page-guide-scroll]");
  const confirmButton = dialog.getByRole("button", { name: "확인했어요" });
  await expect(dialog).toBeVisible();
  await expect(confirmButton).toBeVisible();

  await expect.poll(async () => {
    const box = await dialog.boundingBox();
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    return Math.abs((box?.y ?? 0) + (box?.height ?? 0) - viewportHeight);
  }).toBeLessThanOrEqual(2);

  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox?.width).toBeLessThanOrEqual(390);

  const layout = await dialog.evaluate((element) => {
    const styles = window.getComputedStyle(element);
    return {
      bottomLeftRadius: Number.parseFloat(styles.borderBottomLeftRadius),
      topLeftRadius: Number.parseFloat(styles.borderTopLeftRadius),
      scrollFits: element.scrollWidth <= element.clientWidth,
    };
  });
  expect(layout.bottomLeftRadius).toBe(0);
  expect(layout.topLeftRadius).toBeGreaterThan(0);
  expect(layout.scrollFits).toBe(true);

  const scrollState = await scrollArea.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    overflowY: window.getComputedStyle(element).overflowY,
  }));
  expect(scrollState.overflowY).toBe("auto");
  expect(scrollState.scrollHeight).toBeGreaterThan(scrollState.clientHeight);

  await dialog.getByRole("tab", { name: "사용 원칙" }).click();
  await expect(dialog.locator("[data-page-guide-principles]")).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

  await scrollArea.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect(confirmButton).toBeVisible();
  const confirmBox = await confirmButton.boundingBox();
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  expect(confirmBox).not.toBeNull();
  expect((confirmBox?.y ?? 0) + (confirmBox?.height ?? 0)).toBeLessThanOrEqual(viewportHeight);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await confirmButton.click();
  await expect(dialog).toBeHidden();

  await page.goto("/ledger");
  const ledgerTrigger = page.getByRole("main").locator("[data-page-guide-trigger]");
  await expect(ledgerTrigger).toBeVisible();
  expect(await ledgerTrigger.evaluate((element) => {
    const header = element.closest("header");
    return header ? header.scrollWidth <= header.clientWidth : false;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
