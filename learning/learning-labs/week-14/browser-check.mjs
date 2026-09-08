import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { setTimeout as delay } from "node:timers/promises";
import { startStreamServer } from "./stream.mjs";
const app = await startStreamServer();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(app.url);
  const start = page.getByRole("button", { name: "힌트 요청" });
  await start.click();
  await page.getByRole("button", { name: "생성 중단" }).click();
  await page.getByText("중단됨", { exact: false }).waitFor();
  await delay(180);
  assert.equal(app.state.active, 0);
  await start.click();
  await page.getByText("완료", { exact: true }).waitFor();
  await page.getByLabel("응답 조건").selectOption("empty");
  await start.click();
  await page.getByText("빈 응답입니다.", { exact: false }).waitFor();
  await page.getByLabel("응답 조건").selectOption("error");
  await start.click();
  await page
    .getByText("힌트를 불러오지 못했습니다.", { exact: false })
    .waitFor();
  assert.equal(
    await page.getByRole("link", { name: "기본 과제로 계속하기" }).isVisible(),
    true,
  );
  console.log(
    "PASS: browser cancel, retry, normal, empty, error, fallback link",
  );
} finally {
  await browser.close();
  await app.close();
}
