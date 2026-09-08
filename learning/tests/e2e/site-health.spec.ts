import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const path of [
  "/learning/glossary",
  "/learning/career",
  "/learning/career/evidence-bank",
  "/learning/hardware/glossary",
]) {
  test(`${path} renders without runtime or serious accessibility errors on mobile`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.filter((issue) =>
        ["serious", "critical"].includes(issue.impact ?? ""),
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}

for (const id of ["not-a-uuid", "00000000-0000-4000-8000-000000000000"]) {
  test(`invalid assignment ${id} renders a not-found page without a database error`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/learning/assignments/${id}`);
    await expect(
      page.getByRole("heading", { name: "과제를 찾을 수 없습니다" }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
      "content",
      /(?:^|,)\s*noindex\s*(?:,|$)/i,
    );
    await expect(
      page.getByRole("heading", { name: "학습 데이터를 불러오지 못했습니다" }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
