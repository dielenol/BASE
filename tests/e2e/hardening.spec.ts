import { expect, test } from "@playwright/test";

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
    expect(pageErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/tasks/${task.id}?permanent=true`).catch(() => undefined);
  }
});
