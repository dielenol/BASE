import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const payload = '<img src="data:," onerror="window.__xss = true">';
  await page.setContent(
    '<main><h1>입력 렌더링 실험</h1><div id="output"></div></main>',
  );
  await page.evaluate((value) => {
    window.__xss = false;
    document.getElementById("output").innerHTML = value;
  }, payload);
  await page.waitForFunction(() => window.__xss === true);
  await page.setContent(
    '<main><h1>입력 렌더링 실험</h1><div id="output"></div></main>',
  );
  await page.evaluate((value) => {
    window.__xss = false;
    document.getElementById("output").textContent = value;
  }, payload);
  assert.equal(await page.locator("#output img").count(), 0);
  assert.equal(await page.locator("#output").textContent(), payload);
  assert.equal(await page.evaluate(() => window.__xss), false);
  console.log(
    "PASS: innerHTML executed fixture; textContent preserved literal data",
  );
} finally {
  await browser.close();
}
