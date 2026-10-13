import { expect, test } from "@playwright/test";

test("creates and edits tags, filters due-only upcoming work, and opens a task deep link", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const taskIds: string[] = [];
  let tagId: string | undefined;
  await page.goto("/tasks");
  try {
    await page.getByRole("button", { name: "태그 관리" }).click();
    const tags = page.getByRole("dialog", { name: "태그 관리" });
    await tags.getByLabel("태그 이름").fill(`업무-${stamp}`);
    const createResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/tags") && response.request().method() === "POST");
    await tags.getByRole("button", { name: "태그 만들기" }).click();
    tagId = (await (await createResponse).json()).tag.id;
    await expect(tags.getByText(`업무-${stamp}`, { exact: true })).toBeVisible();
    await tags.getByRole("button", { name: `업무-${stamp} 수정` }).click();
    await tags.getByLabel("태그 이름").fill(`중요-${stamp}`);
    await tags.getByRole("button", { name: "변경 저장" }).click();
    await expect(tags.getByText(`중요-${stamp}`, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
    const response = await page.request.post("/api/v1/tasks", { data: { title: `마감 작업-${stamp}`, status: "active", dueOn: tomorrow, tagIds: [tagId] } });
    expect(response.ok()).toBeTruthy();
    const task = (await response.json()).task;
    taskIds.push(task.id);
    await page.goto(`/tasks?view=upcoming&upcomingBy=due&range=7&tagId=${tagId}`);
    await expect(page.getByRole("main").getByText(`마감 작업-${stamp}`, { exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByText("작업 전체 1개 · 1/1 페이지")).toBeVisible();
    await page.goto(`/tasks?taskId=${task.id}`);
    await expect(page.getByRole("dialog").getByLabel("제목", { exact: true })).toHaveValue(`마감 작업-${stamp}`);
  } finally {
    for (const taskId of taskIds) await page.request.delete(`/api/v1/tasks/${taskId}`);
    if (tagId) await page.request.delete(`/api/v1/tags/${tagId}`);
  }
});
