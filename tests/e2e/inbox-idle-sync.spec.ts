import { randomUUID } from "node:crypto";

import { expect, test, type Page, type Request, type TestInfo } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("does not repeatedly open IndexedDB for an empty inbox queue", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Inbox queue scheduling is viewport-independent");

  await page.addInitScript(() => {
    const state = { opens: 0, reads: 0 };
    Object.defineProperty(window, "__inboxQueueProbe", { value: state });
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, version) {
      if (name === "life-os-offline") state.opens += 1;
      return open.call(this, name, version);
    };
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...args) {
      if (this.transaction.db.name === "life-os-offline") state.reads += 1;
      return getAll.apply(this, args);
    };
  });
  await page.clock.install();
  await page.goto("/inbox");
  const queueActivity = () => page.evaluate(() =>
    Reflect.get(window, "__inboxQueueProbe") as { opens: number; reads: number },
  );
  await expect.poll(async () => (await queueActivity()).reads).toBeGreaterThanOrEqual(2);
  const initialActivity = await queueActivity();

  await page.clock.runFor(6_500);

  expect(await queueActivity()).toEqual(initialActivity);
});

test("reconciles an offline capture and its successful flush across inbox tabs", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Cross-tab synchronization is viewport-independent");

  const title = `E2E_INBOX_TABS_${randomUUID()}`;
  const observer = await context.newPage();
  const postingPages: Page[] = [];
  let taskId: string | undefined;
  context.on("request", (request) => {
    if (matchesTaskPost(request, title)) postingPages.push(request.frame().page());
  });

  try {
    await observer.goto("/inbox");
    await page.goto("/inbox");
    await page.bringToFront();
    const capture = page.getByRole("form", { name: "인박스 바로 추가" });
    const input = capture.getByLabel("인박스에 바로 추가할 작업 제목");
    const pending = (tab: Page) =>
      tab.getByRole("main").locator("[data-inbox-pending-state]").filter({ hasText: title });

    await context.setOffline(true);
    await input.fill(title);
    await input.press("Enter");
    await expect(pending(page)).toHaveAttribute("data-inbox-pending-state", "queued");
    await expect(pending(observer)).toHaveAttribute("data-inbox-pending-state", "queued");
    expect(postingPages).toHaveLength(0);
    await captureState(page, testInfo, "inbox-offline-queued");

    // Let the first tab flush and keep the other tab ineligible to send work.
    await observer.evaluate(() => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    });
    const creation = context.waitForEvent("response", {
      predicate: (response) => matchesTaskPost(response.request(), title),
    });
    await context.setOffline(false);
    const response = await creation;
    expect(response.status()).toBe(201);
    const { task } = await response.json() as { task: { id: string } };
    taskId = task.id;
    await expect(pending(page)).toHaveCount(0);
    await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();
    await expect(pending(observer)).toHaveCount(0);
    await expect(observer.getByRole("main").getByText(title, { exact: true })).toHaveCount(0);

    await observer.bringToFront();
    await observer.evaluate(() => {
      Reflect.deleteProperty(navigator, "onLine");
      window.dispatchEvent(new Event("online"));
    });
    await expect(observer.getByRole("main").getByText(title, { exact: true })).toBeVisible();
    await expect(pending(observer)).toHaveCount(0);
    expect(postingPages).toEqual([page]);
    await captureState(page, testInfo, "inbox-reconnected");
  } finally {
    if (taskId) {
      expect((await page.request.delete(`/api/v1/tasks/${taskId}`)).ok()).toBeTruthy();
      expect((await page.request.delete(`/api/v1/tasks/${taskId}?permanent=true`)).ok()).toBeTruthy();
    }
  }
});

test("resumes a queued capture after a transient IndexedDB read failure", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Inbox queue recovery is viewport-independent");

  const title = `E2E_INBOX_STORAGE_RETRY_${randomUUID()}`;
  let taskId: string | undefined;
  await page.clock.install();
  await page.goto("/inbox");
  const main = page.getByRole("main");
  const input = main.getByRole("form", { name: "인박스 바로 추가" }).getByLabel("인박스에 바로 추가할 작업 제목");
  const pending = main.locator("[data-inbox-pending-state]").filter({ hasText: title });

  await context.setOffline(true);
  await input.fill(title);
  await input.press("Enter");
  await expect(pending).toHaveAttribute("data-inbox-pending-state", "queued");
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
  await page.evaluate(() => {
    const state = { failures: 0 };
    Object.defineProperty(window, "__inboxStorageRetryProbe", { value: state });
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...args) {
      if (this.transaction.db.name === "life-os-offline" && this.name === "user-outbox") {
        IDBObjectStore.prototype.getAll = getAll;
        state.failures += 1;
        throw new DOMException("Transient IndexedDB read failure", "UnknownError");
      }
      return getAll.apply(this, args);
    };
  });

  try {
    const [response] = await Promise.all([
      page.waitForResponse((response) => matchesTaskPost(response.request(), title)),
      (async () => {
        await context.setOffline(false);
        await expect.poll(() => page.evaluate(() =>
          (Reflect.get(window, "__inboxStorageRetryProbe") as { failures: number }).failures,
        )).toBe(1);
        await expect(page.getByRole("link", { name: "복구함: 저장소 확인 필요" })).toBeVisible();
        await captureState(page, testInfo, "inbox-storage-error");
        await page.clock.runFor(2_100);
      })(),
    ]);
    expect(response.status()).toBe(201);
    const { task } = await response.json() as { task: { id: string } };
    taskId = task.id;
    await expect(pending).toHaveCount(0);
    await expect(main.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "복구함: 저장소 확인 필요" })).toHaveCount(0);
    await captureState(page, testInfo, "inbox-storage-recovered");
  } finally {
    if (taskId) {
      expect((await page.request.delete(`/api/v1/tasks/${taskId}`)).ok()).toBeTruthy();
      expect((await page.request.delete(`/api/v1/tasks/${taskId}?permanent=true`)).ok()).toBeTruthy();
    }
  }
});

async function captureState(page: Page, testInfo: TestInfo, name: string) {
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach(`${name}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), animations: "disabled" });
}

function matchesTaskPost(request: Request, title: string) {
  return request.method() === "POST"
    && new URL(request.url()).pathname === "/api/v1/tasks"
    && (request.postDataJSON() as { title?: string } | null)?.title === title;
}
