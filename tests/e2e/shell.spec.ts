import { expect, test } from "@playwright/test";

test("opens Today and creates an inbox task", async ({ page }, testInfo) => {
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: /좋은|오늘도/ })).toBeVisible();
  await page.getByRole("button", { name: "인박스에 빠르게 추가" }).click();
  const title = `E2E ${testInfo.project.name} ${Date.now()}`;
  await page.getByLabel("작업 제목").fill(title);
  await page.getByRole("button", { name: "인박스에 추가" }).click();
  await expect(page.getByText("인박스에 추가했습니다.")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByText(title)).toBeVisible();
});

test("renders calendar views and mobile navigation", async ({ page }, testInfo) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("hydrated")) {
      hydrationErrors.push(message.text());
    }
  });
  await page.goto("/calendar?view=month");
  await expect(page.getByRole("heading", { name: /년.*월/ })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await expect(page.getByRole("navigation", { name: "모바일 주 내비게이션" })).toBeVisible();
    await page.getByRole("button", { name: "더보기" }).click();
    await expect(page.getByRole("link", { name: "가계" })).toBeVisible();
    await expect(page.getByRole("link", { name: "설정" })).toBeVisible();
    await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  } else {
    await expect(page.getByRole("navigation", { name: "주 내비게이션" })).toBeVisible();
  }
  expect(hydrationErrors).toEqual([]);
});
