import { Client } from "pg";
import { devices, expect, test, type Page } from "@playwright/test";

const GALAXY_FOLD_PROFILES = [
  { name: "Galaxy Z Fold 7 커버 화면", device: devices["Galaxy Z Fold 7 Cover"] },
  { name: "Galaxy Z Fold 7 메인 화면", device: devices["Galaxy Z Fold 7"] },
] as const;

test.describe.configure({ mode: "serial" });
test.use({ serviceWorkers: "block" });

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "Review 전용 흐름과 명시적 Galaxy Fold 매트릭스는 한 브라우저에서 검증합니다.",
  );
});

test("restores autosaved progress, requires three focus items, completes, and edits reflection", async ({ page }) => {
  test.slow();
  const userId = await resetWeeklyReviews(page);
  const main = page.getByRole("main");
  let failFirstSave = true;
  let focusTaskId: string | undefined;

  try {
    await page.route("**/api/v1/reviews/draft", async (route) => {
      if (route.request().method() !== "PUT" || !failFirstSave) {
        await route.continue();
        return;
      }
      failFirstSave = false;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "TEST_AUTOSAVE_FAILURE",
          message: "주간 리뷰 초안을 저장하지 못했습니다.",
        }),
      });
    });

    await visibleStepButton(page, 6).click();
    await main.getByLabel("잘된 점").fill("실패할 첫 입력");
    await expect.poll(() => failFirstSave).toBe(false);
    await expect(main.getByText("자동 저장하지 못했습니다.")).toBeVisible();
    await main.getByLabel("잘된 점").fill("오류 뒤에도 유지할 최신 입력");
    await expect(main.getByText("자동 저장하지 못했습니다.")).toBeVisible();
    await main.getByRole("button", { name: "재시도" }).click();
    await expect(visibleSaveState(page, "saved")).toBeVisible();
    await expect(main.getByLabel("잘된 점")).toHaveValue("오류 뒤에도 유지할 최신 입력");

    await main.getByLabel("잘된 점").fill("이번 주 자동 저장이 잘 작동했다.");
    await main.getByLabel("막힌 점").fill("테스트 데이터 정리가 필요했다.");
    await main.getByLabel("집중 과제 1").fill("첫 번째 집중 과제");
    await main.getByLabel("집중 과제 2").fill("두 번째 집중 과제");
    await expect(main.locator("[data-review-complete]")).toBeDisabled();
    await main.getByLabel("집중 과제 3").fill("세 번째 집중 과제");
    const focusResponse = page.waitForResponse((response) => response.url().endsWith("/focus-tasks") && response.request().method() === "POST");
    await main.getByRole("button", { name: "새 작업으로 만들기" }).first().click();
    focusTaskId = (await (await focusResponse).json()).review.focusTaskIds[0];
    expect(focusTaskId).toBeTruthy();
    await expect(main.getByRole("link", { name: "연결 작업 열기" })).toHaveAttribute("href", `/tasks?taskId=${focusTaskId}`);


    await visibleStepButton(page, 3).click();
    await main.getByRole("button", { name: "대상 열기" }).click();
    await expect(page).toHaveURL(/\/tasks\?view=waiting$/);

    await page.goto("/review");
    await expect(main.locator("[data-review-current]").getByText(
      "대기 작업 확인",
      { exact: true },
    )).toBeVisible();
    await visibleStepButton(page, 6).click();
    await expect(main.getByLabel("잘된 점")).toHaveValue("이번 주 자동 저장이 잘 작동했다.");
    await expect(main.getByLabel("집중 과제 3")).toHaveValue("세 번째 집중 과제");

    const completion = await page.request.patch(`/api/v1/tasks/${focusTaskId}`, { data: { status: "done" } });
    expect(completion.ok()).toBeTruthy();
    await main.locator("[data-review-complete]").click();
    await expect(main.locator("[data-review-completed-current]")).toBeVisible({ timeout: 20_000 });
    await page.reload();
    const historyCard = main.locator("[data-review-history-card]").first();
    await expect(historyCard.getByText("달성", { exact: true })).toBeVisible();
    await expect(historyCard).toContainText("이번 주 자동 저장이 잘 작동했다.");
    await expect(historyCard).toContainText("첫 번째 집중 과제");
    await expect(historyCard).toContainText("완료 작업 예상시간");
    await expect(historyCard).toContainText("예상시간 미입력");
    await expect(historyCard).toContainText("현금흐름");
    await expect(historyCard).toContainText("전주 동일 기간 지출");

    await historyCard.getByRole("button", { name: "회고 문구 수정" }).click();
    const dialog = page.getByRole("dialog", { name: /회고 수정/ });
    await expect(dialog.getByText("완료 시 확정된 집중 과제")).toBeVisible();
    await expect(dialog.getByLabel("집중 과제 1")).toHaveCount(0);
    await dialog.getByLabel("잘된 점").fill("완료 후 수정한 회고");
    await dialog.getByRole("button", { name: "저장", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(historyCard).toContainText("완료 후 수정한 회고");

    const rows = await readReviewRows(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0].completed_at).not.toBeNull();
    expect(rows[0].snapshot).toMatchObject({ version: 1 });
  } finally {
    await deleteWeeklyReviews(userId);
    if (focusTaskId) await page.request.delete(`/api/v1/tasks/${focusTaskId}`);
  }
});

test("opens review records older than twelve weeks without offering a duplicate current review", async ({ page }) => {
  test.slow();
  const userId = await resetWeeklyReviews(page);
  const main = page.getByRole("main");
  try {
    const monday = getMondayKey(getSeoulDateKey());
    for (let index = 0; index <= 12; index += 1) {
      const values = { wentWell: `보관 회고 ${index}`, blockers: "", focusItems: ["첫째", "둘째", "셋째"] as [string, string, string] };
      const draft = await insertDraft(userId, addDateKeyDays(monday, -7 * index), values);
      const completion = await page.request.post(`/api/v1/reviews/${draft.id}/complete`, {
        data: { ...values, currentStep: 5, baseUpdatedAt: draft.updated_at.toISOString() },
      });
      expect(completion.ok(), await completion.text()).toBe(true);
    }
    await page.goto("/review");
    await expect(main.locator("[data-review-history-card]")).toHaveCount(12);
    await main.getByRole("link", { name: "다음 페이지" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(main.locator("[data-review-history-card]")).toHaveCount(1);
    await expect(main.locator("[data-review-history-card]")).toContainText("보관 회고 12");
    await expect(main.locator("[data-review-completed-current]")).toBeVisible();
  } finally {
    await deleteWeeklyReviews(userId);
  }
});

test("continues an older draft through Sunday and discards another older draft with confirmation", async ({ page }) => {
  test.slow();
  const userId = await resetWeeklyReviews(page);
  const main = page.getByRole("main");
  const currentMonday = getMondayKey(getSeoulDateKey());
  const previousMonday = addDateKeyDays(currentMonday, -7);
  const earlierMonday = addDateKeyDays(currentMonday, -14);

  try {
    await insertDraft(userId, previousMonday, {
      wentWell: "지난주 이어서 완료",
      blockers: "",
      focusItems: ["지난 집중 1", "지난 집중 2", "지난 집중 3"],
    });
    await page.reload();
    await expect(main.getByText("지난 리뷰 초안을 복원했습니다.")).toBeVisible();
    await expect(main.getByLabel("잘된 점")).toHaveValue("지난주 이어서 완료");

    await main.locator("[data-review-complete]").click();
    await expect(main.getByText("지난 리뷰 초안을 복원했습니다.")).toBeHidden({ timeout: 20_000 });
    await expect(main.locator("[data-review-current]").getByText(
      "인박스 비우기",
      { exact: true },
    )).toBeVisible();
    const completedRows = await readReviewRows(userId);
    expect(completedRows).toHaveLength(1);
    expect(completedRows[0].snapshot?.period.periodEnd).toBe(addDateKeyDays(previousMonday, 6));

    await insertDraft(userId, earlierMonday, {
      wentWell: "버릴 지난 초안",
      blockers: "",
      focusItems: ["버릴 1", "버릴 2", "버릴 3"],
    });
    await page.reload();
    await expect(main.getByText("지난 리뷰 초안을 복원했습니다.")).toBeVisible();
    await main.getByRole("button", { name: "지난 초안 버리기" }).click();
    const confirmation = page.getByRole("alertdialog", { name: "지난 리뷰 초안을 버릴까요?" });
    await confirmation.getByRole("button", { name: "초안 버리기" }).click();
    await expect(main.getByText("지난 리뷰 초안을 복원했습니다.")).toBeHidden();
    expect((await readReviewRows(userId)).filter((row) => row.completed_at === null)).toHaveLength(0);
  } finally {
    await deleteWeeklyReviews(userId);
  }
});

test("stops autosave on a revision conflict until the user reloads", async ({ page }) => {
  const userId = await resetWeeklyReviews(page);
  const main = page.getByRole("main");
  let saveAttempts = 0;

  try {
    await page.route("**/api/v1/reviews/draft", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      saveAttempts += 1;
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: "REVIEW_SAVE_CONFLICT",
          message: "다른 곳에서 리뷰가 변경되었습니다.",
        }),
      });
    });

    await visibleStepButton(page, 2).click();
    await expect(main.getByText("변경 충돌로 자동 저장을 멈췄습니다.")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(300);
    expect(saveAttempts).toBe(1);

    await main.getByRole("button", { name: "새로고침" }).click();
    await expect(main.locator("[data-review-current]").getByText(
      "인박스 비우기",
      { exact: true },
    )).toBeVisible();
  } finally {
    await deleteWeeklyReviews(userId);
  }
});

test("keeps Review inputs and actions usable on Galaxy Z Fold cover and main screens", async ({
  browser,
  page,
}, testInfo) => {
  const userId = await resetWeeklyReviews(page);
  const currentMonday = getMondayKey(getSeoulDateKey());
  const baseURL = testInfo.project.use.baseURL;
  if (typeof baseURL !== "string") throw new Error("Playwright baseURL is required.");

  try {
    await insertDraft(userId, currentMonday, {
      wentWell: "Fold 입력 확인",
      blockers: "Fold 정렬 확인",
      focusItems: ["Fold 집중 1", "Fold 집중 2", "Fold 집중 3"],
    });

    for (const { name, device } of GALAXY_FOLD_PROFILES) {
      const context = await browser.newContext({
        baseURL,
        userAgent: device.userAgent,
        viewport: device.viewport,
        deviceScaleFactor: device.deviceScaleFactor,
        isMobile: device.isMobile,
        hasTouch: device.hasTouch,
      });
      try {
        const devicePage = await context.newPage();
        const main = devicePage.getByRole("main");
        await test.step(name, async () => {
          await devicePage.goto("/review");
          await expect(main.locator("[data-review-final-step]")).toBeVisible();

          const controls = main.locator(
            "[data-review-reflection-fields] textarea, [data-review-reflection-fields] input",
          );
          await expect(controls).toHaveCount(5);
          for (const control of await controls.all()) {
            await control.click();
            expect(await control.evaluate((element) => document.activeElement === element)).toBe(true);
            const box = await control.boundingBox();
            expect(box, `${name} input box`).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(device.viewport.width + 1);
          }

          await main.getByLabel("집중 과제 1").fill(`${name} 집중 과제`);
          await expect(visibleSaveState(devicePage, "saved")).toBeVisible({ timeout: 10_000 });
          const previousButton = main.locator("[data-review-current]").getByRole("button", { name: "이전", exact: true });
          const completeButton = main.locator("[data-review-complete]");
          await expect(previousButton).toBeVisible();
          await expect(completeButton).toBeVisible();
          await expect(completeButton).toBeEnabled();

          for (const button of [previousButton, completeButton]) {
            const box = await button.boundingBox();
            expect(box, `${name} button box`).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(device.viewport.width + 1);
            expect(box!.height).toBeGreaterThanOrEqual(40);
          }
          expect(
            await devicePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          ).toBe(true);
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await deleteWeeklyReviews(userId);
  }
});

function visibleStepButton(page: Page, index: number) {
  return page.getByRole("main").locator(`[data-review-step-button="${index}"]:visible`);
}

function visibleSaveState(page: Page, state: string) {
  return page.getByRole("main").locator(`[data-review-save-state="${state}"]:visible`);
}

async function resetWeeklyReviews(page: Page) {
  await page.goto("/review");
  const email = process.env.AUTH_DEV_EMAIL;
  if (!email) throw new Error("AUTH_DEV_EMAIL is required for E2E review tests.");
  const client = createTestClient();
  await client.connect();
  try {
    const result = await client.query<{ id: string }>(
      "select id from users where lower(email) = lower($1) limit 1",
      [email],
    );
    const userId = result.rows[0]?.id;
    if (!userId) throw new Error("Authenticated E2E user was not found.");
    await client.query("delete from weekly_reviews where user_id = $1", [userId]);
    await page.reload();
    return userId;
  } finally {
    await client.end();
  }
}

async function insertDraft(
  userId: string,
  weekStart: string,
  values: {
    wentWell: string;
    blockers: string;
    focusItems: [string, string, string];
  },
) {
  const client = createTestClient();
  await client.connect();
  try {
    const result = await client.query<{ id: string; updated_at: Date }>(
      `insert into weekly_reviews
        (user_id, week_start, current_step, went_well, blockers, focus_items)
       values ($1, $2, 5, $3, $4, $5::jsonb)
       returning id, updated_at`,
      [userId, weekStart, values.wentWell, values.blockers, JSON.stringify(values.focusItems)],
    );
    return result.rows[0];
  } finally {
    await client.end();
  }
}

async function readReviewRows(userId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    const result = await client.query<{
      completed_at: Date | null;
      snapshot: { version: number; period: { periodEnd: string } } | null;
    }>(
      "select completed_at, snapshot from weekly_reviews where user_id = $1 order by week_start desc",
      [userId],
    );
    return result.rows;
  } finally {
    await client.end();
  }
}

async function deleteWeeklyReviews(userId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from weekly_reviews where user_id = $1", [userId]);
  } finally {
    await client.end();
  }
}

function createTestClient() {
  const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.match(/_(test|e2e)$/)) {
    throw new Error("A dedicated E2E database is required.");
  }
  return new Client({ connectionString });
}

function getSeoulDateKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getMondayKey(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  return date.toISOString().slice(0, 10);
}

function addDateKeyDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
