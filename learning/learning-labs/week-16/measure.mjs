import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { pathToFileURL } from "node:url";
import { startStreamServer } from "../week-14/stream.mjs";
export const budget = { firstHintMedianMs: 800, seriousOrCritical: 0 };
export function assess(report) {
  return (
    Number.isFinite(report.medianMs) &&
    report.samplesMs.length >= 3 &&
    report.medianMs <= budget.firstHintMedianMs &&
    report.seriousOrCritical <= budget.seriousOrCritical &&
    report.keyboardWorks
  );
}
export async function measure(latencyMs = 150) {
  const app = await startStreamServer(0, latencyMs);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const page = await context.newPage();
    const samplesMs = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.goto(app.url);
      const elapsed = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const output = document.getElementById("output");
            const started = performance.now();
            const observer = new MutationObserver(() => {
              if (output.textContent) {
                observer.disconnect();
                resolve(performance.now() - started);
              }
            });
            observer.observe(output, {
              childList: true,
              subtree: true,
              characterData: true,
            });
            document.getElementById("start").click();
          }),
      );
      samplesMs.push(elapsed);
      await page.getByText("완료", { exact: true }).waitFor();
    }
    const accessibility = await new AxeBuilder({ page }).analyze();
    await page.goto(app.url);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const focused = await page
      .getByRole("button", { name: "힌트 요청" })
      .evaluate((element) => element === document.activeElement);
    await page.keyboard.press("Enter");
    await page.getByText("완료", { exact: true }).waitFor();
    return {
      samplesMs,
      medianMs: [...samplesMs].sort((a, b) => a - b)[1],
      seriousOrCritical: accessibility.violations.filter((v) =>
        ["serious", "critical"].includes(v.impact),
      ).length,
      keyboardWorks: focused,
      viewport: "375x812",
      metric: "click-to-first-text DOM update; local lab, not Core Web Vitals",
    };
  } finally {
    await browser.close();
    await app.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const report = await measure(process.argv.includes("--slow") ? 1100 : 150);
  console.log(
    JSON.stringify({ budget, ...report, passed: assess(report) }, null, 2),
  );
  if (!assess(report)) process.exitCode = 1;
}
