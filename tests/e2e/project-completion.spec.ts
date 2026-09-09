import { expect, test } from "@playwright/test";

test("inherits project completion visually and restores the original task state", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const forceMobile = testInfo.project.name === "mobile-chromium";
  const projectName = `E2E_PROJECT_COMPLETION_${stamp}`;
  const taskTitle = `E2E_PROJECT_TASK_${stamp}`;
  const completedTaskTitle = `E2E_PROJECT_DONE_TASK_${stamp}`;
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
      status: "someday",
      projectId: project.id,
    },
  });
  expect(taskResponse.status()).toBe(201);
  const { task } = await taskResponse.json() as { task: { id: string } };
  const completedTaskResponse = await page.request.post("/api/v1/tasks", {
    data: {
      title: completedTaskTitle,
      status: "done",
      projectId: project.id,
    },
  });
  expect(completedTaskResponse.status()).toBe(201);
  const { task: completedTask } = await completedTaskResponse.json() as {
    task: { id: string; completedAt: string };
  };

  try {
    await page.goto(`/projects/${project.id}`);
    const somedayToggle = page.getByRole("button", { name: "언젠가 카테고리 접기" });
    const completedToggle = page.getByRole("button", { name: "완료 카테고리 펼치기" });
    await expect(somedayToggle).toHaveAttribute("aria-expanded", "true");
    await expect(completedToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[data-task-group="언젠가"]').getByText(taskTitle, { exact: true }))
      .toBeVisible();
    await expect(page.locator('[data-task-group="완료"]').getByText(completedTaskTitle, { exact: true }))
      .toBeHidden();

    await somedayToggle.click();
    await expect(page.getByRole("button", { name: "언젠가 카테고리 펼치기" }))
      .toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[data-task-group="언젠가"]').getByText(taskTitle, { exact: true }))
      .toBeHidden();
    await completedToggle.click();
    await expect(page.getByRole("button", { name: "완료 카테고리 접기" }))
      .toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[data-task-group="완료"]').getByText(completedTaskTitle, { exact: true }))
      .toBeVisible();

    const statusSelect = page.getByLabel("상태", { exact: true });
    await expect(statusSelect).toBeVisible();
    await statusSelect.click({ force: forceMobile });
    await page.getByRole("option", { name: "완료", exact: true }).click({ force: forceMobile });
    await page.getByRole("button", { name: "저장", exact: true }).click({ force: forceMobile });

    await expect(page.getByText(
      "프로젝트가 완료된 동안 모든 작업을 완료로 표시합니다. 실제 작업 상태는 그대로 보존됩니다.",
    )).toBeVisible();
    const inheritedCompletedToggle = page.getByRole("button", { name: "완료 카테고리 펼치기" });
    await expect(inheritedCompletedToggle).toHaveAttribute("aria-expanded", "false");
    await inheritedCompletedToggle.click();
    await expect(page.locator('[data-task-group="완료"]')).toContainText(taskTitle);
    await expect(page.getByRole("button", {
      name: `${taskTitle} 프로젝트 완료로 완료 표시됨`,
    })).toBeDisabled();
    await expect(page.locator("[data-project-metrics]")).toContainText("100%");
    await expect(page.locator("[data-project-metrics]")).toContainText("2/2 완료");
    await expect(page.locator("[data-project-metrics]")).toContainText("열린 작업0개");

    await page.getByRole("button", { name: `${taskTitle} 상세 열기` }).click();
    const detailSheet = page.getByRole("dialog");
    await expect(detailSheet.getByText("프로젝트 완료로 완료 표시 중")).toBeVisible();
    await expect(detailSheet.getByText("실제 상태는 언젠가로 보존됩니다.", { exact: false })).toBeVisible();
    await expect(detailSheet.getByLabel("상태", { exact: true })).toHaveText("완료");
    await expect(detailSheet.getByLabel("제목", { exact: true })).toBeDisabled();
    await expect(detailSheet.getByTitle("⌘ Enter 또는 Ctrl Enter로 저장")).toBeDisabled();

    const preservedTaskResponse = await page.request.get(`/api/v1/tasks/${task.id}`, { maxRetries: 1 });
    expect(preservedTaskResponse.status()).toBe(200);
    expect((await preservedTaskResponse.json()).task).toMatchObject({
      status: "someday",
      completedAt: null,
    });

    const repeatedCompletionResponse = await page.request.patch(`/api/v1/tasks/${completedTask.id}`, {
      data: { status: "done" },
    });
    expect(repeatedCompletionResponse.status()).toBe(200);
    expect((await repeatedCompletionResponse.json()).task).toMatchObject({
      status: "done",
      completedAt: completedTask.completedAt,
    });

    await page.goto("/projects");
    await expect(page.locator('[data-project-status="completed"]').filter({ hasText: projectName }))
      .toContainText("2/2 · 열린 작업 0");
    await page.goto(`/projects/${project.id}`);

    await expect(statusSelect).toBeVisible();
    await statusSelect.click({ force: forceMobile });
    await page.getByRole("option", { name: "진행", exact: true }).click({ force: forceMobile });
    await page.getByRole("button", { name: "저장", exact: true }).click({ force: forceMobile });

    await expect(page.getByText("실제 완료 작업 수로 진행률을 계산합니다.")).toBeVisible();
    await expect(page.locator('[data-task-group="언젠가"]')).toContainText(taskTitle);
    const completionButton = page.getByRole("button", { name: `${taskTitle} 완료 처리` });
    await expect(completionButton).toBeEnabled();
    await completionButton.click();
    await expect(page.getByText("작업을 완료했습니다.")).toBeVisible();

    // A reused idle API connection can be reset while the browser performs UI
    // steps. Retry only ECONNRESET for this read; HTTP errors and writes are not retried.
    const newlyCompletedTaskResponse = await page.request.get(`/api/v1/tasks/${task.id}`, { maxRetries: 1 });
    expect(newlyCompletedTaskResponse.status()).toBe(200);
    expect((await newlyCompletedTaskResponse.json()).task).toMatchObject({ status: "done" });
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${completedTask.id}`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${completedTask.id}?permanent=true`).catch(() => undefined);
    await page.request.delete(`/api/v1/projects/${project.id}`).catch(() => undefined);
  }
});
