import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createServer } from "./server.mjs";

const server = createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toHaveCount(
    1,
  );
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "본문으로 건너뛰기" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await page.getByText("알림 이메일", { exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "알림 이메일" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "학습 시간 보기" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("예상 학습 시간은 90분입니다.")).toBeVisible();
  for (const width of [390, 195]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `landing width ${width}`,
    );
  }
  const axe = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    axe.violations
      .filter((issue) => ["critical", "serious"].includes(issue.impact))
      .map((issue) => issue.id),
    [],
  );
  await page.goto(
    pathToFileURL(path.resolve("learning-labs/week-02/roadmap-assignment.html"))
      .href,
  );
  await expect(page.getByRole("article")).toHaveCount(16);
  for (const width of [320, 768, 1440, 160]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `roadmap width ${width}`,
    );
  }
  await page.setViewportSize({ width: 320, height: 900 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#record$/);
  console.log(
    "PASS: Week1 landmarks/names/keyboard, 390/195px layout; Week2 16 cards, 320/768/1440/160px layout and Enter navigation. Half-width checks approximate reflow only; native browser 200% zoom remains a separate manual check.",
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
