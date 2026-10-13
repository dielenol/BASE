import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { Client } from "pg";

// A service worker can bypass page.route and defeat the controlled RSC delay.
const interceptedNavigationTest = test.extend({ serviceWorkers: "block" });

test("opens Today and creates an inbox task", async ({ page }, testInfo) => {
  await page.goto("/today");
  await expect(page.getByRole("main").getByRole("heading", { name: /좋은|오늘도/ })).toBeVisible();
  await page.getByRole("button", { name: "인박스에 빠르게 추가" }).click();
  const title = `E2E ${testInfo.project.name} ${Date.now()}`;
  await page.getByLabel("작업 제목").fill(title);
  await page.getByRole("button", { name: "인박스에 추가" }).click();
  await expect(page.getByText("인박스에 추가했습니다.")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByRole("main").getByText(title)).toBeVisible();
});

test("creates an inbox task from the list-level input", async ({ page }, testInfo) => {
  const title = `E2E_INLINE_${testInfo.project.name}_${Date.now()}`;

  await page.goto("/inbox");
  const captureForm = page.getByRole("main").getByRole("form", { name: "인박스 바로 추가" });
  const titleInput = captureForm.getByLabel("인박스에 바로 추가할 작업 제목");
  await titleInput.fill(title);
  await titleInput.press("Enter");

  await expect(titleInput).toBeFocused();
  await expect(titleInput).toHaveValue("");
  await expect(page.getByText("인박스에 추가했습니다.")).toBeVisible();
  await expect(page.getByRole("main").locator("[data-inbox-pending-state]")).toHaveCount(0);
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
  await cleanupTasksByTitle(title);
});

test("shows Today inbox subtasks as nested work before cascade completion", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const parentTitle = `E2E_TODAY_PARENT_${stamp}`;
  const childTitle = `E2E_TODAY_CHILD_${stamp}`;
  const grandchildTitle = `E2E_TODAY_GRANDCHILD_${stamp}`;
  const parentResponse = await page.request.post("/api/v1/tasks", {
    data: { title: parentTitle, status: "inbox", priority: 4 },
  });
  expect(parentResponse.status()).toBe(201);
  const { task: parent } = await parentResponse.json() as {
    task: { id: string };
  };
  const childResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: childTitle,
      status: "inbox",
      priority: 3,
      parentTaskId: parent.id,
    },
  });
  expect(childResponse.status()).toBe(201);
  const { task: child } = await childResponse.json() as {
    task: { id: string };
  };
  const grandchildResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: grandchildTitle,
      status: "active",
      parentTaskId: child.id,
    },
  });
  expect(grandchildResponse.status()).toBe(201);

  try {
    await page.goto("/today");
    const parentRow = page.getByRole("main").locator('[data-task-depth="0"]').filter({ hasText: parentTitle });
    const childRow = page.getByRole("main").locator('[data-task-depth="1"]').filter({ hasText: childTitle });

    await expect(parentRow).toHaveCount(1);
    await expect(childRow).toHaveCount(1);
    await expect(parentRow.locator('[data-task-relationship="subtask"]')).toHaveCount(0);
    await expect(childRow.locator('[data-task-relationship="subtask"]')).toHaveText("하위 작업");
    await expect(childRow.getByTitle(`상위 작업: ${parentTitle}`))
      .toHaveText(`상위: ${parentTitle}`);
    await expect(parentRow.locator('[data-task-completion-descendant-count="2"]'))
      .toHaveText("함께 완료할 하위 작업 2개");
    await expect(childRow.locator('[data-task-completion-descendant-count="1"]'))
      .toHaveText("함께 완료할 하위 작업 1개");

    await parentRow.getByRole("button", { name: `${parentTitle} 완료 처리` }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("하위 작업 2개도 완료 처리할까요?");
    await confirmation.getByRole("button", { name: "취소" }).click();
  } finally {
    await cleanupTasksByTitle(parentTitle);
  }
});

test("shows Today action subtasks as nested work before cascade completion", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const parentTitle = `E2E_TODAY_ACTION_PARENT_${stamp}`;
  const childTitle = `E2E_TODAY_ACTION_CHILD_${stamp}`;
  const hiddenGrandchildTitle = `E2E_TODAY_ACTION_HIDDEN_${stamp}`;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const tomorrow = new Date(`${today}T00:00:00+09:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
  const parentResponse = await page.request.post("/api/v1/tasks", {
    data: { title: parentTitle, status: "active", priority: 4, plannedOn: today },
  });
  expect(parentResponse.status()).toBe(201);
  const { task: parent } = await parentResponse.json() as { task: { id: string } };
  const childResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: childTitle,
      status: "active",
      priority: 3,
      plannedOn: today,
      parentTaskId: parent.id,
    },
  });
  expect(childResponse.status()).toBe(201);
  const { task: child } = await childResponse.json() as { task: { id: string } };
  const hiddenGrandchildResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: hiddenGrandchildTitle,
      status: "active",
      plannedOn: tomorrowKey,
      parentTaskId: child.id,
    },
  });
  expect(hiddenGrandchildResponse.status()).toBe(201);

  try {
    await page.goto("/today");
    const parentRow = page.getByRole("main").locator('[data-today-task-depth="0"]').filter({ hasText: parentTitle });
    const childRow = page.getByRole("main").locator('[data-today-task-depth="1"]').filter({ hasText: childTitle });

    await expect(parentRow).toHaveCount(1);
    await expect(childRow).toHaveCount(1);
    await expect(parentRow.locator('[data-today-task-relationship="subtask"]')).toHaveCount(0);
    await expect(childRow.locator('[data-today-task-relationship="subtask"]'))
      .toHaveText("하위 작업");
    await expect(childRow.getByTitle(`상위 작업: ${parentTitle}`))
      .toHaveText(`상위: ${parentTitle}`);
    await expect(parentRow.locator('[data-today-task-completion-descendant-count="2"]'))
      .toHaveText("함께 완료할 하위 작업 2개");
    await expect(childRow.locator('[data-today-task-completion-descendant-count="1"]'))
      .toHaveText("함께 완료할 하위 작업 1개");

    const parentLabel = parentRow.getByText(parentTitle, { exact: true });
    const childLabel = childRow.getByText(childTitle, { exact: true });
    // Streamed HTML can be attached inside a hidden Suspense segment before
    // React reveals it. Measure the rendered labels, not just matching markup.
    await expect(parentLabel).toBeVisible();
    await expect(childLabel).toBeVisible();
    const [parentTitleBox, childTitleBox] = await Promise.all([
      parentLabel.boundingBox(),
      childLabel.boundingBox(),
    ]);
    expect(parentTitleBox).not.toBeNull();
    expect(childTitleBox).not.toBeNull();
    expect(childTitleBox!.x - parentTitleBox!.x).toBeGreaterThanOrEqual(16);

    await page.getByRole("main").getByRole("button", { name: "하루 마감" }).click();
    const dayCloseDialog = page.getByRole("dialog", { name: /하루 마감/ });
    await dayCloseDialog.getByRole("button", { name: "다음" }).click();
    const dayCloseParentRow = dayCloseDialog
      .locator('[data-day-close-task-depth="0"]')
      .filter({ hasText: parentTitle });
    const dayCloseChildRow = dayCloseDialog
      .locator('[data-day-close-task-depth="1"]')
      .filter({ hasText: childTitle });
    await expect(dayCloseParentRow).toHaveCount(1);
    await expect(dayCloseChildRow).toHaveCount(1);
    await expect(dayCloseParentRow.locator('[data-today-task-completion-descendant-count="2"]'))
      .toHaveText("함께 완료할 하위 작업 2개");
    await expect(dayCloseChildRow.locator('[data-today-task-relationship="subtask"]'))
      .toHaveText("하위 작업");
    await expect(dayCloseChildRow.getByTitle(`상위 작업: ${parentTitle}`))
      .toHaveText(`상위: ${parentTitle}`);
    const [dayCloseParentBox, dayCloseChildBox] = await Promise.all([
      dayCloseParentRow.getByText(parentTitle, { exact: true }).boundingBox(),
      dayCloseChildRow.getByText(childTitle, { exact: true }).boundingBox(),
    ]);
    expect(dayCloseParentBox).not.toBeNull();
    expect(dayCloseChildBox).not.toBeNull();
    expect(dayCloseChildBox!.x - dayCloseParentBox!.x).toBeGreaterThanOrEqual(16);
    await page.keyboard.press("Escape");
    await expect(dayCloseDialog).toBeHidden();

    await parentRow.getByRole("checkbox", { name: `${parentTitle} 완료 상태` }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("하위 작업 2개도 완료 처리할까요?");
    await confirmation.getByRole("button", { name: "취소" }).click();
  } finally {
    await cleanupTasksByTitle(parentTitle);
  }
});

test("refreshes Today hierarchy after assigning a parent in task detail", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const parentTitle = `E2E_TODAY_REPARENT_PARENT_${stamp}`;
  const childTitle = `E2E_TODAY_REPARENT_CHILD_${stamp}`;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const parentResponse = await page.request.post("/api/v1/tasks", {
    data: { title: parentTitle, status: "active", plannedOn: today },
  });
  expect(parentResponse.status()).toBe(201);
  const childResponse = await page.request.post("/api/v1/tasks", {
    data: { title: childTitle, status: "active", plannedOn: today },
  });
  expect(childResponse.status()).toBe(201);

  try {
    await page.goto("/today");
    const initialChildRow = page.getByRole("main").locator('[data-today-task-depth="0"]')
      .filter({ hasText: childTitle });
    await expect(initialChildRow).toHaveCount(1);
    const detailButton = initialChildRow
      .getByRole("button", { name: `${childTitle} 상세 열기` });
    await detailButton.focus();
    await detailButton.press("Enter");

    const sheet = page.getByRole("dialog");
    await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(childTitle);
    if (testInfo.project.name === "mobile-chromium") {
      await sheet.locator('[data-task-editor-section="classification"] summary').click();
    }
    await sheet.getByRole("combobox", { name: "상위 작업" }).click();
    await page.getByPlaceholder("상위 작업 검색").fill(parentTitle);
    await page.getByRole("option", { name: parentTitle }).click();
    const saveButton = sheet.getByRole("button", { name: "저장" });
    await saveButton.scrollIntoViewIfNeeded();
    await saveButton.click({ force: testInfo.project.name === "mobile-chromium" });
    await expect(page.getByText("작업 상세를 저장했습니다.")).toBeVisible();

    const nestedChildRow = page.getByRole("main").locator('[data-today-task-depth="1"]')
      .filter({ hasText: childTitle });
    await expect(nestedChildRow).toHaveCount(1);
    await expect(nestedChildRow.locator('[data-today-task-relationship="subtask"]'))
      .toHaveText("하위 작업");
    await expect(nestedChildRow.getByTitle(`상위 작업: ${parentTitle}`))
      .toHaveText(`상위: ${parentTitle}`);
  } finally {
    await cleanupTasksByTitle(childTitle);
    await cleanupTasksByTitle(parentTitle);
  }
});

test("reopens only the parent while keeping completed descendants closed", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const parentTitle = `E2E_REOPEN_PARENT_${stamp}`;
  const childTitle = `E2E_REOPEN_CHILD_${stamp}`;
  const parentResponse = await page.request.post("/api/v1/tasks", {
    data: { title: parentTitle, status: "active" },
  });
  expect(parentResponse.status()).toBe(201);
  const { task: parent } = await parentResponse.json() as { task: { id: string } };
  const childResponse = await page.request.post("/api/v1/tasks", {
    data: { title: childTitle, status: "active", parentTaskId: parent.id },
  });
  expect(childResponse.status()).toBe(201);
  const { task: child } = await childResponse.json() as { task: { id: string } };

  try {
    const completionResponse = await page.request.patch(`/api/v1/tasks/${parent.id}`, {
      data: { status: "done", cascade: true },
    });
    expect(completionResponse.ok()).toBe(true);

    await page.goto(`/tasks?view=completed&q=${encodeURIComponent(parentTitle)}`);
    await page.getByRole("main").getByRole("button", { name: `${parentTitle} 완료 취소` }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("하위 작업 1개도 다시 열기할까요?");

    const reopenResponse = page.waitForResponse((candidate) =>
      candidate.request().method() === "PATCH"
      && candidate.url().endsWith(`/api/v1/tasks/${parent.id}`),
    );
    await confirmation.getByRole("button", { name: "이 작업만 다시 열기" }).click();
    expect((await reopenResponse).ok()).toBe(true);

    const [parentState, childState] = await Promise.all([
      page.request.get(`/api/v1/tasks/${parent.id}`),
      page.request.get(`/api/v1/tasks/${child.id}`),
    ]);
    expect((await parentState.json()).task).toMatchObject({ status: "active" });
    expect((await childState.json()).task).toMatchObject({ status: "done" });
  } finally {
    await page.request.delete(`/api/v1/tasks/${parent.id}?cascade=true`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${parent.id}?permanent=true&cascade=true`).catch(() => undefined);
  }
});

test("moves a task to the trash from its detail sheet", async ({ page }, testInfo) => {
  const title = `E2E_DETAIL_DELETE_${testInfo.project.name}_${Date.now()}`;
  const response = await page.request.post("/api/v1/tasks", {
    data: { title, status: "active" },
  });
  expect(response.status()).toBe(201);

  try {
    await page.goto(`/tasks?view=all&q=${encodeURIComponent(title)}`);
    await page.getByRole("main").getByText(title, { exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(title);

    const deleteButton = sheet.getByRole("button", { name: "작업 삭제" });
    await deleteButton.scrollIntoViewIfNeeded();
    await deleteButton.click({ force: testInfo.project.name === "mobile-chromium" });
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText(title);

    const deletionResponse = page.waitForResponse((candidate) =>
      candidate.request().method() === "DELETE"
      && candidate.url().includes(`/api/v1/tasks/`),
    );
    await confirmation.getByRole("button", { name: "휴지통으로 이동" }).click();
    expect((await deletionResponse).ok()).toBe(true);

    await expect(page.getByText("작업을 휴지통으로 이동했습니다.")).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("main").getByText(title, { exact: true })).toHaveCount(0);
  } finally {
    await cleanupTasksByTitle(title);
  }
});

test("chooses and shows a representative icon for a project", async ({ page }, testInfo) => {
  const name = `E2E_PROJECT_ICON_${testInfo.project.name}_${Date.now()}`;

  try {
    await page.goto("/projects");
    await page.getByRole("main").getByRole("button", { name: "프로젝트", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("이름").fill(name);
    await dialog.getByRole("button", { name: "대표 아이콘: 게임" }).click();
    await expect(dialog.getByRole("button", { name: "대표 아이콘: 게임" }))
      .toHaveAttribute("aria-pressed", "true");

    const creationResponse = page.waitForResponse((response) =>
      response.request().method() === "POST"
      && response.url().includes("/api/v1/projects"),
    );
    await dialog.getByRole("button", { name: "만들기" }).click();
    expect((await creationResponse).status()).toBe(201);
    await expect(page.getByText("프로젝트를 만들었습니다.")).toBeVisible();

    const projectCard = page.getByRole("main").getByRole("link", { name: new RegExp(name) });
    await expect(projectCard).toBeVisible();
    await expect(projectCard.locator('[data-project-icon="game"]')).toBeVisible();
  } finally {
    await cleanupProjectsByName(name);
  }
});

test("groups projects by status in a fixed visual order", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}_${Date.now()}`;
  const fixtures = [
    { status: "active", name: `E2E_PROJECT_ACTIVE_${stamp}` },
    { status: "on_hold", name: `E2E_PROJECT_HOLD_${stamp}` },
    { status: "completed", name: `E2E_PROJECT_DONE_${stamp}` },
    { status: "archived", name: `E2E_PROJECT_ARCHIVED_${stamp}` },
  ] as const;

  try {
    for (const fixture of fixtures) {
      const creation = await page.request.post("/api/v1/projects", {
        data: { name: fixture.name },
      });
      expect(creation.status()).toBe(201);
      const { project } = await creation.json() as { project: { id: string } };
      if (fixture.status !== "active") {
        const update = await page.request.patch(`/api/v1/projects/${project.id}`, {
          data: { status: fixture.status },
        });
        expect(update.ok()).toBe(true);
      }
    }

    await page.goto("/projects");
    const groups = page.getByRole("main").locator("[data-project-status-group]");
    await expect(groups).toHaveCount(4);
    expect(await groups.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-project-status-group")),
    )).toEqual(["active", "on_hold", "completed", "archived"]);
    expect(await groups.getByRole("heading", { level: 2 }).allTextContents())
      .toEqual(["진행 중", "보류", "완료", "보관"]);

    for (const fixture of fixtures) {
      const group = page.getByRole("main").locator(`[data-project-status-group="${fixture.status}"]`);
      await expect(group.getByText(fixture.name, { exact: true })).toBeVisible();
      await expect(group.locator(`[data-project-status-badge="${fixture.status}"]`).first())
        .toBeVisible();
    }
    const badgeColors = await Promise.all(fixtures.map((fixture) =>
      page.getByRole("main").locator(`[data-project-status-badge="${fixture.status}"]`).first()
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    ));
    expect(new Set(badgeColors).size).toBe(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  } finally {
    await cleanupProjectsByNames(fixtures.map((fixture) => fixture.name));
  }
});

test("shows a pending inbox row until delayed creation is reflected", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Inbox synchronization flow is viewport-independent");
  const title = `E2E_PENDING_${Date.now()}`;
  const postGate = createDeferred();
  const refreshGate = createDeferred();
  let delayRefresh = false;

  await page.route("**/api/v1/tasks", async (route) => {
    if (route.request().method() === "POST") await postGate.promise;
    await route.continue();
  });
  await page.route("**/inbox*", async (route) => {
    if (delayRefresh && route.request().headers().rsc === "1") await refreshGate.promise;
    await route.continue();
  });

  await page.goto("/inbox");
  delayRefresh = true;
  await page.getByRole("button", { name: "인박스에 빠르게 추가" }).click();
  await page.getByRole("dialog").getByLabel("작업 제목").fill(title);
  await page.getByRole("button", { name: "인박스에 추가" }).click();

  // Capture is already durable in IndexedDB while its first POST is awaiting the network.
  const pendingRow = page.getByRole("main").locator('[data-inbox-pending-state="syncing"]');
  await expect(pendingRow).toContainText(title);
  await expect(pendingRow).toContainText("동기화 중");
  await expect(pendingRow.locator("[data-inbox-sync-spinner=true]")).toBeVisible();

  const creationResponse = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().includes("/api/v1/tasks"),
  );
  postGate.resolve();
  expect((await creationResponse).status()).toBe(201);
  await expect(page.getByRole("main").locator('[data-inbox-pending-state="refreshing"]')).toContainText("목록 반영 중");

  refreshGate.resolve();
  await expect(page.getByRole("main").locator("[data-inbox-pending-state]")).toHaveCount(0);
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
  await cleanupTasksByTitle(title);
});

test("flushes one queued inbox task after reconnecting", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Offline synchronization flow is viewport-independent");
  const title = `E2E_OFFLINE_${Date.now()}`;
  const flushGate = createDeferred();
  const refreshGate = createDeferred();

  await page.goto("/inbox");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "인박스에 빠르게 추가" }).click();
  await page.getByRole("dialog").getByLabel("작업 제목").fill(title);
  await page.getByRole("button", { name: "인박스에 추가" }).click();
  await expect(page.getByRole("main").locator('[data-inbox-pending-state="queued"]')).toContainText("동기화 대기");

  let taskPostCount = 0;
  await page.route("**/api/v1/tasks", async (route) => {
    if (route.request().method() === "POST") {
      taskPostCount += 1;
      await flushGate.promise;
    }
    await route.continue();
  });
  await page.route("**/inbox*", async (route) => {
    if (route.request().headers().rsc === "1") await refreshGate.promise;
    await route.continue();
  });

  const creationResponse = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().includes("/api/v1/tasks"),
  );
  await page.context().setOffline(false);
  await expect(page.getByRole("main").locator('[data-inbox-pending-state="syncing"]')).toContainText("동기화 중");
  flushGate.resolve();
  expect((await creationResponse).status()).toBe(201);
  await expect(page.getByRole("main").locator('[data-inbox-pending-state="refreshing"]')).toContainText("목록 반영 중");

  refreshGate.resolve();
  await expect(page.getByRole("main").locator("[data-inbox-pending-state]")).toHaveCount(0);
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
  expect(taskPostCount).toBe(1);
  expect(await countTasksByTitle(title)).toBe(1);
  await cleanupTasksByTitle(title);
});

// Each case owns a fresh page and one interception lifecycle. Repeatedly
// disabling/re-enabling interception on the same page can let RSC requests
// bypass the next delay gate, even after page.route has resolved.
for (const navigation of [
  {
    name: "inbox",
    startingPath: "/today",
    expectedPath: "/inbox",
    link: (page: Page) => page.getByRole("navigation", { name: "주 내비게이션" }).getByRole("link", { name: "인박스" }),
  },
  {
    name: "tasks today tab",
    startingPath: "/tasks?view=all",
    expectedPath: "/tasks?view=today",
    link: (page: Page) => page.getByRole("main").getByRole("link", { name: "오늘", exact: true }),
  },
  {
    name: "calendar month tab",
    startingPath: "/calendar?view=week",
    expectedPath: "/calendar?view=month",
    link: (page: Page) => page.getByRole("main").getByRole("link", { name: "월", exact: true }),
  },
  {
    name: "ledger cashflow tab",
    startingPath: "/ledger",
    expectedPath: "/ledger/cashflow",
    link: (page: Page) => page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "가용현금" }),
  },
]) {
  interceptedNavigationTest(`shows route loading feedback for main and tab navigation: ${navigation.name}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Desktop navigation owns the representative link checks");
    await verifyDelayedNavigation(page, navigation.link(page), navigation.startingPath, navigation.expectedPath);
  });
}

test("renders calendar views and mobile navigation", async ({ page }, testInfo) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("hydrated")) {
      hydrationErrors.push(message.text());
    }
  });
  await page.goto("/calendar?view=month");
  await expect(page.getByRole("main").getByRole("heading", { name: /년.*월/ })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await expect(page.getByRole("navigation", { name: "모바일 주 내비게이션" })).toBeVisible();
    await page.getByRole("button", { name: "더보기" }).click();
    await expect(page.getByRole("link", { name: "가계" })).toBeVisible();
    await expect(page.getByRole("link", { name: "설정" })).toBeVisible();
    await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  } else {
    await expect(page.getByRole("navigation", { name: "주 내비게이션" })).toBeVisible();
  }
  expect(hydrationErrors).toEqual([]);
});

test("skips the repeated navigation to the page content from the keyboard", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Keyboard navigation starts from the desktop sidebar");
  await page.goto("/today");
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();

  const skipLink = page.getByRole("link", { name: "본문으로 건너뛰기" });
  await page.keyboard.press("Tab");
  await expect(skipLink).toBeFocused();
  // It rests above the viewport and slides in only while focused.
  await expect.poll(async () => (await skipLink.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);

  await page.keyboard.press("Enter");
  const main = page.getByRole("main");
  await expect(main).toBeFocused();
  expect(new URL(page.url()).hash).toBe("");

  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() => document.getElementById("app-main")?.contains(document.activeElement) ?? false)).toBe(true);
  await expect(main).not.toHaveAttribute("tabindex");
});

test("organizes inbox work, traverses task details, and completes project review", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const projectName = `E2E_FLOW_PROJECT_${stamp}`;
  const taskPrefix = `E2E_FLOW_TASK_${stamp}`;
  const projectResponse = await page.request.post("/api/v1/projects", {
    data: {
      name: projectName,
      description: "상세 정리부터 주간 검토까지 확인합니다.",
      color: "#2563eb",
      reviewIntervalDays: 7,
    },
  });
  expect(projectResponse.status()).toBe(201);
  const { project } = await projectResponse.json() as {
    project: { id: string; userId: string };
  };
  await prepareReviewFixture(project.userId, project.id);

  const firstTitle = `${taskPrefix}_A`;
  const secondTitle = `${taskPrefix}_B`;
  for (const title of [firstTitle, secondTitle]) {
    const response = await page.request.post("/api/v1/tasks", {
      data: { title, status: "inbox" },
    });
    expect(response.status()).toBe(201);
  }

  await page.goto(`/tasks?view=all&sort=title&q=${encodeURIComponent(taskPrefix)}`);
  await page.getByRole("main").getByText(firstTitle, { exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(firstTitle);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(secondTitle);

  await sheet.getByLabel("상태").click();
  await page.getByRole("option", { name: "진행" }).click();
  await sheet.getByLabel("프로젝트").click();
  await page.getByPlaceholder("프로젝트 검색").fill(projectName);
  await page.getByRole("option", { name: projectName }).click();
  await sheet.getByLabel("계획일").click();
  const calendar = page.locator("[data-date-picker-calendar]");
  await calendar.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(calendar).toBeHidden();
  await sheet.getByLabel("예상 시간(분)").fill("30");
  const saveButton = sheet.getByRole("button", { name: "저장" });
  await saveButton.scrollIntoViewIfNeeded();
  await saveButton.click({ force: testInfo.project.name === "mobile-chromium" });
  await expect(page.getByText("작업 상세를 저장했습니다.")).toBeVisible();

  await page.goto(`/projects/${project.id}`);
  await expect(page.getByRole("main").getByText(secondTitle, { exact: true })).toBeVisible();
  const projectLayout = await page.getByRole("main").evaluate((main) => ({
    tasksTop: main.querySelector("[data-project-tasks]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    metricsTop: main.querySelector("[data-project-metrics]")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
  }));
  if (testInfo.project.name === "mobile-chromium") {
    expect(projectLayout.tasksTop).toBeLessThan(projectLayout.metricsTop);
  } else {
    expect(projectLayout.metricsTop).toBeLessThan(projectLayout.tasksTop);
  }
  await page.goto("/review");
  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("main").locator("[data-review-steps] summary").click();
  }
  await page.getByRole("main").getByRole("button", { name: /프로젝트 점검/ }).click();
  await expect(page.getByRole("main").getByText(projectName, { exact: true })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "검토 완료" }).click();
  await expect(page.getByText("검토를 완료하고 다음 프로젝트로 이동했습니다.")).toBeVisible();
  await expect(page.getByRole("main").getByText(projectName, { exact: true })).toHaveCount(0);

  await cleanupWorkflowFixture(project.userId, project.id, taskPrefix);
});

test("rolls a nested daily routine one occurrence at a time", async ({ page }, testInfo) => {
  const main = page.getByRole("main");
  const prefix = `E2E_ROUTINE_${testInfo.project.name}_${Date.now()}`;
  const rootTitle = `${prefix}_운동`;
  const childTitle = `${prefix}_턱걸이`;
  const grandchildTitle = `${prefix}_세트기록`;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const rootResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: rootTitle,
      status: "active",
      plannedOn: today,
      durationMinutes: 30,
    },
  });
  expect(rootResponse.status()).toBe(201);
  const { task: root } = await rootResponse.json() as {
    task: { id: string; userId: string };
  };
  const childResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: childTitle,
      status: "active",
      parentTaskId: root.id,
    },
  });
  expect(childResponse.status()).toBe(201);
  const { task: child } = await childResponse.json() as {
    task: { id: string };
  };
  const grandchildResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: grandchildTitle,
      status: "active",
      parentTaskId: child.id,
    },
  });
  expect(grandchildResponse.status()).toBe(201);
  const { task: grandchild } = await grandchildResponse.json() as {
    task: { id: string };
  };

  try {
    await page.goto(`/tasks?view=all&q=${encodeURIComponent(prefix)}&sort=title`);
    await expect(main.getByText(rootTitle, { exact: true })).toBeVisible();
    await expect(main.getByText(childTitle, { exact: true })).toBeVisible();
    await expect(main.getByText(grandchildTitle, { exact: true })).toBeVisible();
    await expect(main.locator(`[data-task-depth="0"]`).filter({ hasText: rootTitle })).toHaveCount(1);
    await expect(main.locator(`[data-task-depth="1"]`).filter({ hasText: childTitle })).toHaveCount(1);
    await expect(main.locator(`[data-task-depth="2"]`).filter({ hasText: grandchildTitle })).toHaveCount(1);

    const todayTab = main.getByRole("link", { name: "오늘" });
    await todayTab.hover();
    await expect(todayTab).toHaveAttribute("data-prefetch-mode", "full");

    await main.getByRole("button", { name: `${rootTitle} 상세 열기` }).click();
    const sheet = page.getByRole("dialog");
    if (testInfo.project.name === "mobile-chromium") {
      await sheet.locator('[data-task-editor-section="recurrence"] summary').click();
    }
    await expect(sheet.getByRole("button", { name: "반복 안 함" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect(sheet.getByLabel("주기")).toHaveCount(0);
    await sheet.getByRole("button", { name: "반복 설정" }).click();
    await expect(sheet.getByRole("button", { name: "반복 설정" }))
      .toHaveAttribute("aria-pressed", "true");
    await sheet.getByRole("button", { name: "매일" }).click();
    await sheet.getByRole("button", { name: "반복 시작" }).click();
    await expect(page.getByText("현재 작업을 첫 반복 회차로 설정했습니다.")).toBeVisible();
    await expect(sheet.getByText("열린 회차는 하나만 유지합니다.", { exact: false })).toBeVisible();
    await expect(sheet.getByText("반복 중", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await todayTab.click();
    await expect(page).toHaveURL(/\/tasks\?view=today/);
    const recurringTodayRow = main.locator(`[data-task-depth="0"]`).filter({ hasText: rootTitle });
    await expect(recurringTodayRow).toHaveCount(1);
    await expect(recurringTodayRow.getByLabel("반복 일정 매일"))
      .toHaveText("매일");

    await page.goto("/today");
    await expect(main.getByText(rootTitle, { exact: true })).toBeVisible();
    await expect(main.getByText(childTitle, { exact: true })).toBeVisible();
    await expect(main.getByText(grandchildTitle, { exact: true })).toBeVisible();
    const completionResponse = page.waitForResponse((response) =>
      response.request().method() === "PATCH"
      && response.url().includes(`/api/v1/tasks/${grandchild.id}`),
    );
    await main.getByRole("checkbox", { name: `${grandchildTitle} 루틴 완료 상태` }).click();
    expect((await completionResponse).ok()).toBe(true);
    await expect(page.getByText("루틴 항목을 완료했습니다.")).toBeVisible();

    await expect(main.getByText(rootTitle, { exact: true })).toBeVisible();
    await expect(main.getByRole("checkbox", { name: `${rootTitle} 완료 상태` }))
      .not.toBeChecked();
    await expect(main.getByRole("checkbox", { name: `${childTitle} 루틴 완료 상태` }))
      .not.toBeChecked();
    await expect(main.getByRole("checkbox", { name: `${grandchildTitle} 루틴 완료 상태` }))
      .toBeChecked();

    const [rootState, childState, grandchildState] = await Promise.all([
      page.request.get(`/api/v1/tasks/${root.id}`),
      page.request.get(`/api/v1/tasks/${child.id}`),
      page.request.get(`/api/v1/tasks/${grandchild.id}`),
    ]);
    expect((await rootState.json()).task).toMatchObject({ status: "active" });
    expect((await childState.json()).task).toMatchObject({ status: "active" });
    expect((await grandchildState.json()).task).toMatchObject({ status: "done" });

    const parentCompletionResponse = page.waitForResponse((response) =>
      response.request().method() === "PATCH"
      && response.url().includes(`/api/v1/tasks/${root.id}`)
      && response.ok(),
    );
    await main.getByRole("checkbox", { name: `${rootTitle} 완료 상태` }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText("하위 작업 1개도 완료 처리할까요?");
    await confirmation.getByRole("button", { name: "모두 완료" }).click();
    expect((await parentCompletionResponse).ok()).toBe(true);

    await page.goto(`/tasks?view=upcoming&q=${encodeURIComponent(prefix)}`);
    await expect(main.getByText(rootTitle, { exact: true })).toHaveCount(1);
    await expect(main.getByText(childTitle, { exact: true })).toHaveCount(0);
  } finally {
    await cleanupRoutineFixture(root.userId, prefix);
  }
});

async function prepareReviewFixture(userId: string, projectId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query(
      "delete from tasks where user_id = $1 and title like 'E2E_FLOW_TASK_%'",
      [userId],
    );
    await client.query(
      "delete from projects where user_id = $1 and name like 'E2E_FLOW_PROJECT_%' and id <> $2",
      [userId, projectId],
    );
    await client.query(
      "update projects set created_at = now() - interval '8 days', position = -1000000000 where id = $1 and user_id = $2",
      [projectId, userId],
    );
  } finally {
    await client.end();
  }
}

async function cleanupWorkflowFixture(userId: string, projectId: string, taskPrefix: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from tasks where user_id = $1 and title like $2", [userId, `${taskPrefix}%`]);
    await client.query("delete from projects where id = $1 and user_id = $2", [projectId, userId]);
  } finally {
    await client.end();
  }
}

async function cleanupRoutineFixture(userId: string, prefix: string) {
  const client = createTestClient();
  await client.connect();
  try {
    const seriesRows = await client.query<{ series_id: string }>(
      "select distinct series_id from tasks where user_id = $1 and title like $2 and series_id is not null",
      [userId, `${prefix}%`],
    );
    await client.query(
      "delete from tasks where user_id = $1 and title like $2",
      [userId, `${prefix}%`],
    );
    if (seriesRows.rows.length > 0) {
      await client.query(
        "delete from task_series where user_id = $1 and id = any($2::uuid[])",
        [userId, seriesRows.rows.map((row) => row.series_id)],
      );
    }
  } finally {
    await client.end();
  }
}

async function verifyDelayedNavigation(page: Page, link: Locator, startingPath: string, expectedPath: string) {
  const responseGate = createDeferred();
  let blockedRequests = 0;
  const routeHandler = async (route: Route) => {
    if (route.request().headers().rsc === "1" && matchesExpectedPath(route.request().url(), expectedPath)) {
      blockedRequests += 1;
      await responseGate.promise;
    }
    await route.continue();
  };
  await page.route("**/*", routeHandler);

  try {
    // Install before navigation so production prefetch cannot warm the target
    // before this controlled delay is in place.
    await page.goto(startingPath);
    await link.click({ noWaitAfter: true });
    await expect.poll(() => blockedRequests).toBeGreaterThan(0);
    // loading.tsx can commit immediately, ending useLinkStatus.pending while
    // destination data is still blocked. The route fallback must cover that gap.
    await expect(page.locator("[data-route-loading=true]:visible").first()).toBeVisible({ timeout: 500 });

    responseGate.resolve();
    await expect(page).toHaveURL((url) => matchesExpectedPath(url.toString(), expectedPath));
    await expect(page.locator("[data-route-loading=true]")).toHaveCount(0);
  } finally {
    responseGate.resolve();
    // This test owns its page's only route handler. Wait for held requests to
    // finish instead of racing unroute with their route.continue calls.
    await page.unrouteAll({ behavior: "wait" });
  }
}

function matchesExpectedPath(actualUrl: string, expectedPath: string) {
  const actual = new URL(actualUrl);
  const expected = new URL(expectedPath, "http://life-os.local");
  return actual.pathname === expected.pathname && [...expected.searchParams].every(
    ([key, value]) => actual.searchParams.get(key) === value,
  );
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

async function countTasksByTitle(title: string) {
  const client = createTestClient();
  await client.connect();
  try {
    const result = await client.query<{ count: number }>(
      "select count(*)::int as count from tasks where title = $1",
      [title],
    );
    return result.rows[0]?.count ?? 0;
  } finally {
    await client.end();
  }
}

async function cleanupTasksByTitle(title: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from tasks where title = $1", [title]);
  } finally {
    await client.end();
  }
}

async function cleanupProjectsByName(name: string) {
  await cleanupProjectsByNames([name]);
}

async function cleanupProjectsByNames(names: readonly string[]) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from projects where name = any($1::text[])", [names]);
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
