import { expect, test } from "@playwright/test";

test("edits manual goals, counts shared habit completion and exposes report sources", async ({ page }, testInfo) => {
  const main = page.getByRole("main");
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const goalTitle = `목표-${suffix}`;
  const habitTitle = `습관-${suffix}`;
  const projectIds: string[] = [];
  let goalId: string | undefined;
  let habitId: string | undefined;
  let taskId: string | undefined;
  let childId: string | undefined;
  let seriesId: string | undefined;
  try {
    for (const name of [`프로젝트A-${suffix}`, `프로젝트B-${suffix}`]) {
      const response = await page.request.post("/api/v1/projects", { data: { name } });
      expect(response.status()).toBe(201); projectIds.push((await response.json()).project.id);
    }
    const goalResponse = await page.request.post("/api/v1/goals", { data: { title: goalTitle, projectIds } });
    expect(goalResponse.status()).toBe(201); goalId = (await goalResponse.json()).goal.id;
    await page.goto(`/goals/${goalId}`);
    await expect(main.getByRole("heading", { name: goalTitle, exact: true })).toBeVisible();
    await main.getByRole("button", { name: "목표 수정", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "목표 수정", exact: true });
    await editor.getByLabel("진행률 (%)", { exact: true }).fill("100");
    await editor.getByRole("button", { name: "목표 저장", exact: true }).click();
    await expect(main.getByText("100%", { exact: true })).toBeVisible();
    expect((await (await page.request.get(`/api/v1/goals/${goalId}`)).json()).goal.status).toBe("active");
    const taskResponse = await page.request.post("/api/v1/tasks", { data: { title: habitTitle, status: "active" } });
    expect(taskResponse.status()).toBe(201); taskId = (await taskResponse.json()).task.id;
    const childResponse = await page.request.post("/api/v1/tasks", { data: { title: `체크리스트-${suffix}`, status: "active", parentTaskId: taskId } });
    expect(childResponse.status()).toBe(201); childId = (await childResponse.json()).task.id;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const seriesResponse = await page.request.post("/api/v1/task-series", { data: { sourceTaskId: taskId, frequency: "daily", startsOn: today, timeZone: "Asia/Seoul" } });
    expect(seriesResponse.status()).toBe(201); seriesId = (await seriesResponse.json()).series.id;
    const habitResponse = await page.request.post("/api/v1/habits", { data: { seriesId, goalId, targetDays: 3 } });
    expect(habitResponse.status()).toBe(201); habitId = (await habitResponse.json()).habit.id;
    await page.goto("/habits");
    const card = main.locator(`[data-habit-id="${habitId}"]`);
    await expect(card.getByText(habitTitle, { exact: true })).toBeVisible();
    await card.getByRole("button", { name: `${habitTitle} 오늘 완료`, exact: true }).click();
    const completeDialog = page.getByRole("alertdialog");
    await expect(completeDialog.getByText("하위 작업 1개도 완료 처리할까요?", { exact: true })).toBeVisible();
    await completeDialog.getByRole("button", { name: "모두 완료", exact: true }).click();
    await expect(card.getByText(/이번 주.*1일/)).toBeVisible();
    expect((await (await page.request.get(`/api/v1/tasks/${childId}`)).json()).task.status).toBe("done");
    await card.getByRole("button", { name: `${habitTitle} 완료 취소`, exact: true }).click();
    const reopenDialog = page.getByRole("alertdialog");
    await reopenDialog.getByRole("button", { name: "이 작업만 다시 열기", exact: true }).click();
    await expect(card.getByText("이번 주 실제 완료 기록이 없습니다.", { exact: true })).toBeVisible();
    expect((await (await page.request.get(`/api/v1/tasks/${childId}`)).json()).task.status).toBe("done");
    await card.getByLabel("다음 주 목표 일수", { exact: true }).fill("5");
    await card.getByRole("button", { name: "습관 저장", exact: true }).click();
    await expect(card.getByText(/목표 3일/)).toBeVisible();
    await page.goto("/today");
    await expect(main.getByLabel("오늘의 습관").getByRole("link", { name: habitTitle, exact: true })).toBeVisible();
    await page.goto("/reports?period=weekly");
    await expect(main.getByRole("heading", { name: "통합 리포트", exact: true })).toBeVisible();
    await expect(main.getByText("현재 기간과 같은 일수 비교", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "기록한 실제 학습 시간", exact: true })).toHaveAttribute("href", "/learning#study-history");
    await main.getByRole("link", { name: "월간", exact: true }).click();
    await expect(page).toHaveURL(/period=monthly/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    if (habitId) await page.request.delete(`/api/v1/habits/${habitId}`);
    if (seriesId) await page.request.delete(`/api/v1/task-series/${seriesId}?cascade=true`);
    if (taskId) await page.request.delete(`/api/v1/tasks/${taskId}?cascade=true`);
    if (goalId) await page.request.delete(`/api/v1/goals/${goalId}`);
    for (const id of projectIds) await page.request.delete(`/api/v1/projects/${id}`);
  }
});
