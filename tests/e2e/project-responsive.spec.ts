import { expect, test } from "@playwright/test";

test("keeps project bulk controls inside the task card at intermediate desktop widths", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop responsive widths are covered once.");

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const stamp = Date.now();
  const projectName = `E2E_PROJECT_RESPONSIVE_${stamp}`;
  const taskTitle = `E2E_PROJECT_RESPONSIVE_TASK_${stamp}`;
  const projectResponse = await page.request.post("/api/v1/projects", {
    data: {
      name: projectName,
      color: "#2563eb",
      reviewIntervalDays: 7,
    },
  });
  expect(projectResponse.status()).toBe(201);
  const { project } = await projectResponse.json() as { project: { id: string } };
  const taskResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: taskTitle,
      status: "active",
      projectId: project.id,
    },
  });
  expect(taskResponse.status()).toBe(201);
  const { task } = await taskResponse.json() as { task: { id: string } };

  try {
    await page.setViewportSize({ width: 1408, height: 1000 });
    await page.goto(`/projects/${project.id}`);
    // The streamed response can retain a hidden project card outside the rendered main.
    const projectTasks = page.getByRole("main").locator("[data-project-tasks]");
    const selection = projectTasks.getByRole("checkbox", { name: `${taskTitle} 일괄 작업 선택`, exact: true });
    await expect(selection).toHaveCount(1);
    await selection.check();

    const bulkControls = projectTasks.getByRole("button", { name: "일괄 적용", exact: true })
      .locator("..").locator("..");
    await expect(bulkControls).toBeVisible();

    for (const width of [1024, 1280, 1408, 1536]) {
      await page.setViewportSize({ width, height: 1000 });
      const layout = await bulkControls.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const childBounds = Array.from(element.children, (child) => child.getBoundingClientRect())
          .filter((child) => child.width > 0 && child.height > 0);
        return {
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          left: bounds.left,
          right: bounds.right,
          childLeft: Math.min(...childBounds.map((child) => child.left)),
          childRight: Math.max(...childBounds.map((child) => child.right)),
        };
      });

      expect(layout.scrollWidth, `bulk controls overflow at ${width}px`)
        .toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.childLeft, `bulk controls cross the left edge at ${width}px`)
        .toBeGreaterThanOrEqual(layout.left);
      expect(layout.childRight, `bulk controls cross the right edge at ${width}px`)
        .toBeLessThanOrEqual(layout.right + 1);
    }
    await expect(page.locator("[data-nextjs-dialog]")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
    await page.request.delete(`/api/v1/projects/${project.id}`).catch(() => undefined);
  }
});
