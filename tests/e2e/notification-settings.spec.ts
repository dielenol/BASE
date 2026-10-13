import { expect, test, type Page } from "@playwright/test";

type PreferencesResponse = {
  preferences: {
    todayDigest: {
      enabled: boolean;
      localTime: string;
      todayLocalDate: string;
      todayAcknowledgedAt: string | null;
      schedules: Array<{
        id: string;
        localTime: string;
        enabled: boolean;
        onlyIfUnacknowledged: boolean;
      }>;
    };
    timeBlockReminder: { enabled: boolean; leadMinutes: number };
    taskDue: { enabled: boolean; localTime: string };
    projectReview: { enabled: boolean; localTime: string };
  };
  diagnostics: {
    activeSubscriptions: number;
    jobs: { pending: number; overdue: number; dead: number; partial: number };
  };
};

test("updates notification preferences and renders worker diagnostics", async ({ page }, testInfo) => {
  await openSettings(page);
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

    await expect(page.getByRole("main").getByText(/브라우저 구독 \d+개 · 대기 \d+ · 지연 \d+ · 실패 \d+/)).toBeVisible();
    await expect(page.getByRole("button", { name: "테스트 발송" })).toBeVisible();

    if (testInfo.project.name === "desktop-chromium") {
      const controls = [
        page.getByRole("button", { name: "추가할 Today 요약 시각", exact: true }),
        page.getByRole("checkbox", { name: "새 요약 오늘 확인 후 건너뛰기" }),
        page.getByRole("button", { name: "시각 추가" }),
      ];
      const centers = await Promise.all(controls.map(async (control) => {
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        return box!.y + box!.height / 2;
      }));
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
    }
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

test("configures task and project reminders independently with responsive time controls", async ({ page }) => {
  const response = await page.request.get("/api/v1/notifications/preferences");
  expect(response.ok()).toBe(true);
  const initial = await response.json() as PreferencesResponse;
  try {
    await openSettings(page);
    const taskSwitch = page.getByRole("switch", { name: "작업 마감 알림 사용", exact: true });
    await expect(taskSwitch).toBeChecked({ checked: initial.preferences.taskDue.enabled });
    await taskSwitch.click();
    await expect(taskSwitch).toBeChecked({ checked: !initial.preferences.taskDue.enabled });
    const nextTime = initial.preferences.projectReview.localTime === "14:05" ? "14:10" : "14:05";
    await selectTime(page, "프로젝트 검토 알림 시각", nextTime);
    const save = page.getByRole("button", { name: "프로젝트 검토 알림 시각 저장", exact: true });
    await save.click();
    await expect(page.getByText("프로젝트 검토 알림 시각을 저장했습니다.")).toBeVisible();
    const updated = await (await page.request.get("/api/v1/notifications/preferences")).json() as PreferencesResponse;
    expect(updated.preferences.taskDue.enabled).toBe(!initial.preferences.taskDue.enabled);
    expect(updated.preferences.projectReview).toEqual({ ...initial.preferences.projectReview, localTime: nextTime });
    const time = page.getByRole("button", { name: "프로젝트 검토 알림 시각", exact: true });
    const boxes = await Promise.all([time.boundingBox(), save.boundingBox()]);
    expect(boxes.every(Boolean)).toBe(true);
    expect(Math.abs(boxes[0]!.y + boxes[0]!.height / 2 - boxes[1]!.y - boxes[1]!.height / 2)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    for (const [kind, preference] of [["task_due", initial.preferences.taskDue], ["project_review", initial.preferences.projectReview]] as const) {
      expect((await page.request.put("/api/v1/notifications/preferences", { data: { kind, ...preference } })).ok()).toBe(true);
    }
  }
});

test("adds, updates, and deletes multiple Today digest schedules", async ({ page }) => {
  const initialResponse = await page.request.get("/api/v1/notifications/preferences");
  expect(initialResponse.ok()).toBe(true);
  const initial = await initialResponse.json() as PreferencesResponse;
  const occupied = new Set(initial.preferences.todayDigest.schedules.map(
    (schedule) => schedule.localTime,
  ));
  const candidateTimes = ["14:00", "14:05", "14:10", "14:15"];
  const addTime = candidateTimes.find((value) => !occupied.has(value));
  const updateTime = candidateTimes.find(
    (value) => value !== addTime && !occupied.has(value),
  );
  expect(addTime).toBeTruthy();
  expect(updateTime).toBeTruthy();
  let createdId: string | undefined;

  try {
    await openSettings(page);
    await selectTime(page, "추가할 Today 요약 시각", addTime!);
    await page.getByRole("button", { name: "시각 추가" }).click();
    await expect(page.getByText(`${addTime} Today 요약을 추가했습니다.`)).toBeVisible();
    await expect(page.getByRole("switch", { name: `${addTime} 알림 사용` })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: `${addTime} 오늘 확인 후 건너뛰기` })).toBeChecked();

    let currentResponse = await page.request.get("/api/v1/notifications/preferences");
    let current = await currentResponse.json() as PreferencesResponse;
    const created = current.preferences.todayDigest.schedules.find(
      (schedule) => schedule.localTime === addTime,
    );
    expect(created).toBeTruthy();
    createdId = created!.id;
    expect(created!.onlyIfUnacknowledged).toBe(true);

    await selectTime(page, `${addTime} Today 요약 시각`, updateTime!);
    await page.getByRole("button", { name: `${addTime} 시각 저장` }).click();
    await expect(page.getByText(`Today 요약을 ${updateTime}에 보내도록 변경했습니다.`)).toBeVisible();

    currentResponse = await page.request.get("/api/v1/notifications/preferences");
    current = await currentResponse.json() as PreferencesResponse;
    expect(current.preferences.todayDigest.schedules).toContainEqual(
      expect.objectContaining({ id: createdId, localTime: updateTime }),
    );

    await page.getByRole("button", { name: `${updateTime} 알림 삭제` }).click();
    await expect(page.getByText(`${updateTime} Today 요약을 삭제했습니다.`)).toBeVisible();
    createdId = undefined;
  } finally {
    if (createdId) {
      const cleanup = await page.request.delete(
        `/api/v1/notifications/digest-schedules/${createdId}`,
      );
      expect(cleanup.ok()).toBe(true);
    }
  }
});

/**
 * The notification card renders from server data, so its controls are visible before they respond.
 * The page guide trigger stays disabled until hydration, which makes it the readiness signal.
 */
async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByRole("main").locator("[data-page-guide-trigger]")).toBeEnabled();
}

async function selectTime(page: Page, ariaLabel: string, value: string) {
  const hour = Number(value.slice(0, 2));
  const hourLabel = `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}시`;

  await page.getByRole("button", { name: ariaLabel, exact: true }).click();
  await page.getByRole("combobox", { name: `${ariaLabel} 시`, exact: true }).click();
  await page.getByRole("option", { name: hourLabel, exact: true }).click();
  await page.getByRole("combobox", { name: `${ariaLabel} 분`, exact: true }).click();
  await page.getByRole("option", { name: `${value.slice(3, 5)}분`, exact: true }).click();
  await page.getByRole("button", { name: `${ariaLabel} 적용`, exact: true }).click();
}
