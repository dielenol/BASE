import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("recovers a lost task-creation response after reload without creating a duplicate", async ({ page }) => {
  const title = `오프라인 응답 복구 ${randomUUID()}`;
  const requestIds: string[] = [];
  let taskId: string | undefined;
  let lost = false;
  let releaseRetries = false;
  await page.route("**/api/v1/tasks", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const payload = route.request().postDataJSON() as { title: string; clientRequestId: string };
    if (payload.title !== title) return route.continue();
    requestIds.push(payload.clientRequestId);
    if (!lost) {
      lost = true;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      taskId = ((await response.json()) as { task: { id: string } }).task.id;
      return route.abort("failed");
    }
    if (!releaseRetries) return route.fulfill({ status: 503, body: JSON.stringify({ message: "재시도 대기" }), contentType: "application/json" });
    return route.continue();
  });
  try {
    await page.goto("/inbox");
    await page.getByLabel("인박스에 바로 추가할 작업 제목").fill(title);
    await page.getByRole("form", { name: "인박스 바로 추가" }).getByRole("button", { name: "추가", exact: true }).click();
    await expect.poll(() => taskId).toBeTruthy();
    await expect(page.locator('[data-inbox-pending-state="queued"]')).toContainText(title);
    await page.reload();
    await page.goto("/settings/recovery");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    releaseRetries = true;
    await page.getByRole("button", { name: "대기 작업 다시 시도" }).click();
    await expect(page.getByText("현재 계정에 동기화 대기 작업이 없습니다.")).toBeVisible();
    await expect.poll(() => requestIds.length).toBeGreaterThanOrEqual(2);
    expect(new Set(requestIds).size).toBe(1);
    const list = await page.request.get(`/api/v1/tasks?view=all&query=${encodeURIComponent(title)}`);
    expect(list.ok()).toBe(true);
    expect(((await list.json()) as { tasks: Array<{ id: string }> }).tasks).toEqual([expect.objectContaining({ id: taskId })]);
  } finally {
    if (taskId) expect((await page.request.delete(`/api/v1/tasks/${taskId}`)).ok()).toBe(true);
  }
});

test("resets URL filter values and restores them on browser back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const filter = page.getByRole("main").locator('form[data-slot="filter-panel"]');
  await page.goto("/tasks?view=all&q=URL회귀&group=status&sort=title");
  await expect(filter.getByLabel("작업 검색")).toHaveValue("URL회귀");
  await expect(filter.getByRole("combobox", { name: "정렬 필터" })).toContainText("제목");
  await filter.getByRole("link", { name: "초기화" }).click();
  await expect(filter.getByLabel("작업 검색")).toHaveValue("");
  await expect(filter.getByRole("combobox", { name: "정렬 필터" })).toContainText("우선순위");
  await page.goBack();
  await expect(filter.getByLabel("작업 검색")).toHaveValue("URL회귀");
  await expect(filter.getByRole("combobox", { name: "정렬 필터" })).toContainText("제목");
  await page.getByRole("link", { name: "언젠가", exact: true }).last().click();
  await expect(filter.getByLabel("작업 검색")).toHaveValue("");
});
