import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";

test("a lesson plans a Life OS task and recorded study time appears in Today", async ({ page }) => {
  await page.goto("/today");
  // Card uses an explicit accessible name; HTML divs are selected by that stable boundary.
  const card = page.getByRole("main").locator('[aria-label="학습 요약"]');
  await expect(card).toContainText("주간 목표");
  const beforeMinutes = Number((await card.innerText()).match(/(\d+)분/)?.[1]);
  expect(Number.isFinite(beforeMinutes)).toBe(true);
  await page.goto("/learning/learn/semantic-html");
  const planned = page.waitForResponse((response) => response.url().endsWith("/api/learning/plan") && response.request().method() === "POST");
  await page.getByRole("button", { name: "할 일에 학습 계획 추가", exact: true }).click();
  const response = await planned;
  expect([200, 201]).toContain(response.status());
  const { taskId } = await response.json();
  await expect(page.getByRole("status").filter({ hasText: /학습 계획|같은 날짜 계획/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "할 일 확인", exact: true })).toHaveAttribute("href", `/tasks?taskId=${taskId}`);
  await page.getByRole("link", { name: "할 일 확인", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "작업 상세" });
  await expect(detail).toBeVisible();
  const notes = detail.locator('[data-task-editor-section="notes"]');
  if ((await notes.getAttribute("open")) === null) await notes.locator("summary").click();
  await notes.getByRole("button", { name: "미리보기", exact: true }).click();
  await notes.getByRole("link", { name: "수업 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/learning\/learn\/semantic-html$/);
  const taskResponse = await page.request.get(`/api/v1/tasks/${taskId}`);
  expect(taskResponse.ok()).toBe(true);

  await page.goto("/learning");
  await page.getByRole("main").getByLabel("학습 시간", { exact: true }).fill("17");
  await page.getByRole("main").getByLabel("한 줄 기록").fill("Life OS Today 연결 브라우저 검증");
  await page.getByRole("button", { name: "학습 시간 기록", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: /기록/ })).toBeVisible();
  await page.goto("/today");
  await expect(page.getByRole("main").locator('[aria-label="학습 요약"]')).toContainText(`${beforeMinutes + 17}분`);
  await page.goto("/review");
  await expect(page.getByRole("main").locator('[aria-label="학습 요약"]')).toContainText(`${beforeMinutes + 17}분`);
});

test("records a past study date and corrects or removes it through the history list", async ({ page }) => {
  const note = `기록 정정 검증 ${crypto.randomUUID()}`;
  await page.goto("/learning");
  const today = await page.getByRole("main").locator('input[name="studiedOn"]').inputValue();
  const past = new Date(`${today}T12:00:00Z`);
  past.setUTCDate(past.getUTCDate() - 1);
  await page.getByRole("button", { name: "공부한 날짜", exact: true }).click();
  // The DatePicker includes adjacent-month cells, so yesterday is always selectable.
  await page.getByRole("button", { name: new RegExp(`${past.getUTCFullYear()}년 ${past.getUTCMonth() + 1}월 ${past.getUTCDate()}일`) }).click();
  await page.getByRole("main").getByLabel("학습 시간", { exact: true }).fill("29");
  await page.getByRole("main").getByLabel("한 줄 기록").fill(note);
  await page.getByRole("button", { name: "학습 시간 기록", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "학습 시간을 기록했습니다." })).toBeVisible();
  const row = page.getByRole("main").locator("article[data-study-session-id]").filter({ hasText: note });
  for (let index = 0; index < 100 && await row.count() === 0; index += 1) {
    const next = page.getByRole("navigation", { name: "학습 기록 페이지 탐색" }).getByRole("link", { name: "다음 페이지" });
    if (await next.count() === 0) break;
    const nextHref = await next.getAttribute("href");
    await next.click();
    await expect(page).toHaveURL((url) => `${url.pathname}${url.search}${url.hash}` === nextHref);
    await expect(page.getByRole("heading", { name: "학습 기록 내역", exact: true })).toBeVisible();
  }
  await expect(row).toContainText("수동 기록");
  await expect(row).toContainText(past.toISOString().slice(0, 10));
  await row.getByRole("button", { name: /기록 수정/ }).click();
  const dialog = page.getByRole("dialog", { name: "학습 기록 수정", exact: true });
  await dialog.getByLabel("학습 시간", { exact: true }).fill("19");
  await dialog.getByRole("button", { name: "학습 기록 수정", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(row).toContainText("19분");
  await row.getByRole("button", { name: /기록 삭제/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "학습 기록 삭제", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("opens, saves, and reloads a selected past learning review", async ({ page }) => {
  const wins = "지난 학습 주의 기록과 테스트 결과를 읽고 누락된 증거를 다시 보완했습니다.";
  await page.goto("/learning/review?week=2025-01-08");
  await expect(page.getByRole("main").getByText("2025-01-06 ~ 2025-01-12", { exact: false })).toBeVisible();
  // Confirm a client state change before replacing a server-rendered, nonempty
  // textarea: hydration can otherwise reset fill()'s selection before insertion.
  const energyGroup = page.getByRole("radiogroup", { name: "선택한 주 에너지", exact: true });
  const fourthEnergy = energyGroup.getByRole("radio", { name: /^4\s*점$/ });
  const energy = await fourthEnergy.isChecked()
    ? energyGroup.getByRole("radio", { name: /^5\s*점$/ })
    : fourthEnergy;
  await energy.click();
  await expect(energy).toBeChecked();
  await page.getByRole("main").getByLabel("선택한 주에 남긴 증거").fill(wins);
  await page.getByRole("main").getByLabel("막힌 점과 원인").fill("기록한 날짜와 실제 활동 날짜를 다시 맞춰 확인했습니다.");
  await page.getByRole("main").getByLabel("다음 주의 가장 작은 계획").fill("다음 주에는 학습 기록의 정정과 주간 합계 반영을 실제 화면에서 검증합니다.");
  await expect(page.getByRole("main").getByLabel("선택한 주에 남긴 증거")).toHaveValue(wins);
  await page.getByRole("button", { name: "선택한 주 회고 저장", exact: true }).click();
  await expect(page.getByText("선택한 주의 회고를 저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main").getByLabel("선택한 주에 남긴 증거")).toHaveValue(wins);
  await expect(energy).toBeChecked();
  await page.getByRole("link", { name: "이전 주", exact: true }).click();
  await expect(page).toHaveURL(/week=2024-12-30/);
  await expect(page.getByRole("main").getByLabel("선택한 주에 남긴 증거")).toHaveValue("");
});

test("learning mutation rejects a foreign origin in the same Life OS session", async ({ request }) => {
  const response = await request.post("/api/learning/plan", { headers: { origin: "https://unrelated.invalid" }, data: { lessonSlug: "semantic-html", plannedOn: "2099-01-01", durationMinutes: 40 } });
  expect(response.status()).toBe(401);
});

for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
  test(`${profile}: learning navigation and prose fit in light and dark themes`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(90_000);
    test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold contexts already cover both screens once");
    const context = await browser.newContext({ ...devices[profile], baseURL, storageState: testInfo.project.use.storageState });
    const page = await context.newPage();
    try {
      for (const theme of ["light", "dark"] as const) {
        // One init script per context would otherwise compete with the previous theme.
        await page.goto("/learning");
        await page.evaluate((value) => localStorage.setItem("theme", value), theme);
        await page.goto("/learning/workshops/week-05");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(1);
        if (profile.includes("Cover")) await page.getByRole("button", { name: "학습 메뉴", exact: true }).click();
        await expect(page.getByRole("navigation", { name: "학습 메뉴" }).getByRole("link", { name: "커리큘럼", exact: true })).toBeVisible();
        const result = await new AxeBuilder({ page }).analyze();
        expect(result.violations.filter((violation) => ["serious", "critical"].includes(violation.impact ?? ""))).toEqual([]);

        for (const path of ["/learning", "/learning/review", "/learning/assignments"]) {
          await page.goto(path);
          const control = path === "/learning"
            ? page.getByRole("button", { name: "공부한 날짜", exact: true })
            : path === "/learning/review"
              ? page.getByRole("button", { name: "회고할 주의 날짜", exact: true })
              : page.getByRole("combobox", { name: "과제 상태", exact: true });
          await expect(control).toBeVisible();
          await control.focus();
          await expect(control).toBeFocused();
          if (path === "/learning/review") {
            await expect(page.getByRole("button", { name: "다음 주", exact: true })).toBeDisabled();
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
        }
      }
    } finally { await context.close(); }
  });
}
