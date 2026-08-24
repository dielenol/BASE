import { expect, test } from "@playwright/test";

type Overview = {
  preferences: {
    todayDigest: { todayAcknowledgedAt: string | null };
  };
};

test("marks and clears today's acknowledgement", async ({ page }) => {
  const initialResponse = await page.request.get("/api/v1/notifications/preferences");
  expect(initialResponse.ok()).toBe(true);
  const initial = await initialResponse.json() as Overview;

  try {
    if (initial.preferences.todayDigest.todayAcknowledgedAt) {
      const cleared = await page.request.delete(
        "/api/v1/notifications/today/acknowledge",
      );
      expect(cleared.ok()).toBe(true);
    }

    await page.goto("/today");
    await page.getByRole("button", { name: "오늘 확인 완료" }).click();
    await expect(page.getByText(/^확인 완료 ·/)).toBeVisible();

    const checkedResponse = await page.request.get("/api/v1/notifications/preferences");
    const checked = await checkedResponse.json() as Overview;
    expect(checked.preferences.todayDigest.todayAcknowledgedAt).not.toBeNull();

    await page.getByRole("button", { name: "확인 취소" }).click();
    await expect(page.getByRole("button", { name: "오늘 확인 완료" })).toBeVisible();
  } finally {
    const restore = initial.preferences.todayDigest.todayAcknowledgedAt
      ? await page.request.post("/api/v1/notifications/today/acknowledge", { data: {} })
      : await page.request.delete("/api/v1/notifications/today/acknowledge");
    expect(restore.ok()).toBe(true);
  }
});
