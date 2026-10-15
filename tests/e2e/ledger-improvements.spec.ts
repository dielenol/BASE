import { expect, test } from "@playwright/test";
import { addMonths, getAccountingMonthKey, getLedgerBudget, getOccurrences, type LedgerEntry, type LedgerState } from "../../src/modules/ledger/domain";

function todayKey() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date()); }
const base = { kind: "expense", cadence: "variable", category: "개인 생활비", repeat: "none", account: "E2E 계좌", settled: true, paymentMethod: "bank-account", aggregationStatus: "included", source: "manual" };

test("preserves kept bulk values, previews changes and navigates to period and full-history results", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const title = `E2E_LEDGER_SCOPE_${Date.now()}`;
  const today = todayKey();
  const ids: string[] = [];
  try {
    for (const [suffix, date, aggregationStatus] of [["현재", today, "review"], ["과거", "2020-01-20", "included"]]) {
      const response = await page.request.post("/api/v1/ledger", { data: { ...base, title: `${title}_${suffix}`, amount: 12_345, date, aggregationStatus } });
      expect(response.status()).toBe(201); ids.push((await response.json()).entry.id);
    }
    await page.goto(`/ledger?month=${getAccountingMonthKey(today)}&periodStart=2020-01-01&periodEnd=2020-01-31`);
    await page.getByPlaceholder("항목·계좌·메모 검색").fill(title);
    await page.getByRole("checkbox", { name: `${title}_현재 일괄 선택` }).check();
    await expect(page.getByRole("button", { name: "일괄 적용" })).toBeDisabled();
    await page.getByRole("combobox", { name: "일괄 결제수단" }).click();
    await page.getByRole("option", { name: "현금", exact: true }).click();
    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      await page.setViewportSize(viewport);
      await page.getByRole("button", { name: "일괄 적용" }).scrollIntoViewIfNeeded();
      await expect(page.getByRole("combobox", { name: "일괄 카테고리" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "일괄 집계" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`ledger-bulk-${viewport.width}.png`), fullPage: true });
    }
    await page.getByRole("button", { name: "일괄 적용" }).click();
    const dialog = page.getByRole("dialog", { name: "일괄 변경 확인" });
    await expect(dialog.getByText("기존 값 유지", { exact: true })).toHaveCount(2);
    await expect(dialog.getByText("수단: 계좌 → 현금")).toBeVisible();
    const responsePromise = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger/bulk") && response.request().method() === "PATCH");
    await dialog.getByRole("button", { name: "1개 변경 확정" }).click();
    expect((await responsePromise).status()).toBe(200);
    const saved = (await (await page.request.get("/api/v1/ledger")).json()).state as LedgerState;
    expect(saved.entries.find((entry) => entry.id === ids[0])).toMatchObject({ category: "개인 생활비", aggregationStatus: "review", paymentMethod: "cash" });
    await page.getByRole("button", { name: "선택 기간 지출 거래 보기" }).click();
    await expect(page.getByRole("button", { name: `${title}_과거 수정 화면 열기`, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `${title}_현재 수정 화면 열기`, exact: true })).toHaveCount(0);
    await page.getByRole("combobox", { name: "원장 조회 범위" }).click();
    await page.getByRole("option", { name: "전체 기간 원본 검색", exact: true }).click();
    await page.getByPlaceholder("항목·계좌·메모 검색").fill(`${title}_과거`);
    await page.getByRole("button", { name: "전체 기간 검색", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "전체 원장 페이지" })).toContainText("1개");
    await expect(page.getByRole("button", { name: `${title}_과거 수정 화면 열기`, exact: true })).toBeVisible();
  } finally { for (const id of ids) await page.request.delete(`/api/v1/ledger/${id}`); }
});

test("converts or cancels cash plans and counts the converted transaction once after reload", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const title = `E2E_CASH_PLAN_${Date.now()}`;
  const today = todayKey();
  const plans = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  let actualId: string | undefined;
  let existingActualId: string | undefined;
  try {
    for (const [index, id] of plans.entries()) {
      const response = await page.request.post("/api/v1/ledger/available", { data: { id, name: `${title}_${index}`, date: today, amount: 20_000, kind: "expense", paymentMethod: "cash" } });
      expect(response.status()).toBe(201);
    }
    const existingResponse = await page.request.post("/api/v1/ledger", { data: { ...base, title: `${title}_실제`, date: today, amount: 22_000 } });
    expect(existingResponse.status()).toBe(201); existingActualId = (await existingResponse.json()).entry.id;
    await page.goto("/ledger/cashflow");
    await page.getByRole("button", { name: `${title}_2 실제 거래 처리` }).click();
    const linkDialog = page.getByRole("dialog", { name: `${title}_2 실제 거래 처리` });
    await linkDialog.getByRole("combobox", { name: "실제 거래", exact: true }).click();
    await page.getByPlaceholder("항목·계좌·메모 검색").fill(`${title}_실제`);
    await page.getByRole("option", { name: new RegExp(`${title}_실제`) }).click();
    await linkDialog.getByRole("button", { name: "거래 연결 확정" }).click();
    await expect(linkDialog).toBeHidden();
    await page.getByRole("button", { name: `${title}_0 실제 거래 처리` }).click();
    const dialog = page.getByRole("dialog", { name: `${title}_0 실제 거래 처리` });
    await dialog.getByRole("combobox", { name: "처리 방식" }).click();
    await page.getByRole("option", { name: "새 실제 거래로 전환" }).click();
    await dialog.getByLabel("실제 금액").fill("19500");
    await dialog.getByLabel("거래 계좌·수단").fill("E2E 현금");
    const convertedResponse = page.waitForResponse((response) => response.url().endsWith(`/available/${plans[0]}`) && response.request().method() === "PATCH");
    await dialog.getByRole("button", { name: "거래 전환 확정" }).click();
    const response = await convertedResponse;
    expect(response.status()).toBe(200); actualId = (await response.json()).entry.id;
    await expect(dialog).toBeHidden();
    await page.reload();
    const matchingRows = page.locator("tbody tr").filter({ hasText: `${title}_0` });
    await expect(matchingRows).toHaveCount(1);
    await expect(matchingRows).toContainText("19,500");
    await expect(page.getByRole("link", { name: new RegExp(`연결 거래 · ${title}_0`) })).toBeVisible();
    await page.getByRole("button", { name: `${title}_1 계획 취소` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "계획 취소", exact: true }).click();
    await expect(page.getByRole("button", { name: `${title}_1 계획 취소` })).toBeHidden();
    const saved = (await (await page.request.get("/api/v1/ledger/available")).json()).items as { id: string; status: string; linkedEntryId: string | null }[];
    expect(saved.find((item) => item.id === plans[0])).toMatchObject({ status: "linked", linkedEntryId: actualId });
    expect(saved.find((item) => item.id === plans[1])).toMatchObject({ status: "cancelled", linkedEntryId: null });
    expect(saved.find((item) => item.id === plans[2])).toMatchObject({ status: "linked", linkedEntryId: existingActualId });
  } finally {
    for (const id of plans) await page.request.delete(`/api/v1/ledger/available/${id}`);
    if (actualId) await page.request.delete(`/api/v1/ledger/${actualId}`);
    if (existingActualId) await page.request.delete(`/api/v1/ledger/${existingActualId}`);
  }
});

test("edits a single repeating occurrence while preserving the original and previous amount", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const title = `E2E_RECURRENCE_EDIT_${Date.now()}`;
  const today = todayKey();
  const day = Number(today.slice(8, 10));
  const first = `${Number(today.slice(0, 4)) - 1}-01-${String(Math.min(day, 28)).padStart(2, "0")}`;
  let entryId: string | undefined;
  let replacementId: string | undefined;
  try {
    const response = await page.request.post("/api/v1/ledger", { data: { ...base, title, date: first, amount: 10_000, cadence: "fixed", settled: false, repeat: "monthly", occurrenceDay: day } });
    expect(response.status()).toBe(201); entryId = (await response.json()).entry.id;
    await page.goto(`/ledger?month=${getAccountingMonthKey(today)}`);
    await page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "원장 항목 수정" });
    await expect(dialog.getByRole("combobox", { name: "변경 범위" })).toHaveText("이번 회차만");
    await dialog.getByLabel("금액").fill("12500");
    const changedResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger/recurring") && response.request().method() === "PATCH");
    await dialog.getByRole("button", { name: "수정", exact: true }).click();
    const changed = await changedResponse;
    expect(changed.status()).toBe(200); replacementId = (await changed.json()).replacementId;
    const state = (await (await page.request.get("/api/v1/ledger")).json()).state as LedgerState;
    expect(state.entries.find((entry) => entry.id === entryId)).toMatchObject({ amount: 10_000, date: first, skippedOccurrenceDates: [today] });
    const ownEntries = state.entries.filter((entry) => entry.id === entryId || entry.id === replacementId) as LedgerEntry[];
    expect(getOccurrences(ownEntries, today, today)).toMatchObject([{ amount: 12_500, repeat: "none" }]);
    await page.reload();
    await expect(page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }).locator("..")).toContainText("12,500");
  } finally {
    if (replacementId) await page.request.delete(`/api/v1/ledger/${replacementId}`);
    if (entryId) await page.request.delete(`/api/v1/ledger/${entryId}`);
  }
});


test("copies the previous month budget into the selected month without saving implicitly", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const month = getAccountingMonthKey(todayKey());
  const state = (await (await page.request.get("/api/v1/ledger")).json()).state as LedgerState;
  const previous = getLedgerBudget(state, addMonths(month, -1));
  await page.goto(`/ledger?month=${month}`);
  await page.getByRole("button", { name: "예산·규칙" }).click();
  const dialog = page.getByRole("dialog", { name: "예산과 자동분류 규칙" });
  await expect(dialog.getByRole("combobox", { name: "예산 연도" })).toHaveText(`${month.slice(0, 4)}년`);
  await expect(dialog.getByRole("combobox", { name: "예산 월", exact: true })).toHaveText(`${Number(month.slice(5, 7))}월`);
  await dialog.getByRole("button", { name: "지난달 예산 복사" }).click();
  await expect(dialog.getByLabel("기타", { exact: true })).toHaveValue(new Intl.NumberFormat("en-US").format(previous.budgets.기타));
  for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
    await page.setViewportSize(viewport);
    await expect(dialog.getByRole("button", { name: "지난달 예산 복사" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`ledger-monthly-budget-${viewport.width}.png`), fullPage: true });
  }
  await dialog.getByRole("button", { name: "Close" }).click();
});
