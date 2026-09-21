import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runBrowserCheck(workspace, card = "base", { expectStarterBug = false } = {}) {
  if (!["base", "card-a", "card-b"].includes(card)) throw new Error("지원 범위: base, card-a, card-b");
  const require = createRequire(path.join(workspace, "package.json"));
  const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "0"], {
    cwd: workspace,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  let origin;
  let spawnError;
  child.on("error", (error) => { spawnError = error; });
  const capture = (chunk) => {
    log = (log + chunk.toString()).slice(-16_000);
    origin ??= log.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
  };
  child.stdout.on("data", capture);
  child.stderr.on("data", capture);
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const signal = (name) => {
      try {
        if (process.platform === "win32") child.kill(name);
        else process.kill(-child.pid, name);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    };
    signal("SIGTERM");
    for (let i = 0; i < 40 && child.exitCode === null && child.signalCode === null; i += 1) await pause(100);
    if (child.exitCode === null && child.signalCode === null) signal("SIGKILL");
  };
  const interrupt = () => { void stop().finally(() => process.exit(130)); };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  let browser;
  try {
    const deadline = Date.now() + 45_000;
    while (!origin) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null || Date.now() > deadline) throw new Error(`개인 실습 서버 시작 실패:\n${log}`);
      await pause(100);
    }
    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const runtimeErrors = [];
    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    await page.goto(origin, { timeout: 45_000 });
    const search = page.getByRole("searchbox", { name: "수업 검색" });
    const alert = page.getByRole("region", { name: "학습 카탈로그" }).getByRole("alert");
    const status = page.getByRole("status");
    const results = page.getByRole("list", { name: "검색 결과" });
    await expect(status).toHaveText("5개 결과");

    const oldResponse = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === "R");
    const oldRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("q") === "R");
    await search.fill("R");
    await oldRequest;
    await search.fill("React");
    await expect(status).toHaveText("2개 결과");
    await (await oldResponse).finished();
    // The network body and React's following paint must both finish before observing the race.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (expectStarterBug) {
      await expect(search).toHaveValue("R");
      await expect(results).toContainText("Browser 요청 처리");
      assert.deepEqual(runtimeErrors, []);
      console.log("PASS starter: 실제 HTTP 응답 역전으로 React 검색이 R로 덮이는 결함 재현");
      return;
    }
    await expect(search).toHaveValue("React");
    await expect(status).toHaveText("2개 결과");
    await expect(results).not.toContainText("Browser 요청 처리");
    await expect(results).toContainText("React 상태 읽기");

    await search.fill("absent");
    await expect(status).toHaveText("검색 결과 없음");
    await search.fill("React");
    await expect(status).toHaveText("2개 결과");
    await page.getByRole("button", { name: "현재 검색 1회 실패" }).click();
    await expect(alert).toContainText("HTTP 503");
    await expect(search).toHaveValue("React");
    const retry = page.getByRole("button", { name: "다시 시도", exact: true });
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(status).toHaveText("2개 결과");
    await expect(alert).toHaveCount(0);

    if (card === "card-a") {
      const filter = page.getByRole("button", { name: "30분 이하만", exact: true });
      await filter.click();
      await expect(filter).toHaveAttribute("aria-pressed", "true");
      await expect(status).toHaveText("1개 결과");
      await expect(results).toContainText("React 상태 읽기");
      await expect(results).not.toContainText("React 오류 경계");
      await search.fill("");
      await expect(status).toHaveText("2개 결과");
      await expect(results).toContainText("TypeScript 타입 좁히기");
      await filter.click();
      await expect(filter).toHaveAttribute("aria-pressed", "false");
      await expect(status).toHaveText("5개 결과");
    }
    if (card === "card-b") {
      await search.fill("");
      await expect(status).toHaveText("5개 결과");
      const order = page.getByRole("button", { name: "제목순 정렬", exact: true });
      await order.click();
      await expect(order).toHaveAttribute("aria-pressed", "true");
      await expect(results.locator("strong")).toHaveText(["Browser 요청 처리", "CSS 레이아웃", "React 상태 읽기", "React 오류 경계", "TypeScript 타입 좁히기"]);
      await page.getByRole("button", { name: "현재 검색 1회 실패" }).click();
      await expect(alert).toContainText("HTTP 503");
      await page.getByRole("button", { name: "다시 시도", exact: true }).click();
      await expect(order).toHaveAttribute("aria-pressed", "true");
      await expect(results.locator("strong").first()).toHaveText("Browser 요청 처리");
      await order.click();
      await expect(order).toHaveAttribute("aria-pressed", "false");
      await expect(results.locator("strong").first()).toHaveText("TypeScript 타입 좁히기");
    }

    // General responsive widths, not a device-profile claim.
    for (const width of [360, 768, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await search.focus();
      assert.notEqual(await search.evaluate((element) => getComputedStyle(element).outlineStyle), "none");
      const axe = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(axe.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id), []);
    }
    assert.deepEqual(runtimeErrors, []);
    console.log(`PASS ${card}: 실제 API 검색 경쟁·빈 결과·HTTP 오류/동일 검색 재시도·키보드·반응형·axe serious/critical=0`);
  } finally {
    try { await browser?.close(); } finally {
      await stop();
      process.removeListener("SIGINT", interrupt);
      process.removeListener("SIGTERM", interrupt);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runBrowserCheck(process.cwd(), process.argv.slice(2).find((arg) => arg !== "--") ?? "base");
}
