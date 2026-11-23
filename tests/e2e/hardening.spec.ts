import { devices, expect, request as apiRequest, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

test("recovers an Auth.js callback error on the sign-in page", async ({ page }) => {
  await page.goto("/sign-in");
  await page.goto("/api/auth/error?error=Configuration");

  await expect(page).toHaveURL(/\/sign-in\?error=Configuration$/);
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Google 로그인을 완료하지 못했습니다.",
  );
});

test("exposes OAuth disclosure pages without authentication", async ({ page }) => {
  if (process.env.E2E_SERVER_MODE === "production") {
    expect((await page.request.get("/api/v1/tasks")).status()).toBe(200);
  }
  await page.context().clearCookies();
  if (process.env.E2E_SERVER_MODE === "production") {
    expect((await page.request.get("/api/v1/tasks")).status()).toBe(401);
  }
  const publicPages = [
    { path: "/about", heading: "BASE 사용 안내" },
    { path: "/privacy", heading: "개인정보처리방침" },
    { path: "/terms", heading: "서비스 약관" },
  ];

  for (const { path, heading } of publicPages) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page).toHaveTitle(/ · BASE$/);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }

  await page.goto("/about");
  await expect(page.getByRole("link", { name: "Google 데이터 사용 확인" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "서비스 약관" }).first()).toHaveAttribute("href", "/terms");
});

test("shows a Korean recovery page for an unknown route", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/__hardening_missing_route__");

  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
  await expect(page.getByRole("link", { name: "오늘로 이동" })).toHaveAttribute("href", "/today");
  await expect(page.getByRole("link", { name: "인박스로 이동" })).toHaveAttribute("href", "/inbox");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("renders every top-level route without browser errors or horizontal overflow", async ({ page }) => {
  test.slow();
  let toolboxHealthRequests = 0;
  await page.route(/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/api\/health$/, async (route) => {
    toolboxHealthRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ status: "ok" }),
    });
  });
  const routes = [
    "/",
    "/sign-in",
    "/offline",
    "/today",
    "/inbox",
    "/tasks?view=all",
    "/upcoming",
    "/projects",
    "/calendar?view=week",
    "/ledger",
    "/ledger/recurring",
    "/ledger/loans",
    "/ledger/cards",
    "/ledger/cashflow",
    "/knowledge",
    "/career",
    "/games",
    "/tools",
    "/review",
    "/settings",
  ];
  const browserErrors: string[] = [];
  let currentRoute = routes[0];
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(`${currentRoute}: ${message.text()}`);
  });
  page.on("pageerror", (error) => browserErrors.push(`${currentRoute}: ${error.message}`));

  for (const route of routes) {
    currentRoute = route;
    const response = await page.goto(route);
    expect(response?.status(), `${route} response status`).toBeLessThan(400);
    // Streamed redirects can finish after the original document's load event.
    await page.waitForURL(route === "/" ? "/today" : route === "/upcoming" ? "/tasks?view=upcoming" : route);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect.poll(
      () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      { message: `${route} should not overflow horizontally` },
    ).toBe(true);
  }

  expect(browserErrors).toEqual([]);
  expect(toolboxHealthRequests).toBeGreaterThan(0);
});

test("recovers a task mutation after the network request fails", async ({ page }, testInfo) => {
  const title = `E2E_REQUEST_RECOVERY_${testInfo.project.name}_${Date.now()}`;
  const creation = await page.request.post("/api/v1/tasks", {
    data: { title, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as { task: { id: string } };
  let failNextPatch = true;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    await page.route(`**/api/v1/tasks/${task.id}`, async (route) => {
      if (route.request().method() === "PATCH" && failNextPatch) {
        failNextPatch = false;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await page.goto(`/tasks?view=all&q=${encodeURIComponent(title)}`);

    const completionButton = page.getByRole("button", { name: `${title} 완료 처리` });
    await completionButton.click();
    await expect(page.getByText("네트워크 연결을 확인한 뒤 다시 시도해주세요.")).toBeVisible();
    await expect(completionButton).toBeEnabled();

    await completionButton.click();
    await expect(page.getByText("작업을 완료했습니다.")).toBeVisible();
    await expect(page.getByRole("button", { name: `${title} 완료 취소` })).toBeEnabled();

    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByText("작업을 진행 상태로 되돌렸습니다.")).toBeVisible();
    await expect(page.getByRole("button", { name: `${title} 완료 처리` })).toBeEnabled();
    expect(pageErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
  }
});

test("keeps completed tasks last in the default all view and groups their history", async ({ page }, testInfo) => {
  const prefix = `E2E_COMPLETED_ORDER_${testInfo.project.name}_${Date.now()}`;
  const completedTitle = `${prefix}_A_DONE`;
  const openTitle = `${prefix}_Z_OPEN`;
  const completedCreation = await page.request.post("/api/v1/tasks", {
    data: { title: completedTitle, status: "active" },
  });
  const openCreation = await page.request.post("/api/v1/tasks", {
    data: { title: openTitle, status: "active" },
  });
  expect(completedCreation.status()).toBe(201);
  expect(openCreation.status()).toBe(201);
  const { task: completedTask } = await completedCreation.json() as {
    task: { id: string };
  };
  const { task: openTask } = await openCreation.json() as {
    task: { id: string };
  };

  try {
    const completion = await page.request.patch(`/api/v1/tasks/${completedTask.id}`, {
      data: { status: "done" },
    });
    expect(completion.ok()).toBe(true);

    await page.goto(`/tasks?view=all&q=${encodeURIComponent(prefix)}`);
    await expect(page.getByRole("button", { name: /상세 화면 열기/ })).toHaveCount(2);
    expect(
      await page.getByRole("button", { name: /상세 화면 열기/ })
        .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label"))),
    ).toEqual([
      `${openTitle} 상세 화면 열기`,
      `${completedTitle} 상세 화면 열기`,
    ]);

    await page.goto(`/tasks?view=all&sort=title&q=${encodeURIComponent(prefix)}`);
    await expect(page.getByRole("button", { name: /상세 화면 열기/ })).toHaveCount(2);
    expect(
      await page.getByRole("button", { name: /상세 화면 열기/ })
        .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label"))),
    ).toEqual([
      `${completedTitle} 상세 화면 열기`,
      `${openTitle} 상세 화면 열기`,
    ]);

    await page.goto(`/tasks?view=completed&q=${encodeURIComponent(completedTitle)}`);
    await expect(page.getByRole("main").locator('section[data-task-group="오늘"]'))
      .toContainText(completedTitle);
  } finally {
    for (const taskId of [completedTask.id, openTask.id]) {
      await page.request.delete(`/api/v1/tasks/${taskId}`).catch(() => undefined);
      await page.request.delete(`/api/v1/tasks/${taskId}?permanent=true`).catch(() => undefined);
    }
  }
});

test("moves selected tasks to the trash from the bulk toolbar", async ({ page }, testInfo) => {
  const prefix = `E2E_BULK_TRASH_${testInfo.project.name}_${Date.now()}`;
  const titles = [`${prefix}_A`, `${prefix}_B`];
  const taskIds: string[] = [];

  for (const title of titles) {
    const response = await page.request.post("/api/v1/tasks", {
      data: { title, status: "active" },
    });
    expect(response.status()).toBe(201);
    const { task } = await response.json() as { task: { id: string } };
    taskIds.push(task.id);
  }

  try {
    await page.goto(`/tasks?view=all&sort=title&q=${encodeURIComponent(prefix)}`);
    for (const title of titles) {
      await page.getByRole("checkbox", {
        name: `${title} 일괄 작업 선택`,
      }).click();
    }

    await page.getByRole("button", {
      name: "선택한 2개 작업을 휴지통으로 이동",
    }).click();
    await expect(page.getByText("2개 작업을 휴지통으로 이동했습니다."))
      .toBeVisible();
    for (const title of titles) {
      await expect(page.getByRole("main").getByText(title, { exact: true })).toHaveCount(0);
    }

    await page.goto(`/tasks?view=trash&q=${encodeURIComponent(prefix)}`);
    for (const title of titles) {
      await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
    }
  } finally {
    for (const taskId of taskIds) {
      await page.request.delete(`/api/v1/tasks/${taskId}`).catch(() => undefined);
      await page.request.delete(`/api/v1/tasks/${taskId}?permanent=true`).catch(() => undefined);
    }
  }
});

test("prioritizes the calendar grid and keeps the mobile task tray collapsed", async ({ page }, testInfo) => {
  await page.goto("/calendar?view=week");

  const main = page.getByRole("main");
  const grid = main.locator("[data-calendar-primary-grid]");
  const tray = main.locator("[data-calendar-task-tray]");
  const trayContent = main.locator("#calendar-task-tray-content");
  await expect(grid).toBeVisible();
  await expect(tray).toBeVisible();

  if (testInfo.project.name === "mobile-chromium") {
    await expect(trayContent).toBeHidden();
    await expect(tray.getByRole("button", { name: "열기", exact: true })).toHaveAttribute("aria-expanded", "false");
    const positions = await page.evaluate(() => {
      const gridElement = document.querySelector("[data-calendar-primary-grid]");
      const trayElement = document.querySelector("[data-calendar-task-tray]");
      return {
        gridTop: gridElement?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
        trayTop: trayElement?.getBoundingClientRect().top ?? Number.NEGATIVE_INFINITY,
        viewportHeight: window.innerHeight,
      };
    });
    expect(positions.gridTop).toBeLessThan(positions.trayTop);
    expect(positions.gridTop).toBeLessThan(positions.viewportHeight);
    const currentDate = grid.locator('[aria-current="date"]').first();
    await expect(currentDate).toBeVisible();
    await expect.poll(async () => currentDate.evaluate((element) => {
      const scrollContainer = element.closest("[data-calendar-time-scroll]");
      if (!scrollContainer) return false;
      const dateBounds = element.parentElement?.getBoundingClientRect();
      const scrollBounds = scrollContainer.getBoundingClientRect();
      return Boolean(
        dateBounds
        && dateBounds.left >= scrollBounds.left + 52
        && dateBounds.right <= scrollBounds.right,
      );
    }), { message: "the current date should be inside the initial mobile viewport" }).toBe(true);

    await tray.getByRole("button", { name: "열기", exact: true }).click();
    await expect(trayContent).toBeVisible();
    await expect(page.getByRole("button", { name: "접기" })).toHaveAttribute("aria-expanded", "true");
  } else {
    await expect(trayContent).toBeVisible();
    await expect(tray.getByRole("button", { name: "열기", exact: true })).toBeHidden();
  }

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("keeps primary work ahead of summaries and exposes usable mobile controls", async ({ page }, testInfo) => {
  const main = page.getByRole("main");
  await page.goto("/today");
  const todayActions = main.locator("[data-today-actions]");
  const todayStats = main.locator("[data-today-stats]");
  await expect(todayActions).toBeVisible();
  await expect(todayStats).toBeVisible();
  const todayLayout = await page.evaluate(() => ({
    actionsTop: document.querySelector("[data-today-actions]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    statsTop: document.querySelector("[data-today-stats]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    viewportHeight: window.innerHeight,
  }));

  await page.goto("/review");
  const reviewCurrent = main.locator("[data-review-current]");
  const reviewSteps = main.locator("[data-review-steps]");
  await expect(reviewCurrent).toBeVisible();
  await expect(reviewSteps).toBeVisible();
  const reviewLayout = await page.evaluate(() => ({
    currentTop: document.querySelector("[data-review-current]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    stepsTop: document.querySelector("[data-review-steps]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
  }));

  if (testInfo.project.name === "mobile-chromium") {
    expect(todayLayout.actionsTop).toBeLessThan(todayLayout.statsTop);
    expect(todayLayout.actionsTop).toBeLessThan(todayLayout.viewportHeight);
    expect(reviewLayout.currentTop).toBeLessThan(reviewLayout.stepsTop);

    await page.goto("/tasks?view=all");
    await expectMinimumTouchTarget(main.getByLabel("작업 검색").first());
    await expectMinimumTouchTarget(main.getByRole("button", { name: /^필터 열기/ }));
    await expect(main.getByLabel("프로젝트 필터")).toBeHidden();
  } else {
    expect(todayLayout.statsTop).toBeLessThan(todayLayout.actionsTop);
    expect(Math.abs(reviewLayout.stepsTop - reviewLayout.currentTop)).toBeLessThan(20);

    await page.goto("/tasks?view=all");
    await expect(main.getByLabel("프로젝트 필터")).toBeVisible();
    await expect(main.getByRole("button", { name: /^필터 열기/ })).toBeHidden();
  }

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("places a task by choosing a date and time without dragging", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const title = `E2E_TOUCH_PLACEMENT_${stamp}`;
  const creation = await page.request.post("/api/v1/tasks", {
    data: { title, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as {
    task: { id: string; userId: string };
  };
  const calendarFixture = await insertLifeOsCalendar(task.userId, stamp);
  let placementPayload: Record<string, unknown> | undefined;

  try {
    await page.route("**/api/v1/calendar/time-blocks", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      placementPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ timeBlock: { id: "e2e-time-block" } }),
      });
    });
    await page.goto("/calendar?view=week");
    if (testInfo.project.name === "mobile-chromium") {
      await page.locator("[data-calendar-task-tray]").getByRole("button", { name: "열기", exact: true }).click();
    }

    const scheduleButton = page.getByRole("button", {
      name: `${title}, 시간 선택해 배치`,
    });
    await scheduleButton.focus();
    await scheduleButton.press("Enter");
    const placementDialog = page.getByRole("dialog", { name: "작업을 캘린더에 배치" });
    await expect(placementDialog).toBeVisible();
    await expect(placementDialog.getByRole("button", { name: "이 시간에 배치" })).toBeDisabled();
    await placementDialog.getByRole("button", { name: "45분" }).click();
    await selectTime(page, "시작 시간", "10:30");
    await placementDialog.getByRole("button", { name: "이 시간에 배치" }).click();

    await expect(page.getByText("시간 블록을 만들었습니다.")).toBeVisible();
    await expect(placementDialog).toBeHidden();
    expect(placementPayload).toMatchObject({
      taskId: task.id,
      timeZone: "Asia/Seoul",
      force: false,
    });
    expect(String(placementPayload?.startsAt)).toMatch(/T01:30:00\.000Z$/);
    expect(
      new Date(String(placementPayload?.endsAt)).getTime()
      - new Date(String(placementPayload?.startsAt)).getTime(),
    ).toBe(45 * 60_000);
    const unchangedTask = await page.request.get(`/api/v1/tasks/${task.id}`);
    expect((await unchangedTask.json() as { task: { durationMinutes: number | null } }).task.durationMinutes).toBeNull();
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
    await deleteCalendarFixture(calendarFixture);
  }
});

test("creates a one-day all-day event without losing its draft to the backdrop", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const taskTitle = `E2E_CALENDAR_DIALOG_${stamp}`;
  const creation = await page.request.post("/api/v1/tasks", {
    data: { title: taskTitle, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as {
    task: { id: string; userId: string };
  };
  const calendarFixture = await insertLifeOsCalendar(task.userId, stamp);
  let eventPayload: Record<string, unknown> | undefined;

  try {
    await page.route("**/api/v1/calendar/events", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      eventPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ event: { id: "e2e-all-day-event" } }),
      });
    });
    await page.goto("/calendar?view=month");
    await page.getByRole("button", { name: "일정", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "새 일정" });
    const title = dialog.getByLabel("제목", { exact: true });
    await title.fill("건강검진");
    await dialog.getByRole("checkbox", { name: "종일 일정" }).click();

    await expect(dialog.getByRole("button", { name: "종일 일정 날짜" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "종일 일정 마지막 날" })).toHaveCount(0);
    await expect(dialog.locator('input[type="date"], input[type="datetime-local"]')).toHaveCount(0);

    await page.mouse.click(4, 4);
    await expect(dialog).toBeVisible();
    await expect(title).toHaveValue("건강검진");
    await dialog.getByRole("button", { name: "Google에 저장" }).click();

    await expect(page.getByText("일정을 만들었습니다.")).toBeVisible();
    expect(eventPayload).toMatchObject({
      summary: "건강검진",
      allDay: true,
      calendarId: calendarFixture.id,
      timeZone: "Asia/Seoul",
    });
    const startsAt = new Date(String(eventPayload?.startsAt));
    const endsAt = new Date(String(eventPayload?.endsAt));
    expect(endsAt.getTime() - startsAt.getTime()).toBe(24 * 60 * 60_000);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
    await deleteCalendarFixture(calendarFixture);
  }
});

test("keeps a timed event's end after its selected start", async ({ browser, page }, testInfo) => {
  const storageState = await page.context().storageState();
  // Keep fixture cleanup independent of browser contexts, which Playwright
  // disposes when a test times out.
  const fixtureRequest = await apiRequest.newContext({ baseURL: testInfo.project.use.baseURL, storageState });
  try {
    if (testInfo.project.name === "desktop-chromium") {
      await verifyTimedEventRange(page, testInfo.project.name, fixtureRequest, testInfo.outputPath("timed-event-desktop.png"));
      return;
    }

    test.setTimeout(60_000);
    for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
      await test.step(profile, async () => {
        const context = await browser.newContext({
          ...devices[profile],
          baseURL: testInfo.project.use.baseURL,
          storageState,
        });
        try {
          await verifyTimedEventRange(await context.newPage(), profile, fixtureRequest,
            testInfo.outputPath(profile === "Galaxy Z Fold 7 Cover" ? "timed-event-fold-cover.png" : "timed-event-fold-main.png"));
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await fixtureRequest.dispose();
  }
});

async function verifyTimedEventRange(page: Page, profile: string, fixtureRequest: APIRequestContext, screenshotPath: string) {
  const stamp = `${profile}_${Date.now()}`;
  const creation = await fixtureRequest.post("/api/v1/tasks", {
    data: { title: `E2E_TIMED_EVENT_${stamp}`, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as { task: { id: string; userId: string } };
  const calendarFixture = await insertLifeOsCalendar(task.userId, stamp);
  let eventPayload: Record<string, unknown> | undefined;

  try {
    await page.clock.setFixedTime(new Date("2026-11-20T01:00:00.000Z"));
    await page.route("**/api/v1/calendar/events", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      eventPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 201, contentType: "application/json", body: "{}" });
    });
    await page.goto("/calendar?view=month");
    await page.getByRole("button", { name: "일정", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "새 일정" });
    await dialog.getByLabel("제목", { exact: true }).fill("저녁 약속");
    await expect(dialog.getByRole("checkbox", { name: "종일 일정" })).not.toBeChecked();

    await dialog.getByRole("button", { name: "시작 날짜" }).click();
    await page.getByRole("button", { name: "2026년 11월 21일 선택" }).click();
    await expect(dialog.getByRole("button", { name: "종료 날짜" })).toHaveText("2026. 11. 21.");
    await selectTime(page, "시작 시간", "19:00");
    await expect(dialog.getByRole("button", { name: "시작 시간", exact: true })).toBeFocused();
    await expect(dialog.getByRole("button", { name: "종료 시간", exact: true })).toHaveText("오후 8:00");

    await dialog.getByRole("button", { name: "종료 날짜" }).click();
    await expect(page.getByRole("button", { name: "2026년 11월 20일 선택" })).toBeDisabled();
    await page.getByRole("button", { name: "2026년 11월 21일 선택" }).click();
    await selectTime(page, "종료 시간", "21:45");
    await selectTime(page, "시작 시간", "20:00");
    await expect(dialog.getByRole("button", { name: "종료 시간", exact: true })).toHaveText("오후 9:45");

    await selectTime(page, "시작 시간", "23:30");
    await expect(dialog.getByRole("button", { name: "종료 날짜" })).toHaveText("2026. 11. 22.");
    await expect(dialog.getByRole("button", { name: "종료 시간", exact: true })).toHaveText("오전 12:30");
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    await dialog.getByRole("button", { name: "Google에 저장" }).click();

    await expect(page.getByText("일정을 만들었습니다.")).toBeVisible();
    expect(eventPayload).toMatchObject({
      summary: "저녁 약속",
      allDay: false,
      startsAt: "2026-11-21T14:30:00.000Z",
      endsAt: "2026-11-21T15:30:00.000Z",
      timeZone: "Asia/Seoul",
    });
  } finally {
    try {
      const trashed = await fixtureRequest.delete(`/api/v1/tasks/${task.id}`);
      expect(trashed.ok()).toBe(true);
      const removed = await fixtureRequest.delete(`/api/v1/tasks/${task.id}?permanent=true`);
      expect(removed.ok()).toBe(true);
    } finally {
      await deleteCalendarFixture(calendarFixture);
    }
  }
}

test("asks for duration after dropping an unestimated task", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Pointer drag is covered in the desktop project.");
  // Keep 10:30 away from the viewport edge: DnD auto-scroll moves a cached
  // target coordinate while the pointer is traveling on the shorter viewport.
  await page.setViewportSize({ width: 1280, height: 1000 });
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const title = `DND_${Date.now().toString().slice(-9)}`;
  const creation = await page.request.post("/api/v1/tasks", {
    data: { title, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as {
    task: { id: string; userId: string };
  };
  const calendarFixture = await insertLifeOsCalendar(task.userId, stamp);
  let placementPayload: Record<string, unknown> | undefined;

  try {
    await page.route("**/api/v1/calendar/time-blocks", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      placementPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ timeBlock: { id: "e2e-dropped-time-block" } }),
      });
    });
    await page.goto("/calendar?view=week");

    const dragHandle = page.getByRole("button", {
      name: `${title}, 캘린더로 이동 후 배치 시간 선택`,
    });
    const dropSlot = page.locator(
      '[data-calendar-drop-slot][data-calendar-minute="630"]',
    ).first();
    await dragHandle.scrollIntoViewIfNeeded();
    await expect(dragHandle).toBeEnabled();
    await dragHandle.hover();
    await expect(dropSlot).toBeVisible();
    const droppedDay = await dropSlot.getAttribute("data-calendar-day");
    expect(droppedDay).not.toBeNull();

    const sourceBox = await dragHandle.boundingBox();
    const targetBox = await dropSlot.boundingBox();
    expect(sourceBox).not.toBeNull();
    expect(targetBox).not.toBeNull();
    await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceBox!.x + sourceBox!.width / 2 + 10, sourceBox!.y + sourceBox!.height / 2, { steps: 3 });
    await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps: 15 });
    await expect(dropSlot).toHaveClass(/bg-foreground\/10/);
    await page.mouse.up();

    const durationDialog = page.getByRole("dialog", { name: "소요 시간을 선택" });
    await expect(durationDialog).toBeVisible();
    await expect(durationDialog.getByLabel("시작 시간")).toHaveCount(0);
    await expect(durationDialog.getByText("배치 위치").locator("..")).toContainText("10:30");
    await expect(durationDialog.getByRole("button", { name: "이 위치에 배치" })).toBeDisabled();
    await durationDialog.getByRole("button", { name: "45분" }).click();
    await durationDialog.getByRole("button", { name: "이 위치에 배치" }).click();

    await expect(page.getByText("시간 블록을 만들었습니다.")).toBeVisible();
    expect(placementPayload).toMatchObject({
      taskId: task.id,
      startsAt: `${droppedDay}T01:30:00.000Z`,
      timeZone: "Asia/Seoul",
      force: false,
    });
    expect(
      new Date(String(placementPayload?.endsAt)).getTime()
      - new Date(String(placementPayload?.startsAt)).getTime(),
    ).toBe(45 * 60_000);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
    await deleteCalendarFixture(calendarFixture);
  }
});

test("keeps destructive confirmation recoverable and keyboard accessible", async ({ page }, testInfo) => {
  test.slow();
  const name = `E2E_DELETE_CONFIRM_${testInfo.project.name}_${Date.now()}`;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const item = {
    id: `available-${crypto.randomUUID()}`,
    date: today,
    name,
    amount: 12_345,
    kind: "expense",
    paymentMethod: "cash",
    memo: "Q-010",
  };
  const setup = await page.request.post("/api/v1/ledger/available", {
    data: item,
  });
  expect(setup.ok()).toBe(true);
  let failNextSave = true;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    await page.route(`**/api/v1/ledger/available/${item.id}`, async (route) => {
      if (route.request().method() === "PATCH" && failNextSave) {
        failNextSave = false;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await page.goto("/ledger/cashflow");

    const deleteButton = page.getByRole("button", { name: `${name} 계획 취소` });
    await deleteButton.focus();
    await deleteButton.press("Enter");
    const confirmation = page.getByRole("alertdialog", {
      name: `${name} 계획을 취소할까요?`,
    });
    await expect(confirmation).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(confirmation).toBeHidden();
    await expect(deleteButton).toBeFocused();

    await deleteButton.press("Enter");
    const confirmButton = confirmation.getByRole("button", { name: "계획 취소" });
    await confirmButton.focus();
    await confirmButton.press("Enter");
    await expect(page.getByText("네트워크 연결을 확인한 뒤 다시 시도해주세요.")).toBeVisible();
    await expect(confirmation).toBeVisible();
    await expect(confirmButton).toBeEnabled();

    await confirmButton.focus();
    await confirmButton.press("Enter");
    await expect(page.getByText("계획을 취소했습니다.")).toBeVisible();
    await expect(confirmation).toBeHidden();
    await expect(deleteButton).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(pageErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/ledger/available/${item.id}`);
  }
});

test("keeps the cashflow opening balance after reloads and stale settings saves", async ({ page }) => {
  await page.goto("/ledger/cashflow");
  const openingBalance = page.getByLabel("기초 현금", { exact: true });
  const original = Number((await openingBalance.inputValue()).replaceAll(",", ""));
  const next = original === 987_654 ? 876_543 : 987_654;
  const staleSettingsPage = await page.context().newPage();

  try {
    await staleSettingsPage.goto("/ledger");
    await staleSettingsPage.getByRole("button", { name: "예산·규칙" }).click();
    await expect(staleSettingsPage.getByRole("dialog", { name: "예산과 자동분류 규칙" })).toBeVisible();

    await openingBalance.fill(String(next));
    const responsePromise = page.waitForResponse(
      (response) => response.url().endsWith("/api/v1/ledger/settings")
        && response.request().method() === "PATCH",
    );
    await openingBalance.blur();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    await page.reload();
    await expect(page.getByLabel("기초 현금", { exact: true })).toHaveValue(next.toLocaleString("en-US"));

    const staleSaveResponsePromise = staleSettingsPage.waitForResponse(
      (response) => response.url().endsWith("/api/v1/ledger/settings")
        && response.request().method() === "PUT",
    );
    await staleSettingsPage.getByRole("button", { name: "설정 저장" }).click();
    const staleSaveResponse = await staleSaveResponsePromise;
    expect(staleSaveResponse.ok()).toBe(true);

    await page.reload();
    await expect(page.getByLabel("기초 현금", { exact: true })).toHaveValue(next.toLocaleString("en-US"));
  } finally {
    await staleSettingsPage.close();
    const restore = await page.request.patch("/api/v1/ledger/settings", {
      data: { cashReserve: original },
    });
    expect(restore.ok()).toBe(true);
  }
});

test.describe("cashflow network recovery", () => {
  // Keep request interception deterministic; the PWA tests exercise the worker separately.
  test.use({ serviceWorkers: "block" });

  test("retries the cashflow opening balance after a failed save", async ({ page }) => {
    let failNextSave = true;
    await page.route("**/api/v1/ledger/settings", async (route) => {
      if (route.request().method() === "PATCH" && failNextSave) {
        failNextSave = false;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    await page.goto("/ledger/cashflow");
    const openingBalance = page.getByLabel("기초 현금", { exact: true });
    const original = Number((await openingBalance.inputValue()).replaceAll(",", ""));
    const next = original === 765_432 ? 654_321 : 765_432;

    try {
      await openingBalance.fill(String(next));
      const failedSave = page.waitForEvent("requestfailed", (request) =>
        request.url().endsWith("/api/v1/ledger/settings") && request.method() === "PATCH",
      );
      await Promise.all([failedSave, openingBalance.blur()]);
      expect(failNextSave).toBe(false);
      await expect(page.getByText("네트워크 연결을 확인한 뒤 다시 시도해주세요.")).toBeVisible();
      await expect(openingBalance).toBeEnabled();

      const retryResponsePromise = page.waitForResponse(
        (response) => response.url().endsWith("/api/v1/ledger/settings")
          && response.request().method() === "PATCH",
      );
      await openingBalance.focus();
      await openingBalance.blur();
      const retryResponse = await retryResponsePromise;
      expect(retryResponse.ok()).toBe(true);

      await page.reload();
      await expect(page.getByLabel("기초 현금", { exact: true })).toHaveValue(next.toLocaleString("en-US"));
    } finally {
      const restore = await page.request.patch("/api/v1/ledger/settings", {
        data: { cashReserve: original },
      });
      expect(restore.ok()).toBe(true);
    }
  });
});

async function insertLifeOsCalendar(userId: string, stamp: string) {
  const client = createTestClient();
  await client.connect();
  try {
    const connectionMarker = `e2e-calendar-connection-${stamp}`;
    const connection = await client.query(
      `insert into google_connections
        (user_id, access_token_encrypted, expires_at, scope)
       values ($1, $2, now() + interval '1 hour', 'https://www.googleapis.com/auth/calendar')
       on conflict (user_id) do nothing
       returning user_id`,
      [userId, connectionMarker],
    );
    const result = await client.query<{ id: string }>(
      `insert into external_calendars
        (user_id, google_calendar_id, name, kind, access_role, color, time_zone, is_selected, is_primary, sync_state)
       values ($1, $2, $3, 'life_os', 'owner', '#7c3aed', 'Asia/Seoul', true, false, 'synced')
       returning id`,
      [userId, `e2e-life-os-${stamp}`, `E2E Life OS ${stamp}`],
    );
    return {
      id: result.rows[0].id,
      userId,
      connectionMarker,
      createdConnection: connection.rowCount === 1,
    };
  } finally {
    await client.end();
  }
}

async function deleteCalendarFixture(fixture: Awaited<ReturnType<typeof insertLifeOsCalendar>>) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from external_calendars where id = $1", [fixture.id]);
    if (fixture.createdConnection) {
      await client.query(
        "delete from google_connections where user_id = $1 and access_token_encrypted = $2",
        [fixture.userId, fixture.connectionMarker],
      );
    }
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

async function expectMinimumTouchTarget(locator: Locator, minimum = 40) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, "interactive control should have a layout box").not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(minimum);
  expect(box!.width).toBeGreaterThanOrEqual(minimum);
}

async function selectTime(page: Page, ariaLabel: string, value: string) {
  const hour = Number(value.slice(0, 2));
  const hourLabel = `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}시`;

  await page.getByRole("button", { name: ariaLabel, exact: true }).click();
  await page.getByRole("combobox", { name: `${ariaLabel} 시`, exact: true }).click();
  await page.getByRole("option", { name: hourLabel, exact: true }).click();
  await page.getByRole("combobox", { name: `${ariaLabel} 분`, exact: true }).click();
  await page.getByRole("option", { name: `${value.slice(3, 5)}분`, exact: true }).click();
  await page.getByRole("button", { name: `${ariaLabel} 적용`, exact: true }).click();
}
