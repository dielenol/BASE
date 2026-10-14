import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

const foldProfiles = [
  { name: "Galaxy Z Fold cover", suffix: "fold-cover", viewport: { width: 344, height: 882 } },
  { name: "Galaxy Z Fold main", suffix: "fold-main", viewport: { width: 768, height: 882 } },
] as const;
const galaxyUserAgent = "Mozilla/5.0 (Linux; Android 14; SM-F956B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

for (const profile of foldProfiles) {
  test.describe(profile.name, () => {
    test.use({ viewport: profile.viewport, isMobile: true, hasTouch: true, userAgent: galaxyUserAgent, deviceScaleFactor: 2, serviceWorkers: "block" });
    test("wraps growth controls and preserves editor keyboard, disabled and focus behavior", async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      // These explicit mobile contexts run once each, independently of the slab-phone project.
      test.skip(testInfo.project.name !== "desktop-chromium", "Fold contexts are tested only in the desktop project to avoid a duplicated device matrix.");
      await page.goto("/goals");
      await expect(page.getByRole("heading", { name: "목표", exact: true })).toBeVisible();
      await assertNoPageOverflow(page);
      await verifyGoalEditor(page, testInfo, profile.suffix);

      await page.goto("/habits");
      await expect(page.getByRole("heading", { name: "습관", exact: true })).toBeVisible();
      await assertNoPageOverflow(page);
      const habitTrigger = page.getByRole("button", { name: "습관 연결", exact: true });
      await habitTrigger.focus(); await habitTrigger.press("Enter");
      const habitDialog = page.getByRole("dialog", { name: "반복 작업을 습관으로 연결", exact: true });
      await expect(habitDialog).toBeVisible();
      if (await habitDialog.getByLabel("반복 작업", { exact: true }).count()) {
        await expect(habitDialog.getByLabel("반복 작업", { exact: true })).toBeVisible();
        await expect(habitDialog.getByLabel("연결 목표", { exact: true })).toBeVisible();
        await expect(habitDialog.getByLabel("이번 주 목표 일수", { exact: true })).toBeVisible();
      } else {
        await expect(habitDialog.getByRole("link", { name: "반복 작업 열기", exact: true })).toBeVisible();
        await expect(habitDialog.getByRole("button", { name: "연결", exact: true })).toBeDisabled();
      }
      await assertContained(habitDialog, page);
      await page.keyboard.press("Escape");
      await expect(habitDialog).toHaveCount(0); await expect(habitTrigger).toBeFocused();

      await page.goto("/reports?period=weekly");
      await expect(page.getByRole("heading", { name: "통합 리포트", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "주간", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("link", { name: "월간", exact: true })).toBeVisible();
      await assertNoPageOverflow(page);
      await screenshot(page, testInfo, `${profile.suffix}-report`);
      await page.getByRole("link", { name: "월간", exact: true }).click();
      await expect(page).toHaveURL(/period=monthly/); await assertNoPageOverflow(page);

      await page.goto("/planning");
      await expect(page.getByRole("heading", { name: "주간 배치", exact: true })).toBeVisible();
      await expect(page.getByLabel("배치 기간", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "시간·캘린더 설정", exact: true })).toBeVisible();
      const preview = page.getByRole("button", { name: "배치 미리보기", exact: true });
      if (await preview.isDisabled()) {
        await expect(page.locator("main").getByRole("status").first()).toBeVisible();
        await expect(page.locator("main").getByRole("status").first()).not.toHaveText("");
      } else {
        await page.route("**/api/v1/planning/preview", (route) => route.fulfill({ json: { preview: { token: "responsive-preview", timeZone: "Asia/Seoul", period: { start: "2026-10-13", end: "2026-10-19" }, proposals: [], skipped: [] } } }));
        await preview.click();
        await expect(page.getByRole("button", { name: "선택한 0개 배치 적용", exact: true })).toBeDisabled();
        await page.unroute("**/api/v1/planning/preview");
      }
      await assertNoPageOverflow(page);

      await page.goto("/settings/recovery");
      await expect(page.getByRole("heading", { name: "복구함", exact: true })).toBeVisible();
      await expect(page.getByText("오프라인 인박스 복구", { exact: true })).toBeVisible();
      await expect(page.getByText("캘린더 변경 복구", { exact: true })).toBeVisible();
      await assertNoPageOverflow(page);
      await screenshot(page, testInfo, `${profile.suffix}-recovery`);

      await page.goto("/search?q=브라우저&type=learning");
      await expect(page.getByRole("heading", { name: "전체 검색", level: 1, exact: true })).toBeVisible();
      const kinds = page.getByRole("navigation", { name: "검색 종류", exact: true });
      await expect(kinds.getByRole("link")).toHaveCount(11);
      await expect(kinds.getByRole("link", { name: "학습", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(kinds.getByRole("link", { name: "습관", exact: true })).toBeVisible();
      await expect(kinds.getByRole("link", { name: "커리어", exact: true })).toHaveAttribute("href", /type=career/);
      await expect(kinds.getByRole("link", { name: "커리어", exact: true })).toBeVisible();
      await assertContained(kinds, page); await assertNoPageOverflow(page);
      await kinds.getByRole("link", { name: "가계", exact: true }).click();
      await expect(page).toHaveURL(/type=ledger/);
      await expect(page.getByLabel("검색어", { exact: true })).toHaveValue("브라우저");
      await assertNoPageOverflow(page);
    });
  });
}

async function verifyGoalEditor(page: Page, testInfo: TestInfo, suffix: string) {
  const trigger = page.getByRole("button", { name: "새 목표", exact: true });
  await trigger.focus(); await trigger.press("Enter");
  const editor = page.getByRole("dialog", { name: "새 목표", exact: true });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel("목표 이름", { exact: true })).toBeFocused();
  for (const label of ["목표 이름", "완료 기준", "영역", "목표일", "진행률 (%)", "목표 상태"]) await expect(editor.getByLabel(label, { exact: true })).toBeVisible();
  await expect(editor.getByText("연결 프로젝트 (여러 개 선택)", { exact: true })).toBeVisible();
  await expect(editor.getByRole("button", { name: "목표 저장", exact: true })).toBeDisabled();
  await assertContained(editor, page);
  await editor.getByLabel("목표 이름", { exact: true }).fill("접힌 화면과 펼친 화면에서 여러 프로젝트를 연결하는 장기 목표");
  await editor.getByLabel("완료 기준", { exact: true }).fill("긴 내용이 있어도 레이블과 입력 영역, 저장·취소 동작이 화면 안에서 읽히는지 확인합니다.");
  await expect(editor.getByRole("button", { name: "목표 저장", exact: true })).toBeEnabled();
  await screenshot(page, testInfo, `${suffix}-goal-dialog`);
  let releaseSave!: () => void;
  const heldSave = new Promise<void>((resolve) => { releaseSave = resolve; });
  await page.route("**/api/v1/goals", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await heldSave;
    return route.fulfill({ status: 503, json: { error: "RESPONSIVE_TEST_FAILURE", message: "목표를 저장하지 못했습니다." } });
  });
  try {
    await editor.getByRole("button", { name: "목표 저장", exact: true }).click();
    await expect(editor.getByRole("button", { name: "저장 중…", exact: true })).toBeDisabled();
    for (const label of ["목표 이름", "완료 기준", "영역", "목표일", "진행률 (%)", "목표 상태"]) await expect(editor.getByLabel(label, { exact: true })).toBeDisabled();
    await expect(editor.getByRole("button", { name: "취소", exact: true })).toBeDisabled();
    releaseSave();
    await expect(editor.getByRole("button", { name: "목표 저장", exact: true })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(trigger).toBeFocused();
  } finally {
    releaseSave();
    await page.unroute("**/api/v1/goals");
  }
}
async function assertNoPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}
async function assertContained(locator: Locator, page: Page) {
  const width = page.viewportSize()!.width;
  const box = await locator.boundingBox(); expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1); expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
  expect(await locator.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
}
async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
}
