import { expect, test } from "@playwright/test";

const viewports = [
  { name: "desktop", width: 1440, height: 1000, scrollsCalendar: false },
  { name: "Galaxy Z Fold cover", width: 344, height: 882, scrollsCalendar: true },
  { name: "Galaxy Z Fold main", width: 768, height: 884, scrollsCalendar: true },
] as const;

test("keeps the available-cash calendar and header actions readable across responsive layouts", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "One browser covers the explicit viewport matrix.");

  for (const viewport of viewports) {
    await test.step(viewport.name, async () => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/ledger/cashflow");

      await expect(page.getByRole("heading", { name: "가용현금" })).toBeVisible();
      const header = page.locator("header").filter({ has: page.locator("[data-page-guide-trigger]") });
      const headerContent = header.locator("[data-page-header-content]");
      const headerActions = header.locator("[data-page-header-actions]");

      if (viewport.width < 640) {
        const mobileAlignment = await header.evaluate((element) => {
          const content = element.querySelector<HTMLElement>("[data-page-header-content]");
          const actions = element.querySelector<HTMLElement>("[data-page-header-actions]");
          return content && actions
            ? Math.abs(content.getBoundingClientRect().left - actions.getBoundingClientRect().left)
            : Number.POSITIVE_INFINITY;
        });
        expect(mobileAlignment).toBeLessThanOrEqual(1);
      } else {
        await expect(headerContent).toBeVisible();
        await expect(headerActions).toBeVisible();
      }

      const plannedIncome = page.locator('[data-summary-metric="예정 수입"]');
      await expect(plannedIncome.locator(".lucide-trending-up")).toHaveCount(1);
      await expect(plannedIncome.locator(".lucide-plus")).toHaveCount(0);

      const calendar = page.locator("[data-cashflow-calendar-scroll]");
      const firstBalance = calendar.locator("[data-cashflow-calendar-balance]").first();
      await expect(calendar).toBeVisible();
      await expect(firstBalance).toBeVisible();

      const balanceLayouts = await calendar.locator("[data-cashflow-calendar-balance]")
        .evaluateAll((elements) => elements.map((element) => {
          const styles = window.getComputedStyle(element);
          const cell = element.closest<HTMLElement>("[data-cashflow-calendar-cell]");
          return {
            fitsCell: cell
              ? element.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 0.5
              : false,
            fontSize: Number.parseFloat(styles.fontSize),
            textOverflow: styles.textOverflow,
            whiteSpace: styles.whiteSpace,
          };
        }));
      expect(balanceLayouts.length).toBeGreaterThan(0);
      expect(balanceLayouts.every((layout) => (
        layout.fitsCell &&
        layout.fontSize >= 14 &&
        layout.textOverflow === "clip" &&
        layout.whiteSpace === "nowrap"
      ))).toBe(true);

      const calendarScrolls = await calendar.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      );
      expect(calendarScrolls).toBe(viewport.scrollsCalendar);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});
