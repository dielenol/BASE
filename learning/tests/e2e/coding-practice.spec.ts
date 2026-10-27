import { readFile } from "node:fs/promises";
import path from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { practiceProblems } from "../../src/lib/coding-tests/practice-catalog";

const route = "/learning/coding-tests/complexity-and-problem-solving/closest-temperature";
const solution = "function closestTemperature(values: number[]): number | null { return values.reduce<number | null>((best, v) => best === null || Math.abs(v) < Math.abs(best) || (Math.abs(v) === Math.abs(best) && v > best) ? v : best, null); }";
const editor = (page: Page) => page.getByRole("textbox", { name: "풀이 코드", exact: true });
const result = (page: Page) => page.getByRole("region", { name: "실행 결과" });
async function open(page: Page) {
  await page.goto(route);
  await expect(editor(page)).toBeEnabled();
}
async function submit(page: Page, code: string, button = "전체 테스트 채점") {
  await editor(page).fill(code);
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByRole("button", { name: button, exact: true })).toBeEnabled({ timeout: 20000 });
}

test("browser practice runs TS/JS, persists drafts and connects honest evidence", async ({ page }) => {
  test.setTimeout(90000);
  await open(page);
  // Another project may have saved a solved attempt for this shared test user.
  // Establish the draft state whose preservation this import flow verifies.
  await page.getByRole("combobox", { name: "풀이 결과", exact: true }).click();
  await page.getByRole("option", { name: "시도함", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "풀이 결과", exact: true })).toContainText("시도함");
  await submit(page, solution);
  await expect(result(page)).toContainText("통과 6 · 실패 0 · 오류 0");
  await page.getByLabel("풀이 전략", { exact: true }).fill("사용자가 작성하던 전략은 채점 결과를 가져와도 그대로 남아야 합니다.");
  await page.getByRole("button", { name: "최근 채점 결과 가져오기" }).click();
  await expect(page.getByLabel("테스트 증거", { exact: true })).toHaveValue(/6\/6 통과/);
  await expect(page.getByLabel("풀이 전략", { exact: true })).toHaveValue(/사용자가 작성하던 전략/);
  await expect(page.getByRole("combobox", { name: "풀이 결과", exact: true })).toContainText("시도함");
  await page.reload();
  await expect(editor(page)).toHaveValue(solution);
  await expect(page.getByRole("heading", { name: "최근 제출 기록", exact: true })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "코드 내려받기", exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.ts$/);
  expect(await readFile((await download.path())!, "utf8")).toBe(solution);
  await page.getByRole("combobox", { name: "실행 언어" }).click();
  await page.getByRole("option", { name: "JavaScript", exact: true }).click();
  await expect(editor(page)).not.toHaveValue(solution);
  await submit(page, "function closestTemperature() { console.log('debug'); return 42; }");
  await expect(result(page)).toContainText("실패 6");
  await expect(result(page)).toContainText("debug");
  await page.getByRole("combobox", { name: "실행 언어" }).click();
  await page.getByRole("option", { name: "TypeScript", exact: true }).click();
  await expect(editor(page)).toHaveValue(solution);
  await page.getByLabel("직접 입력할 함수 인수 (JSON 배열)").fill("[[9,-1,4]]");
  await page.getByRole("button", { name: "직접 입력 실행" }).click();
  await expect(result(page)).toContainText("출력 1");
  await expect(result(page)).toContainText("-1");
  await expect(page.locator('iframe[title="코딩 연습 실행 공간"]')).toHaveCount(0);
});

test("isolated execution stops loops, rejects network access and recovers", async ({ page }) => {
  test.setTimeout(90000);
  const probes: string[] = [];
  const blockedProbes: string[] = [];
  const receivedProbes: string[] = [];
  page.on("request", (request) => { if (request.url().includes("coding-sandbox-probe")) probes.push(request.url()); });
  page.on("requestfailed", (request) => {
    if (request.url().includes("coding-sandbox-probe") && /csp|blocked/i.test(request.failure()?.errorText ?? "")) blockedProbes.push(request.url());
  });
  page.on("response", (response) => { if (response.url().includes("coding-sandbox-probe")) receivedProbes.push(response.url()); });
  await open(page);
  await submit(page, "function closestTemperature() { while (true) {} }", "예제 실행");
  await expect(result(page)).toContainText("3초 실행 제한");
  await submit(page, "function closestTemperature() { throw new Error('재현한 오류'); }", "예제 실행");
  await expect(result(page)).toContainText("재현한 오류");
  await submit(page, "function closestTemperature( {", "예제 실행");
  await expect(result(page)).toContainText("코드를 실행하지 못했습니다");
  const origin = new URL(page.url()).origin;
  await page.getByLabel("직접 입력할 함수 인수 (JSON 배열)").fill("[]");
  await submit(page, `async function closestTemperature() {
    const blocked = [];
    for (const action of [() => fetch('${origin}/api/coding-sandbox-probe', {credentials:'include'}), () => import('${origin}/coding-sandbox-probe.js')]) {
      try { await action(); blocked.push(false); } catch { blocked.push(true); }
    }
    return {blocked, storage: typeof localStorage, document: typeof document, nestedWorker: typeof Worker, scripts: typeof importScripts};
  }`, "직접 입력 실행");
  await expect(result(page)).toContainText('"blocked":[true,true]');
  await expect(result(page)).toContainText('"storage":"undefined"');
  await expect(result(page)).toContainText('"nestedWorker":"undefined"');
  await expect(result(page)).toContainText('"scripts":"undefined"');
  expect(receivedProbes).toEqual([]);
  // Chromium emits a request event for CSP-blocked dynamic imports, even though
  // no network response is received. Every emitted probe must fail at CSP.
  expect(probes.every((url) => blockedProbes.includes(url))).toBe(true);
  await editor(page).fill("function closestTemperature() { while(true) {} }");
  await page.getByRole("button", { name: "예제 실행", exact: true }).click();
  await page.getByRole("button", { name: "실행 중단", exact: true }).click();
  await expect(result(page)).toContainText("실행을 중단했습니다");
  await submit(page, solution);
  await expect(result(page)).toContainText("통과 6 · 실패 0 · 오류 0");
  await submit(page, "function closestTemperature() { for(let i=0;i<100;i++) console.log('line'+i); return 2; }", "예제 실행");
  await expect(result(page)).toContainText("line29");
  await expect(result(page)).not.toContainText("line30");
  await editor(page).fill("function closestTemperature() { while(true) {} }");
  await page.getByRole("button", { name: "예제 실행", exact: true }).click();
  await page.getByRole("link", { name: /복잡도와 문제 분해/ }).first().click();
  await expect(page.locator('iframe[title="코딩 연습 실행 공간"]')).toHaveCount(0);
});

test("all 20 reference implementations pass the real browser judge", async ({ page }) => {
  test.setTimeout(180000);
  const contentDirectory = path.join(process.cwd(), "learning/content/coding-tests");
  const labs = ["01-complexity", "02-arrays-strings", "03-hash-prefix", "04-stack-queue", "05-sorting-search", "06-two-pointers", "07-backtracking", "08-graph-search", "09-heap-greedy", "10-dynamic-programming"];
  const content = ["01-complexity-problem-solving", "02-arrays-strings-simulation", "03-hash-prefix-sum", "04-stack-queue", "05-sorting-binary-search", "06-two-pointers-window", "07-recursion-backtracking", "08-graph-search", "09-heap-greedy", "10-dynamic-programming"];
  for (let i = 0; i < labs.length; i++) {
    const code = (await readFile(path.join(process.cwd(), "learning/learning-labs/coding", labs[i], "reference.ts"), "utf8")).replace(/\bexport /g, "");
    const mdx = await readFile(path.join(contentDirectory, `${content[i]}.mdx`), "utf8");
    const slugs = Array.from(mdx.matchAll(/slug: "([^"]+)"/g), (match) => match[1]);
    for (let j = 0; j < 2; j++) {
      await page.goto(`/learning/coding-tests/${slugs[0]}/${slugs[j + 1]}`);
      await expect(editor(page)).toBeEnabled();
      await submit(page, code);
      const count = practiceProblems[i * 2 + j].cases.length;
      await expect(result(page)).toContainText(`통과 ${count} · 실패 0 · 오류 0`);
    }
  }
});

test("coding workspace remains readable across desktop and Galaxy Fold states", async ({ browser }, testInfo) => {
  test.setTimeout(120000);
  const profiles = [
    { name: "desktop", options: { viewport: { width: 1440, height: 1000 } } },
    { name: "below-sm", options: { viewport: { width: 639, height: 1000 } } },
    { name: "above-sm", options: { viewport: { width: 640, height: 1000 } } },
    { name: "fold-cover", options: devices["Galaxy Z Fold 7 Cover"] },
    { name: "fold-main", options: devices["Galaxy Z Fold 7"] },
  ];
  for (const profile of profiles) {
    const context = await browser.newContext({ ...testInfo.project.use, ...profile.options, serviceWorkers: "block" });
    const page = await context.newPage();
    try {
      await open(page);
      const actual = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      expect(actual).toEqual(profile.options.viewport);
      await editor(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`${profile.name}-editor.png`) });
      await page.getByRole("button", { name: "전체 테스트 채점", exact: true }).evaluate((element) =>
        element.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await page.screenshot({ path: testInfo.outputPath(`${profile.name}-controls.png`) });
      const controls = await Promise.all(["예제 실행", "전체 테스트 채점", "실행 중단", "코드 내려받기"].map((name) =>
        page.getByRole("button", { name, exact: true }).boundingBox(),
      ));
      for (const [index, bounds] of controls.entries()) {
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(actual.width);
        expect(bounds!.y).toBeGreaterThanOrEqual(0);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(actual.height);
        for (const other of controls.slice(index + 1)) {
          const overlaps = bounds!.x < other!.x + other!.width && other!.x < bounds!.x + bounds!.width
            && bounds!.y < other!.y + other!.height && other!.y < bounds!.y + bounds!.height;
          expect(overlaps).toBe(false);
        }
      }
      await submit(page, "function closestTemperature() { throw new Error('긴 오류 설명 '.repeat(100)); }", "예제 실행");
      await result(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`${profile.name}-error.png`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const bounds = await editor(page).boundingBox();
      expect(bounds!.width).toBeGreaterThan(150);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(actual.width);
      const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) => entry.impact === "critical" || entry.impact === "serious");
      expect(violations).toEqual([]);
      await submit(page, solution);
      await result(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`${profile.name}-passed.png`) });
      await page.getByRole("button", { name: "최근 채점 결과 가져오기", exact: true }).click();
      await page.getByRole("region", { name: "풀이 증거 저장", exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`${profile.name}-evidence.png`) });
    } finally { await context.close(); }
  }
});
