import { expect, test } from "@playwright/test";

type PreferencesResponse = {
  preferences: {
    todayDigest: { enabled: boolean; localTime: string };
    timeBlockReminder: { enabled: boolean; leadMinutes: number };
  };
  diagnostics: {
    activeSubscriptions: number;
    jobs: { pending: number; overdue: number; dead: number; partial: number };
  };
};

test("updates notification preferences and renders worker diagnostics", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "설정" })).toBeVisible();

  const initialResponse = await page.request.get("/api/v1/notifications/preferences");
  expect(initialResponse.ok()).toBe(true);
  const initial = await initialResponse.json() as PreferencesResponse;
  const nextEnabled = !initial.preferences.todayDigest.enabled;

  try {
    const digestSwitch = page.getByRole("switch", { name: "Today 요약 사용" });
    await expect(digestSwitch).toBeChecked({ checked: initial.preferences.todayDigest.enabled });
    await digestSwitch.click();
    await expect(page.getByText(nextEnabled ? "Today 요약을 켰습니다." : "Today 요약을 껐습니다.")).toBeVisible();
    await expect(digestSwitch).toBeChecked({ checked: nextEnabled });

    const updatedResponse = await page.request.get("/api/v1/notifications/preferences");
    expect(updatedResponse.ok()).toBe(true);
    const updated = await updatedResponse.json() as PreferencesResponse;
    expect(updated.preferences.todayDigest.enabled).toBe(nextEnabled);

    await expect(page.getByText(/브라우저 구독 \d+개 · 대기 \d+ · 지연 \d+ · 실패 \d+/)).toBeVisible();
    await expect(page.getByRole("button", { name: "테스트 발송" })).toBeVisible();
  } finally {
    const restore = await page.request.put("/api/v1/notifications/preferences", {
      data: {
        kind: "today_digest",
        enabled: initial.preferences.todayDigest.enabled,
        localTime: initial.preferences.todayDigest.localTime,
      },
    });
    expect(restore.ok()).toBe(true);
  }
});

test("rejects unsupported reminder lead times", async ({ page }) => {
  const response = await page.request.put("/api/v1/notifications/preferences", {
    data: {
      kind: "time_block_reminder",
      enabled: true,
      leadMinutes: 7,
    },
  });

  expect(response.status()).toBe(400);
});
