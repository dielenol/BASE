import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { Client } from "pg";

import { EMPTY_LEDGER_STATE, type LedgerEntry } from "../../src/modules/ledger/domain";
import { createDefaultScenarios, createScenarioBaseline } from "../../src/modules/ledger/scenarios";
import type { ScenarioPageData } from "../../src/modules/ledger/scenario-types";

test.use({ serviceWorkers: "block" });

type SavedWorkspaceRow = { user_id: string; version: number; baseline: unknown; scenarios: unknown; revision_token: string;
  revision: number; created_at: Date; updated_at: Date };

test("compares and saves independent expense assumptions across desktop and Fold screens", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "The explicit desktop and Galaxy Fold profiles run once.");
  test.setTimeout(180_000);
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
  await client.connect();
  let entryId: string | undefined;
  let userId: string | undefined;
  let original: SavedWorkspaceRow | undefined;
  let workspaceCaptured = false;
  const browserMutations: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/ledger") && !["GET", "HEAD"].includes(request.method())) {
      browserMutations.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  try {
    const initialResponse = await page.request.get("/api/v1/ledger/scenarios");
    expect(initialResponse.status()).toBe(200);
    const initial = await initialResponse.json() as ScenarioPageData;
    const today = initial.currentBaseline.startDate;
    const title = `E2E_SCENARIO_${Date.now()} 긴 고정 구독 항목과 생활비 정기 결제`;
    const created = await page.request.post("/api/v1/ledger", { data: {
      title, amount: 30_000, kind: "expense", cadence: "fixed", category: "개인 고정지출",
      date: today, repeat: "monthly", occurrenceDay: Number(today.slice(8)),
      account: "E2E 생활비 통장", paymentMethod: "bank-account", settled: false,
      aggregationStatus: "included", source: "manual",
    } });
    expect(created.status()).toBe(201);
    const entry = (await created.json()).entry as LedgerEntry;
    entryId = entry.id;
    const owner = await client.query<{ user_id: string }>("select user_id from ledger_entries where id=$1", [entry.id]);
    userId = owner.rows[0]?.user_id;
    expect(userId).toBeTruthy();
    original = (await client.query<SavedWorkspaceRow>("select * from ledger_scenario_workspaces where user_id=$1", [userId])).rows[0];
    workspaceCaptured = true;
    // Exercise the actual first-save token contract before using the isolated
    // visual fixture. The original workspace is restored in finally.
    await client.query("delete from ledger_scenario_workspaces where user_id=$1", [userId]);
    const firstPageResponse = await page.request.get("/api/v1/ledger/scenarios");
    expect(firstPageResponse.status()).toBe(200);
    const firstPage = await firstPageResponse.json() as ScenarioPageData;
    expect(firstPage.workspace).toBeNull();
    const firstSave = await page.request.put("/api/v1/ledger/scenarios", { data: {
      expectedRevision: null, expectedRevisionToken: null, expectedBaselineToken: firstPage.currentBaselineToken,
      scenarios: createDefaultScenarios(),
    } });
    expect(firstSave.status()).toBe(200);
    // The isolated baseline keeps screenshots deterministic without changing the
    // shared ledger's cash reserve, other entries, or available-item plans.
    const baseline = createScenarioBaseline({ ...structuredClone(EMPTY_LEDGER_STATE), cashReserve: 100_000, entries: [entry] }, [], today);
    await client.query("insert into ledger_scenario_workspaces (user_id,baseline,scenarios,revision) values ($1,$2::jsonb,$3::jsonb,1) on conflict (user_id) do update set baseline=excluded.baseline,scenarios=excluded.scenarios,revision=1,updated_at=now()",
      [userId, JSON.stringify(baseline), JSON.stringify(createDefaultScenarios())]);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/ledger/cashflow");
    await page.getByRole("link", { name: "시나리오 비교", exact: true }).click();
    await expect(page.getByRole("heading", { name: "지출 시나리오 비교", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "절감안 A", exact: true })).toHaveAttribute("aria-selected", "true");
    // Preserved route content may retain a hidden copy after reload/navigation.
    // Keep strict matching within the active panel the user can interact with.
    const row = page.getByRole("tabpanel").locator(`[data-scenario-entry="${entry.id}"]`);
    await row.getByRole("combobox", { name: `${title} 변경 방식`, exact: true }).click();
    await page.getByRole("option", { name: "금액 변경", exact: true }).click();
    await row.getByRole("textbox", { name: `${title} 가정 금액`, exact: true }).fill("20000");
    const longName = "절감안 A 통신비와 정기 구독을 줄여 생활비와 비상 현금을 확보하는 계획";
    await page.getByRole("textbox", { name: "절감안 이름", exact: true }).fill(longName);
    await expect(metric(page, "scenario-a", "12개월 예상 절감액")).toContainText("+₩120,000");
    const tomorrow = new Date(`${today}T00:00:00.000Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await row.getByRole("button", { name: `${title} 적용일`, exact: true }).click();
    await page.locator(`[data-calendar-date="${tomorrow.toISOString().slice(0, 10)}"]`).click();
    await expect(metric(page, "scenario-a", "12개월 예상 절감액")).toContainText("+₩110,000");
    await row.getByRole("combobox", { name: `${title} 변경 방식`, exact: true }).click();
    await page.getByRole("option", { name: "현재 유지", exact: true }).click();
    await row.getByRole("combobox", { name: `${title} 변경 방식`, exact: true }).click();
    await page.getByRole("option", { name: "금액 변경", exact: true }).click();
    await row.getByRole("textbox", { name: `${title} 가정 금액`, exact: true }).fill("20000");
    await expect(metric(page, "scenario-a", "12개월 예상 절감액")).toContainText("+₩120,000");
    for (const viewport of [
      { width: 1440, height: 1000 }, { width: 639, height: 882 }, { width: 640, height: 882 },
    ]) await captureEditing(page, row, viewport, `desktop-edit-a-${viewport.width}`, testInfo);

    await page.getByRole("tab", { name: "절감안 B", exact: true }).click();
    await row.getByRole("combobox", { name: `${title} 변경 방식`, exact: true }).click();
    await page.getByRole("option", { name: "해지 가정", exact: true }).click();
    await expect(metric(page, "scenario-b", "12개월 예상 절감액")).toContainText("+₩360,000");
    await expect(row.getByRole("textbox", { name: `${title} 가정 금액`, exact: true })).toBeDisabled();
    await page.setViewportSize({ width: 1440, height: 1000 });
    const saved = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger/scenarios") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "비교안 저장", exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("desktop-saved-b-1440.png"), fullPage: true });
    await page.reload();
    await expect(page.getByRole("tab", { name: longName, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(row.getByRole("textbox", { name: `${title} 가정 금액`, exact: true })).toHaveValue("20,000");

    // These are separate mobile context checks; resizing desktop alone does not
    // establish Galaxy Fold touch/viewport behavior.
    const fold = await page.context().browser()!.newContext({
      baseURL: testInfo.project.use.baseURL,
      storageState: await page.context().storageState(), isMobile: true, hasTouch: true,
      deviceScaleFactor: 2.625, viewport: { width: 344, height: 882 },
    });
    try {
      const mobile = await fold.newPage();
      mobile.on("pageerror", (error) => pageErrors.push(error.message));
      await mobile.goto("/ledger/cashflow/scenarios");
      const mobileRow = mobile.getByRole("tabpanel").locator(`[data-scenario-entry="${entry.id}"]`);
      await captureEditing(mobile, mobileRow, { width: 344, height: 882 }, "fold-cover-edit-a-344", testInfo);
      await mobile.getByRole("tab", { name: "현재 유지", exact: true }).click();
      await expect(mobile.getByText("현재 유지안은 저장한 원장을 그대로 계산합니다.", { exact: false })).toBeVisible();
      await mobile.screenshot({ path: testInfo.outputPath("fold-cover-baseline-344.png"), fullPage: true });
      await mobile.getByRole("tab", { name: "절감안 B", exact: true }).click();
      await captureEditing(mobile, mobileRow, { width: 768, height: 884 }, "fold-main-cancel-b-768", testInfo);
    } finally { await fold.close(); }

    const persisted = await page.request.get("/api/v1/ledger/scenarios");
    const workspace = (await persisted.json() as ScenarioPageData).workspace!;
    expect(workspace.scenarios[0].overrides).toEqual([{ entryId: entry.id, amount: 20_000, effectiveDate: today }]);
    expect(workspace.scenarios[1].overrides).toEqual([{ entryId: entry.id, amount: null, effectiveDate: today }]);
    const unchanged = await client.query<{ amount: number }>("select amount from ledger_entries where id=$1", [entry.id]);
    expect(unchanged.rows[0].amount).toBe(30_000);
    expect(browserMutations).toEqual(["PUT /api/v1/ledger/scenarios"]);
    expect(pageErrors).toEqual([]);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("textbox", { name: "절감안 이름", exact: true }).fill("이동 전 보존할 변경");
    const fixedLink = page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "고정 항목", exact: true });
    await fixedLink.click();
    await expect(page.getByRole("alertdialog")).toContainText("저장하지 않은 변경을 버릴까요?");
    await expect(page).toHaveURL(/\/ledger\/cashflow\/scenarios$/);
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "절감안 이름", exact: true })).toHaveValue("이동 전 보존할 변경");
    await fixedLink.click();
    await page.getByRole("button", { name: "변경 버리기", exact: true }).click();
    await expect(page).toHaveURL(/\/ledger\/recurring$/);
    await page.goto("/ledger/cashflow/scenarios");
    await expect(page.getByRole("textbox", { name: "절감안 이름", exact: true })).toHaveValue(longName);

    // A valid maximum-sized recurring expense yields large positive and negative
    // balances without mutating the real ledger entry or its opening cash.
    const largeStartDate = `${today.slice(0, 7)}-14`;
    const largeExpenseDate = `${today.slice(0, 7)}-15`;
    const largeBaseline = createScenarioBaseline({ ...structuredClone(EMPTY_LEDGER_STATE), cashReserve: 1_000_000_000,
      entries: [{ ...entry, amount: 2_147_483_647, date: largeExpenseDate, occurrenceDay: 15 }] }, [], largeStartDate);
    await client.query("update ledger_scenario_workspaces set baseline=$2::jsonb,scenarios=$3::jsonb,revision=revision+1 where user_id=$1",
      [userId, JSON.stringify(largeBaseline), JSON.stringify(createDefaultScenarios())]);
    await page.reload();
    for (const viewport of [{ width: 344, height: 882 }, { width: 1440, height: 1000 }]) {
      await captureCalendarBalances(page, viewport, `large-calendar-${viewport.width}`, testInfo);
    }

    await client.query("update ledger_scenario_workspaces set scenarios='[]'::jsonb,revision=revision+1 where user_id=$1", [userId]);
    await page.setViewportSize({ width: 344, height: 882 });
    await page.reload();
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: 344, height: 882 });
    await expect(page.getByRole("tab", { name: "현재 유지", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", { name: "절감안 추가", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("desktop-narrow-empty-alternatives-344.png"), fullPage: true });
    expect(browserMutations).toEqual(["PUT /api/v1/ledger/scenarios"]);
    expect(pageErrors).toEqual([]);
  } finally {
    try {
      if (workspaceCaptured && userId) {
        if (original) await client.query("insert into ledger_scenario_workspaces (user_id,version,baseline,scenarios,revision,created_at,updated_at,revision_token) values ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8) on conflict (user_id) do update set version=excluded.version,baseline=excluded.baseline,scenarios=excluded.scenarios,revision=excluded.revision,created_at=excluded.created_at,updated_at=excluded.updated_at,revision_token=excluded.revision_token",
          [userId, original.version, JSON.stringify(original.baseline), JSON.stringify(original.scenarios), original.revision, original.created_at, original.updated_at, original.revision_token]);
        else await client.query("delete from ledger_scenario_workspaces where user_id=$1", [userId]);
      }
    } finally {
      await client.end();
      if (entryId) expect((await page.request.delete(`/api/v1/ledger/${entryId}`)).status()).toBe(200);
    }
  }
});

function metric(page: Page, id: string, label: string) {
  return page.locator(`[data-scenario-result="${id}"]`).locator(`[data-scenario-metric="${label}"]`);
}

async function captureCalendarBalances(page: Page, viewport: { width: number; height: number }, name: string, testInfo: TestInfo) {
  await page.setViewportSize(viewport);
  const actualViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(actualViewport).toEqual(viewport);
  const calendar = page.getByRole("region", { name: "시나리오 잔액 달력", exact: true });
  await calendar.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Calendar scroll stays inside its region").toBe(true);
  for (const [state, balance] of [["positive", "₩1,000,000,000"], ["negative", "-₩1,147,483,647"]]) {
    await calendar.getByText(balance, { exact: true }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`${name}-${state}-viewport.png`) });
  }
  const observations = await calendar.locator("[data-scenario-calendar-day]").evaluateAll((cells) => cells.map((cell) => {
    const bounds = cell.getBoundingClientRect();
    return Array.from(cell.querySelectorAll("p")).filter((row) => row.children.length === 2).map((row) => {
      const [label, value] = Array.from(row.children).map((child) => {
        const range = document.createRange();
        range.selectNodeContents(child);
        return { text: child.textContent, rects: Array.from(range.getClientRects()).map((rect) => ({
          left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        })) };
      });
      return { label, value, cell: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom } };
    });
  }).flat());
  await testInfo.attach(`${name}-actual-viewport-and-bounds`, { contentType: "application/json",
    body: JSON.stringify({ actualViewport, environment: "local Playwright Chromium", observations }) });
  expect(observations.some(({ value }) => value.text === "₩1,000,000,000")).toBe(true);
  expect(observations.some(({ value }) => value.text?.includes("-₩1,147,483,647"))).toBe(true);
  const violations: string[] = [];
  for (const { label, value, cell } of observations) {
    for (const rect of [...label.rects, ...value.rects]) {
      if (rect.left < cell.left || rect.right > cell.right || rect.top < cell.top || rect.bottom > cell.bottom) {
        violations.push(`${label.text} ${value.text} exceeds its day bounds`);
      }
    }
    for (const labelRect of label.rects) for (const valueRect of value.rects) {
      if (!(labelRect.right <= valueRect.left || valueRect.right <= labelRect.left ||
        labelRect.bottom <= valueRect.top || valueRect.bottom <= labelRect.top)) violations.push(`${label.text} ${value.text} overlaps`);
    }
  }
  expect.soft(violations, `${name}: balance labels and values stay contained without overlap`).toEqual([]);
}

async function captureEditing(page: Page, row: Locator, viewport: { width: number; height: number }, name: string, testInfo: TestInfo) {
  await page.setViewportSize(viewport);
  const actualViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(actualViewport).toEqual(viewport);
  await testInfo.attach(`${name}-actual-viewport`, { contentType: "application/json",
    body: JSON.stringify({ state: name, actualViewport, environment: "local Playwright Chromium",
      touch: await page.evaluate(() => navigator.maxTouchPoints > 0) }) });
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bounds = await row.boundingBox();
  expect(bounds).not.toBeNull();
  const controls = await row.locator('input:not([type="hidden"]), [role="combobox"], button[aria-haspopup="dialog"]').all();
  const tops: number[] = [];
  for (const control of controls) {
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(bounds!.x - 1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
    tops.push(box!.y);
  }
  if (viewport.width >= 640) expect(Math.max(...tops) - Math.min(...tops), "Grouped controls align despite wrapped labels").toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath(`${name}-viewport.png`) });
  await row.screenshot({ path: testInfo.outputPath(`${name}-editor.png`) });
}
