import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { startAppliedAiServer } from "./server.mjs";

const app = await startAppliedAiServer();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(app.url);
  await page.getByRole("button", { name: "근거 포함 제안 만들기" }).click();
  await page.getByText("scope-v2 v2", { exact: false }).waitFor();
  await page.getByRole("button", { name: "제안을 승인하기" }).click();
  await page.getByRole("button", { name: "승인된 변경 실행하기" }).click();
  await page.getByText("변경 완료: review, version 1, 쓰기 1건").waitFor();
  assert.match(
    await page.locator("#plan").textContent(),
    /review, version 1, 변경 1건/,
  );
  await page.getByLabel("질문").fill("날씨");
  await page.getByRole("button", { name: "근거 포함 제안 만들기" }).click();
  await page
    .getByText("제안을 만들지 않았습니다: NO_GROUNDING", { exact: false })
    .waitFor();
  const fallback = page.getByRole("link", {
    name: "기본 학습 경로로 계속하기",
  });
  assert.equal(await fallback.isVisible(), true);
  await fallback.click();
  await page.getByRole("heading", { name: "기본 학습 경로: 스코프" }).waitFor();
  await page.getByText('["바깥", "안쪽"]', { exact: true }).waitFor();
  console.log(
    "PASS: browser proposal, citation, approval, exact plan write, no-grounding fallback lesson",
  );
} finally {
  await browser.close();
  await app.close();
}
