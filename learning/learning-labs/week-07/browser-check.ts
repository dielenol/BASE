import { chromium, expect } from "@playwright/test";

const baseURL = "http://127.0.0.1:3217";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`${baseURL}/dashboard`);
  await expect(
    page.getByRole("heading", { name: "학습 대시보드" }),
  ).toBeVisible();
  await expect(page.getByText("총 35분", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "학습 시간 기록", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "학습 시간", exact: true }),
  ).toBeFocused();
  await expect(page.locator("#minutes-error")).not.toBeEmpty();
  await page
    .getByRole("textbox", { name: "학습 시간", exact: true })
    .fill("25");
  await page
    .getByRole("textbox", { name: "학습 시간", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "기록 중", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("총 60분", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "빈 데이터 상태 관찰" }).click();
  await expect(
    page.getByText("아직 학습 기록이 없습니다.", { exact: false }),
  ).toBeVisible();
  console.log(
    "PASS: Card composition, named input, error focus, keyboard submit, pending, derived total, empty state",
  );

  await page.goto(`${baseURL}/learn/http`);
  await expect(
    page.getByRole("heading", { name: "HTTP 요청을 읽는 법" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "학습 시작", exact: true }).click();
  await expect(page.getByText("started", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "학습 완료", exact: true }).click();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();
  const response = await page.request.get(`${baseURL}/api/progress`);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({
    lessonId: "http",
    status: "completed",
  });
  console.log(
    "PASS: actual MDX and Server Action DB save, revalidation, reload, HTTP progress read",
  );

  await page.goto(baseURL);
  await page.getByRole("link", { name: "느린 조회 관찰" }).click();
  await expect(
    page.getByRole("status", { name: "" }).filter({ hasText: "레슨과 진도" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "HTTP 요청을 읽는 법" }),
  ).toBeVisible();
  await page.goto(`${baseURL}/learn/missing`);
  await expect(
    page.getByRole("heading", { name: "레슨을 찾을 수 없습니다" }),
  ).toBeVisible();
  await page.goto(`${baseURL}/learn/http?scenario=db-error`);
  await expect(
    page.getByRole("heading", { name: "진도를 불러오지 못했습니다" }),
  ).toBeVisible();
  // A development error overlay can intercept a click; navigate via the recovery link's actual href.
  const recovery = page.getByRole("link", { name: "오류 주입 없이 복구" });
  const href = await recovery.getAttribute("href");
  expect(href).toBe("/learn/http");
  await page.goto(`${baseURL}${href}`);
  await expect(page.getByText("completed", { exact: true })).toBeVisible();
  console.log(
    "PASS: actual loading, missing MDX, PostgreSQL error boundary and recovery with retained progress",
  );
} finally {
  await browser.close();
}
