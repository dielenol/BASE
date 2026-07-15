import { expect, test } from "@playwright/test";

test("shows the right desktop guide and preserves existing header actions", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop guide behavior");

  await page.goto("/today");
  const header = page.locator("header").filter({ has: page.locator("[data-page-guide-trigger]") });
  const headerActions = (await header.locator("button, a").allTextContents()).map((text) => text.trim());
  expect(headerActions.indexOf("사용법")).toBeGreaterThanOrEqual(0);
  expect(headerActions.indexOf("사용법")).toBeLessThan(headerActions.indexOf("주간 리뷰"));

  const trigger = header.locator("[data-page-guide-trigger]");
  await trigger.click();
  const dialog = page.locator("[data-page-guide-dialog]");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: /사용법$/ })).toBeVisible();
  await expect(dialog.getByText("오늘 쓸 수 있는 시간과 에너지를 확인하고, 중요한 일을 배치한 뒤 하루를 정리합니다.")).toBeVisible();
  await expect(dialog.locator("ol > li")).toHaveCount(3);
  await expect(dialog.getByText("예상 시간이 없는 작업은 작업 시간 합계에서 제외됩니다.")).toBeVisible();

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
  await page.locator("[data-page-guide-trigger]").click();
  await expect(page.locator("[data-page-guide-dialog]").getByText("가족 일정과 Life OS 작업 블록을 한 시간축에서 계획하고 조정합니다.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/ledger");
  await page.locator("[data-page-guide-trigger]").click();
  await expect(page.locator("[data-page-guide-dialog]").getByText("거래를 정리하고 기간별 추이와 예산을 함께 확인합니다.")).toBeVisible();
  await expect(page.locator("[data-page-guide-dialog]").getByText("파일 가져오기는 preview를 확인하기 전까지 DB를 변경하지 않습니다.")).toBeVisible();
});

test("uses a scrollable bottom sheet without horizontal overflow on mobile", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile guide layout");
  await page.setViewportSize({ width: 390, height: 600 });

  await page.goto("/today");
  const trigger = page.locator("[data-page-guide-trigger]");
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
  const ledgerTrigger = page.locator("[data-page-guide-trigger]");
  await expect(ledgerTrigger).toBeVisible();
  expect(await ledgerTrigger.evaluate((element) => {
    const header = element.closest("header");
    return header ? header.scrollWidth <= header.clientWidth : false;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
