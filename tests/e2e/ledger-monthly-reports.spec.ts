import { readFile } from "node:fs/promises";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { Client } from "pg";
import * as XLSX from "xlsx";

import type { MonthlyLedgerReport } from "../../src/modules/ledger/report-types";

test.use({ serviceWorkers: "block" });

test("saves separate monthly sharing reports, tracks completion and exports the visible table", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Uses explicit desktop and Galaxy Fold contexts once.");
  test.setTimeout(180_000);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const month = today.slice(0, 7);
  const year = month.slice(0, 4);
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
  await client.connect();
  let owner: string | undefined;
  let original: Record<string, unknown> | undefined;
  let captured = false;
  const browserWrites: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/ledger") && !["GET", "HEAD"].includes(request.method())) {
      browserWrites.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  try {
    expect((await page.request.get(`/api/v1/ledger/reports?year=${year}`)).status()).toBe(200);
    const email = process.env.AUTH_DEV_EMAIL ?? process.env.ALLOWED_GOOGLE_EMAIL;
    expect(email).toBeTruthy();
    owner = (await client.query<{ id: string }>("select id from users where lower(email)=lower($1)", [email])).rows[0]?.id;
    expect(owner).toBeTruthy();
    original = (await client.query("select * from ledger_monthly_reports where user_id=$1 and month=$2", [owner, month])).rows[0];
    captured = true;
    const actualBefore = (await client.query("select * from ledger_entries where user_id=$1 order by id", [owner])).rows;
    await client.query("delete from ledger_monthly_reports where user_id=$1 and month=$2", [owner, month]);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/ledger/reports");
    await readyEditor(page);
    await expect(page.getByRole("heading", { name: "월별 공유 장부", exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "공유 가계부" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("textbox", { name: "급여 (원)", exact: true })).toHaveValue("0");
    await page.screenshot({ path: testInfo.outputPath("desktop-empty-overview-1440.png") });

    await page.getByRole("textbox", { name: "급여 (원)", exact: true }).fill("3288441");
    await page.getByRole("textbox", { name: "1번 금액", exact: true }).fill("157240");
    const longDetails = "함께 먹은 식사와 장보기 · 긴 상세내역도 줄바꿈되어 확인할 수 있는 공유 기록 ".repeat(3).trim();
    await page.getByRole("textbox", { name: "1번 상세내역", exact: true }).fill(longDetails);
    await page.getByRole("button", { name: "다음 달", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("저장하지 않은 변경");
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "1번 금액", exact: true })).toHaveValue("157,240");
    await page.route("**/api/v1/ledger/reports", async (route) => {
      if (route.request().method() === "PUT") await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "저장 오류" }) });
      else await route.continue();
    });
    await page.getByRole("button", { name: "장부 저장", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "장부를 확인해주세요" })).toContainText("저장");
    await expect(page.getByRole("textbox", { name: "1번 금액", exact: true })).toHaveValue("157,240");
    await page.unroute("**/api/v1/ledger/reports");
    await saveReport(page);
    await page.reload();
    await readyEditor(page);
    await expect(page.getByRole("textbox", { name: "1번 금액", exact: true })).toHaveValue("157,240");
    for (const width of [1440, 639, 640]) await captureEditor(page, { width, height: 1000 }, `desktop-edit-${width}`, testInfo);

    await page.getByRole("checkbox", { name: "정산 완료", exact: true }).check();
    await page.getByRole("checkbox", { name: "공유 완료", exact: true }).check();
    await saveReport(page);
    await page.reload();
    await readyEditor(page);
    await expect(page.getByRole("checkbox", { name: "정산 완료", exact: true })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "공유 완료", exact: true })).toBeChecked();
    const summary = page.getByRole("button", { name: `${Number(month.slice(5))}월 공유 완료`, exact: true });
    await expect(summary).toContainText(`정산 ${today}`);
    await expect(summary).toContainText(`공유 ${today}`);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await summary.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("desktop-shared-overview-1440.png") });

    await page.getByRole("tab", { name: "공유 미리보기", exact: true }).click();
    const preview = page.locator("[data-report-preview]");
    await expect(preview).toContainText(longDetails);
    await expect(preview).not.toContainText("정산 완료");
    await preview.screenshot({ path: testInfo.outputPath("desktop-preview-1440.png") });
    const imageDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "PNG 저장", exact: true }).click();
    const png = await imageDownload;
    expect(png.suggestedFilename()).toBe(`가계부-${month}.png`);
    await png.saveAs(testInfo.outputPath("shared-ledger.png"));
    expect((await readFile(testInfo.outputPath("shared-ledger.png"))).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    const spreadsheetDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Excel 저장", exact: true }).click();
    const xlsx = await spreadsheetDownload;
    await xlsx.saveAs(testInfo.outputPath("shared-ledger.xlsx"));
    const workbook = XLSX.read(await readFile(testInfo.outputPath("shared-ledger.xlsx")), { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
    expect(rows[4]).toEqual(["공용생활비", 157_240, longDetails]);
    expect(rows.flat().join(" ")).not.toMatch(/settledOn|sharedOn|revisionToken|정산 완료|공유 완료/);

    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
        userAgent: "Mozilla/5.0 (Linux; Android 14; SM-F946B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        storageState: testInfo.project.use.storageState, serviceWorkers: "block" });
      try {
        const mobile = await context.newPage();
        await mobile.goto("/ledger/reports");
        await readyEditor(mobile);
        await captureEditor(mobile, viewport, `galaxy-fold-edit-${viewport.width}`, testInfo);
        await mobile.getByRole("checkbox", { name: "공유 완료", exact: true }).scrollIntoViewIfNeeded();
        await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-status-${viewport.width}.png`) });
        await mobile.getByRole("checkbox", { name: "공유 완료", exact: true }).uncheck();
        const bottomSave = mobile.getByRole("button", { name: "작성 내용 저장", exact: true });
        await bottomSave.scrollIntoViewIfNeeded();
        await bottomSave.click({ trial: true });
        await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-bottom-save-${viewport.width}.png`) });
        await mobile.getByRole("tab", { name: "공유 미리보기", exact: true }).click();
        await mobile.locator("[data-report-preview]").scrollIntoViewIfNeeded();
        expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-preview-${viewport.width}.png`) });
        if (viewport.width < 520) {
          await mobile.locator('[data-report-preview] [data-slot="table-container"]').evaluate((element) => { element.scrollLeft = element.scrollWidth; });
          await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-preview-details-${viewport.width}.png`) });
        }
        const finalRow = mobile.locator("[data-report-preview] tbody tr").last();
        await mobile.locator('[data-report-preview] [data-slot="table-container"]').evaluate((element) => { element.scrollLeft = 0; });
        await finalRow.evaluate((element) => element.scrollIntoView({ block: "center" }));
        await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-preview-totals-${viewport.width}.png`) });
      } finally { await context.close(); }
    }

    await page.getByRole("tab", { name: "장부 작성", exact: true }).click();
    await page.getByRole("textbox", { name: "1번 금액", exact: true }).fill("160000");
    await expect(page.getByRole("checkbox", { name: "정산 완료", exact: true })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: "공유 완료", exact: true })).not.toBeChecked();
    const serverReport = ((await (await page.request.get(`/api/v1/ledger/reports?year=${year}`)).json()).reports as MonthlyLedgerReport[]).find((report) => report.month === month)!;
    const { revision, revisionToken, updatedAt, ...content } = serverReport;
    expect(Number.isFinite(Date.parse(updatedAt))).toBe(true);
    const concurrent = await page.request.put("/api/v1/ledger/reports", { data: {
      report: { ...content, salary: 4_000_000 }, expectedRevision: revision, expectedRevisionToken: revisionToken,
    } });
    expect(concurrent.status()).toBe(200);
    const conflictResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger/reports") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "장부 저장", exact: true }).click();
    expect((await conflictResponse).status()).toBe(409);
    await expect(page.getByRole("textbox", { name: "1번 금액", exact: true })).toHaveValue("160,000");
    await page.getByRole("button", { name: "저장된 장부 다시 불러오기", exact: true }).click();
    await page.getByRole("button", { name: "변경 버리기", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "급여 (원)", exact: true })).toHaveValue("4,000,000");
    expect((await client.query("select * from ledger_entries where user_id=$1 order by id", [owner])).rows).toEqual(actualBefore);
    expect(browserWrites.length).toBeGreaterThan(0);
    expect(new Set(browserWrites)).toEqual(new Set(["PUT /api/v1/ledger/reports"]));
  } finally {
    if (captured && owner) {
      if (original) await client.query("insert into ledger_monthly_reports (user_id,month,content,revision,revision_token,created_at,updated_at) values ($1,$2,$3::jsonb,$4,$5,$6,$7) on conflict (user_id,month) do update set content=excluded.content,revision=excluded.revision,revision_token=excluded.revision_token,created_at=excluded.created_at,updated_at=excluded.updated_at",
        [owner, month, JSON.stringify(original.content), original.revision, original.revision_token, original.created_at, original.updated_at]);
      else await client.query("delete from ledger_monthly_reports where user_id=$1 and month=$2", [owner, month]);
    }
    await client.end();
  }
});

test("retains the report draft across browser Back and Forward", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  page.on("dialog", (dialog) => dialog.dismiss());
  await page.goto("/ledger");
  await page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "공유 가계부", exact: true }).click();
  await readyEditor(page);
  await page.getByRole("textbox", { name: "1번 상세내역", exact: true }).fill("뒤로 가기 후에도 남아야 하는 초안");
  await page.goBack();
  if (new URL(page.url()).pathname !== "/ledger/reports") {
    await expect(page).toHaveURL(/\/ledger$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/ledger\/reports$/);
  }
  await expect(page.getByRole("textbox", { name: "1번 상세내역", exact: true })).toHaveValue("뒤로 가기 후에도 남아야 하는 초안");
  await page.getByText("작성 중이던 내용을 복원했습니다", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("history-restored.png") });
});

async function readyEditor(page: Page) {
  // Exercise a client-only interaction before screenshots alter input caret styles.
  await page.getByRole("tab", { name: "공유 미리보기", exact: true }).click();
  await expect(page.getByRole("tab", { name: "공유 미리보기", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "장부 작성", exact: true }).click();
  await expect(page.getByRole("tab", { name: "장부 작성", exact: true })).toHaveAttribute("aria-selected", "true");
}

async function saveReport(page: Page) {
  const response = page.waitForResponse((result) => result.url().endsWith("/api/v1/ledger/reports") && result.request().method() === "PUT");
  await page.getByRole("button", { name: "장부 저장", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByText("저장됨", { exact: true })).toBeVisible();
}

async function captureEditor(page: Page, viewport: { width: number; height: number }, name: string, testInfo: TestInfo) {
  await page.setViewportSize(viewport);
  const actual = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(actual).toEqual(viewport);
  await testInfo.attach(`${name}-environment`, { contentType: "application/json", body: JSON.stringify({ viewport: actual, environment: "local Playwright Chromium", state: "saved long-content editing", touch: await page.evaluate(() => navigator.maxTouchPoints > 0) }) });
  const row = page.locator("[data-report-row]").first();
  await row.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const rowBounds = (await row.boundingBox())!;
  const bounds = await row.locator('input:not([type="hidden"]), textarea').evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top };
  }));
  for (const box of bounds) {
    expect(box.left).toBeGreaterThanOrEqual(rowBounds.x);
    expect(box.right).toBeLessThanOrEqual(rowBounds.x + rowBounds.width);
  }
  if (viewport.width >= 640) expect(Math.max(...bounds.map((box) => box.top)) - Math.min(...bounds.map((box) => box.top))).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
}
