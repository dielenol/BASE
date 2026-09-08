import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { startServer } from "./service.mjs";
const app = await startServer();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(app.url + "/?mode=failure");
  await page.getByText("오류가 나도 학습은 계속됩니다").waitFor();
  await page
    .getByText("진도를 불러오지 못했습니다.", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "진도 다시 불러오기" }).click();
  await page.getByText("아직 제출이 없습니다.", { exact: false }).waitFor();
  assert.equal(
    app.requests.lesson,
    1,
    "retry must not reload the successful lesson",
  );
  await page.getByLabel("구현 요약").fill("키보드와 복구 흐름을 검증했습니다");
  await page.getByLabel("저장 실패 주입").check();
  await page.getByRole("button", { name: "제출 증거 저장" }).click();
  await page.getByText("저장하지 못했습니다.", { exact: false }).waitFor();
  assert.equal(
    await page.getByLabel("구현 요약").inputValue(),
    "키보드와 복구 흐름을 검증했습니다",
  );
  await page.getByLabel("저장 실패 주입").uncheck();
  await page.getByRole("button", { name: "제출 증거 저장" }).click();
  await page.getByText("증거 저장 완료").waitFor();
  await page.goto(app.url + "/?mode=failure&persistent=1");
  const retry = page.getByRole("button", { name: "진도 다시 불러오기" });
  await retry.click();
  await page.getByText("수동 재시도 1/2").waitFor();
  await retry.click();
  await page.getByText("재시도 한도입니다.", { exact: false }).waitFor();
  assert.equal(await retry.isDisabled(), true);
  console.log(
    "PASS: partial failure, scoped retry, preserved input, retry limit",
  );
} finally {
  await browser.close();
  await app.close();
}
