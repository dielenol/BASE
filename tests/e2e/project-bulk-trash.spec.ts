import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";

for (const withDescendants of [false, true]) {
  test(`moves selected project tasks to trash${withDescendants ? " after confirming descendants" : ""}`, async ({ page }, testInfo) => {
    const stamp = randomUUID();
    const taskIds: string[] = [];
    let projectId: string | undefined;

    try {
      const creation = await page.request.post("/api/v1/projects", {
        data: { name: `일괄 삭제 확인 ${stamp}` },
      });
      expect(creation.status()).toBe(201);
      projectId = ((await creation.json()) as { project: { id: string } }).project.id;

      for (const [index, title] of ["선택한 첫 작업", "선택한 둘째 작업", "남겨둘 작업"].entries()) {
        const response = await page.request.post("/api/v1/tasks", {
          data: {
            title: `${title} ${stamp}`,
            status: "active",
            projectId,
            ...(withDescendants && index === 1 ? { parentTaskId: taskIds[0] } : {}),
          },
        });
        expect(response.status()).toBe(201);
        taskIds.push(((await response.json()) as { task: { id: string } }).task.id);
      }

      await page.goto(`/projects/${projectId}`);
      await page.getByRole("checkbox", { name: "일괄 작업 전체 선택" }).check();
      await page.getByRole("checkbox", { name: `남겨둘 작업 ${stamp} 일괄 작업 선택` }).uncheck();
      const trash = page.getByRole("button", { name: "선택한 2개 작업을 휴지통으로 이동" });
      await expect(trash).toBeEnabled();

      if (withDescendants) {
        await trash.click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toContainText("하위 작업 1개도 함께 휴지통으로 옮길까요?");
        await dialog.getByRole("button", { name: "취소", exact: true }).click();
        await expect(trash).toBeEnabled();
        for (const id of taskIds) {
          const response = await page.request.get(`/api/v1/tasks/${id}`);
          expect(response.ok()).toBe(true);
          expect((await response.json()).task.deletedAt).toBeNull();
        }
      }

      await trash.click();
      if (withDescendants) {
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath("project-bulk-trash-confirmation.png"), caret: "initial" });
        await dialog.getByRole("button", { name: "모두 휴지통으로", exact: true }).click();
      }

      await expect(page.getByText("2개 작업을 휴지통으로 이동했습니다.", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: `선택한 첫 작업 ${stamp} 상세 화면 열기` })).toHaveCount(0);
      await expect(page.getByRole("button", { name: `선택한 둘째 작업 ${stamp} 상세 화면 열기` })).toHaveCount(0);
      await expect(page.getByRole("button", { name: `남겨둘 작업 ${stamp} 상세 화면 열기` })).toBeVisible();
      await expect(page.getByText("일괄 작업 전체 선택 · 0개 선택", { exact: true })).toBeVisible();
      await testInfo.attach("viewport", {
        body: JSON.stringify(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))),
        contentType: "application/json",
      });
      await page.screenshot({ path: testInfo.outputPath("project-bulk-trash-result.png"), caret: "initial" });
      await page.reload();
      await expect(page.getByRole("checkbox", { name: /일괄 작업 선택$/ })).toHaveCount(1);

      for (const [index, id] of taskIds.entries()) {
        const response = await page.request.get(`/api/v1/tasks/${id}`);
        expect(response.ok()).toBe(true);
        expect((await response.json()).task.deletedAt).toEqual(index < 2 ? expect.any(String) : null);
      }
    } finally {
      for (const id of taskIds) {
        await page.request.delete(`/api/v1/tasks/${id}?cascade=true`).catch(() => undefined);
        await page.request.delete(`/api/v1/tasks/${id}?permanent=true&cascade=true`).catch(() => undefined);
      }
      if (projectId) await page.request.delete(`/api/v1/projects/${projectId}`).catch(() => undefined);
    }
  });
}

for (const profile of ["desktop", "fold-cover", "fold-main"] as const) {
  test(`stops recurring project tasks from reappearing on ${profile}`, async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "Each viewport is covered by its own context.");
    const device = profile === "fold-cover" ? devices["Galaxy Z Fold 7 Cover"]
      : profile === "fold-main" ? devices["Galaxy Z Fold 7"] : devices["Desktop Chrome"];
    const context = await browser.newContext({
      ...device,
      baseURL: testInfo.project.use.baseURL,
      storageState: testInfo.project.use.storageState,
    });
    const page = await context.newPage();
    const browserErrors: string[] = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) browserErrors.push(message.text());
    });
    const stamp = randomUUID();
    const ids: string[] = [];
    let projectId: string | undefined;
    let seriesId: string | undefined;

    try {
      const projectResponse = await page.request.post("/api/v1/projects", { data: { name: `반복 삭제 확인 ${stamp}` } });
      expect(projectResponse.status()).toBe(201);
      projectId = (await projectResponse.json()).project.id;
      for (const title of ["반복할 작업", "함께 반복할 하위 작업"]) {
        const response = await page.request.post("/api/v1/tasks", {
          data: { title: `${title} ${stamp}`, status: "active", projectId, ...(ids.length ? { parentTaskId: ids[0] } : {}) },
        });
        expect(response.status()).toBe(201);
        ids.push((await response.json()).task.id);
      }
      const seriesResponse = await page.request.post("/api/v1/task-series", {
        data: { sourceTaskId: ids[0], frequency: "daily", startsOn: "2099-01-01", timeZone: "Asia/Seoul" },
      });
      expect(seriesResponse.status()).toBe(201);
      seriesId = (await seriesResponse.json()).series.id;

      await page.goto(`/projects/${projectId}`);
      await page.getByRole("checkbox", { name: "일괄 작업 전체 선택" }).check();
      await page.getByRole("button", { name: "선택한 2개 작업을 휴지통으로 이동" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog.getByRole("radio", { name: "반복도 중지하고 삭제" })).toBeChecked();
      await expect(dialog.getByRole("button", { name: "취소", exact: true })).toBeFocused();
      const actualViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      expect(actualViewport).toEqual(device.viewport);
      await testInfo.attach("actual-viewport", { body: JSON.stringify(actualViewport), contentType: "application/json" });
      const bounds = await dialog.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(actualViewport.width);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(actualViewport.height);
      for (const control of await dialog.locator("label, button").all()) {
        const controlBounds = await control.boundingBox();
        expect(controlBounds).not.toBeNull();
        expect(controlBounds!.x).toBeGreaterThanOrEqual(bounds!.x);
        expect(controlBounds!.x + controlBounds!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width);
        expect(controlBounds!.y).toBeGreaterThanOrEqual(bounds!.y);
        expect(controlBounds!.y + controlBounds!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
      }
      await page.screenshot({ path: testInfo.outputPath("recurring-trash-scope.png"), caret: "initial" });
      await dialog.getByRole("radio", { name: "이번 회차만 삭제" }).focus();
      await page.keyboard.press("Space");
      await expect(dialog.getByRole("button", { name: "이번 회차만 이동" })).toBeEnabled();
      await page.screenshot({ path: testInfo.outputPath("recurring-trash-occurrence.png"), caret: "initial" });
      await dialog.getByRole("radio", { name: "반복도 중지하고 삭제" }).click();
      await dialog.getByRole("button", { name: "반복 중지하고 이동", exact: true }).click();
      await expect(dialog).toContainText("하위 작업 1개도 함께 휴지통으로 옮길까요?");
      await dialog.getByRole("button", { name: "모두 휴지통으로", exact: true }).click();

      await expect(page.getByText("2개 작업을 휴지통으로 이동하고 반복을 중지했습니다.", { exact: true })).toBeVisible();
      // A reload may briefly retain a hidden streaming copy outside the rendered main.
      const emptyProject = page.getByRole("main").getByText("프로젝트의 첫 다음 행동을 추가하세요.", { exact: true });
      await expect(emptyProject).toBeVisible();
      await page.reload();
      await expect(emptyProject).toBeVisible();
      // Avoid Playwright's caret-hiding DOM edits while the reloaded page hydrates.
      await page.screenshot({ path: testInfo.outputPath("recurring-trash-result.png"), caret: "initial" });
      const detail = await page.request.get(`/api/v1/tasks/${ids[0]}`);
      expect(detail.ok()).toBe(true);
      expect((await detail.json()).task).toMatchObject({
        deletedAt: expect.any(String),
        series: { isActive: false, nextOccurrenceAt: null },
      });
      expect(browserErrors).toEqual([]);
    } finally {
      if (seriesId) await page.request.delete(`/api/v1/task-series/${seriesId}`).catch(() => undefined);
      for (const id of ids) {
        await page.request.delete(`/api/v1/tasks/${id}?cascade=true`).catch(() => undefined);
        await page.request.delete(`/api/v1/tasks/${id}?permanent=true&cascade=true`).catch(() => undefined);
      }
      if (projectId) await page.request.delete(`/api/v1/projects/${projectId}`).catch(() => undefined);
      await context.close();
    }
  });
}
