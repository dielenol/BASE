import { expect, test } from "@playwright/test";

test("recovers task editor loading and refreshes the row after a detail status change", async ({ page }, testInfo) => {
  const title = `E2E_EDITOR_RECOVERY_${testInfo.project.name}_${Date.now()}`;
  const creation = await page.request.post("/api/v1/tasks", {
    data: { title, status: "active" },
  });
  expect(creation.status()).toBe(201);
  const { task } = await creation.json() as { task: { id: string } };
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let failEditor = true;
  let failDetail = false;

  try {
    await page.route(`**/api/v1/tasks/${task.id}/editor`, async (route) => {
      if (failEditor) await route.abort("failed");
      else await route.continue();
    });
    await page.route(`**/api/v1/tasks/${task.id}`, async (route) => {
      if (failDetail && route.request().method() === "GET") await route.abort("failed");
      else await route.continue();
    });
    await page.goto(`/tasks?view=all&q=${encodeURIComponent(title)}`);
    const openDetail = page.getByRole("button", { name: `${title} 상세 열기` });
    await openDetail.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("alert")).toContainText("작업 상세를 불러오지 못했습니다.");
    await expect(sheet.getByRole("status", { name: "작업 상세 불러오는 중" })).toBeHidden();
    const retry = sheet.getByRole("button", { name: "다시 시도" });
    await retry.focus();
    await expect(retry).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    failEditor = false;
    await retry.press("Enter");
    await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(title);
    await sheet.getByLabel("상태", { exact: true }).click();
    await page.getByRole("option", { name: "완료", exact: true }).click();
    await sheet.getByTitle("⌘ Enter 또는 Ctrl Enter로 저장").click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: `${title} 완료 취소` })).toBeVisible();

    failDetail = true;
    await openDetail.click();
    await expect(sheet.getByRole("alert")).toBeVisible();
    await expect(sheet.getByLabel("제목", { exact: true })).toBeHidden();
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet).toBeHidden();
    failDetail = false;
    await openDetail.click();
    await expect(sheet.getByLabel("제목", { exact: true })).toHaveValue(title);
    await expect(sheet.getByLabel("상태", { exact: true })).toHaveText("완료");
    expect(pageErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}`).catch(() => undefined);
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
  }
});
