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
