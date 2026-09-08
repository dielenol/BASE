import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";
import { workshopDatabaseUrl } from "../../week-07/database-url";

const origin = "http://127.0.0.1:3217";
const sql = postgres(workshopDatabaseUrl(), { max: 1 });
const snapshot =
  await sql`select * from workshop_frontend_progress where user_id='local-learner' order by lesson_id`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 900 },
  });
  const page = await context.newPage();
  const rows = () =>
    sql`select * from workshop_frontend_progress where user_id='local-learner' order by lesson_id`;
  await page.goto(`${origin}/dashboard`);
  await expect(
    page.getByRole("heading", { name: "수업과 저장된 진도" }),
  ).toBeVisible();
  const search = page.getByRole("searchbox", { name: "수업 검색" });
  await search.fill("absent");
  await expect(page.getByRole("status")).toHaveText("검색 결과 없음");
  await search.fill("http");
  await expect(page.getByRole("status")).toHaveText("1개 결과");
  await page.getByRole("link", { name: "HTTP 요청", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "HTTP 요청을 읽는 법" }),
  ).toBeVisible();
  const input = page.getByRole("textbox", { name: "학습 시간", exact: true });
  const before = await rows();
  await input.fill("1.5");
  await page
    .getByRole("button", { name: "시간과 완료 저장", exact: true })
    .click();
  await expect(page.locator("#minutes-error")).toContainText("정수");
  await expect(input).toHaveValue("1.5");
  await expect(input).toBeFocused();
  assert.deepEqual(await rows(), before);
  const api = `${origin}/api/frontend-progress`;
  const invalid = await page.request.post(api, {
    headers: { origin },
    data: { lessonId: "http", minutes: "601" },
  });
  expect(invalid.status()).toBe(400);
  const invalidBody = await invalid.json();
  expect(invalidBody.writes).toBe(0);
  expect(invalidBody.fieldErrors.minutes.length).toBeGreaterThan(0);
  for (const payload of [
    { lessonId: "missing", minutes: "25" },
    { lessonId: "http", minutes: "25", userId: "forged" },
  ]) {
    expect(
      (
        await page.request.post(api, { headers: { origin }, data: payload })
      ).status(),
    ).toBe(400);
  }
  expect(
    (
      await page.request.post(api, {
        headers: { origin: "https://foreign.test" },
        data: { lessonId: "http", minutes: "25" },
      })
    ).status(),
  ).toBe(403);
  assert.deepEqual(await rows(), before);
  const minutes =
    before.find((row) => row.lesson_id === "http")?.minutes === 25 ? 26 : 25;
  await input.fill(String(minutes));
  await input.press("Enter");
  await expect(page.getByTestId("detail-progress")).toHaveText(
    `completed · ${minutes}분`,
  );
  await expect(page.getByRole("status")).toContainText("저장했습니다");
  const after = await rows();
  assert.equal(after.filter((row) => row.lesson_id === "http").length, 1);
  assert.equal(after.find((row) => row.lesson_id === "http")?.minutes, minutes);
  const duplicate = await page.request.post(api, {
    headers: { origin },
    data: { lessonId: "http", minutes: String(minutes) },
  });
  expect(duplicate.status()).toBe(200);
  expect((await duplicate.json()).writes).toBe(0);
  assert.deepEqual(await rows(), after);
  await page.reload();
  await expect(page.getByTestId("detail-progress")).toHaveText(
    `completed · ${minutes}분`,
  );
  await page.getByRole("link", { name: "수업 목록으로", exact: true }).click();
  await expect(page.getByTestId("progress-http")).toHaveText(
    `completed · ${minutes}분`,
  );
  await page.reload();
  await expect(page.getByTestId("progress-http")).toHaveText(
    `completed · ${minutes}분`,
  );
  const response = await page.request.get(api);
  expect(response.status()).toBe(200);
  expect(
    (await response.json()).lessons.find(
      (row: { id: string }) => row.id === "http",
    ).minutes,
  ).toBe(minutes);
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  const axe = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    axe.violations
      .filter((item) => ["serious", "critical"].includes(item.impact ?? ""))
      .map((item) => item.id),
    [],
  );
  await search.focus();
  await search.press("Tab");
  await expect(
    page.getByRole("link", { name: "HTTP 요청", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(input).toBeVisible();
  await page.goto(`${origin}/dashboard?scenario=slow`, { waitUntil: "commit" });
  await expect(page.getByRole("status")).toHaveText(
    "수업 목록과 진도를 불러오는 중",
  );
  await expect(
    page.getByRole("heading", { name: "수업과 저장된 진도" }),
  ).toBeVisible();
  expect((await page.request.get(`${api}?scenario=db-error`)).status()).toBe(
    503,
  );
  await page.goto(`${origin}/dashboard?scenario=db-error`);
  await expect(
    page.getByRole("heading", { name: "목록을 불러오지 못했습니다" }),
  ).toBeVisible();
  const recovery = await page
    .getByRole("link", { name: "오류 주입 없이 목록 복구" })
    .getAttribute("href");
  await page.goto(`${origin}${recovery}`);
  await expect(page.getByTestId("progress-http")).toHaveText(
    `completed · ${minutes}분`,
  );
  await page.goto(`${origin}/learn/missing`);
  await expect(
    page.getByRole("heading", { name: "레슨을 찾을 수 없습니다" }),
  ).toBeVisible();
  console.log(
    "PASS: real Next MDX + PostgreSQL list/card/form/action, invalid minutes fieldErrors and DB writes=0, rejected invalid lesson/owner/origin, duplicate writes=0, detail/list/reload/API=DB, keyboard/375px/axe, DB error and recovery",
  );
} finally {
  await browser.close();
  await sql.begin(async (tx) => {
    await tx`delete from workshop_frontend_progress where user_id='local-learner'`;
    if (snapshot.length)
      await tx`insert into workshop_frontend_progress ${tx(snapshot, "user_id", "lesson_id", "minutes", "status", "version")}`;
  });
  await sql.end();
}
