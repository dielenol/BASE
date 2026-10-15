import { expect, test } from "@playwright/test";

import { addMonths, getAccountingMonthKey, type LedgerEntry, type LedgerOccurrence } from "../../src/modules/ledger/domain";

test("edits legacy terms beyond the calculation limits while rejecting automatic conversion", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const title = `E2E_LEGACY_LOAN_${Date.now()}`;
  const created = await page.request.post("/api/v1/ledger", { data: {
    title, amount: 100_000, kind: "expense", cadence: "fixed", category: "대출",
    date: "2026-01-15", repeat: "monthly", occurrenceDay: 15, account: "E2E 대출 계좌",
    loan: { principalAmount: 1_200_000, annualInterestRate: 101, totalPaymentMonths: 1_201, monthlyPaymentAmount: 100_000 },
  } });
  expect(created.status()).toBe(201);
  const entry = (await created.json()).entry as LedgerEntry;
  try {
    const rejected = await page.request.patch(`/api/v1/ledger/${entry.id}`, {
      data: { loan: { ...entry.loan, repaymentMethod: "equal-payment" } },
    });
    expect(rejected.status()).toBe(400);
    await page.goto("/ledger/loans");
    const card = page.locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    await card.getByRole("button", { name: "수정", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "대출 수정" });
    await expect(dialog.getByRole("combobox", { name: "상환 방식", exact: true })).toContainText("직접 입력");
    await dialog.getByLabel("대출명", { exact: true }).fill(`${title}_edited`);
    const updated = page.waitForResponse((response) => response.url().endsWith(`/api/v1/ledger/${entry.id}`) && response.request().method() === "PATCH");
    await dialog.getByRole("button", { name: "수정", exact: true }).click();
    const response = await updated;
    expect(response.status()).toBe(200);
    expect((await response.json()).entry).toMatchObject({ amount: 100_000, loan: {
      annualInterestRate: 101, totalPaymentMonths: 1_201, monthlyPaymentAmount: 100_000,
    } });
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByText(`${title}_edited`, { exact: true })).toBeVisible();
  } finally {
    expect((await page.request.delete(`/api/v1/ledger/${entry.id}`)).status()).toBe(200);
  }
});

test("registers automatic principal payments across the ledger and edits to a manual equal payment", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  test.setTimeout(90_000);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const title = `E2E_LOAN_METHOD_${Date.now()}`;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let id: string | undefined;
  try {
    await page.goto("/ledger/loans");
    await expect(page.getByRole("heading", { name: "대출", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "대출 등록", exact: true }).click();
    let dialog = page.getByRole("dialog", { name: "대출 등록" });
    await expect(dialog.getByRole("button", { name: "월 납입액 계산" })).toBeDisabled();
    await dialog.getByLabel("대출명", { exact: true }).fill(title);
    await dialog.getByLabel("원금/사용액").fill("1200000");
    await dialog.getByLabel("연 이율(%)").fill("12");
    await dialog.getByLabel("총 상환개월").fill("12");
    await expect(dialog.getByLabel("월 납입/이자")).toHaveValue("106,619");
    await dialog.getByLabel("매월 납입일").fill(today.slice(8, 10));
    await dialog.getByLabel("납입 계좌").fill("E2E 대출 계좌");
    const method = dialog.getByRole("combobox", { name: "상환 방식", exact: true });
    await method.focus();
    await expect(method).toBeFocused();
    await method.press("ArrowDown");
    await page.getByRole("option", { name: "원금균등상환", exact: true }).click();
    await expect(dialog.getByLabel("첫 회차 납입액 (자동)")).toHaveValue("112,000");
    await expect(dialog.getByLabel("첫 회차 납입액 (자동)")).not.toBeEditable();
    await expect(dialog.getByText("₩101,000", { exact: true })).toBeVisible();
    const created = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger") && response.request().method() === "POST");
    await dialog.getByRole("button", { name: "등록", exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    id = (await response.json()).entry.id;
    await expect(dialog).toBeHidden();
    await page.reload();
    let card = page.locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    await expect(card).toContainText("원금균등상환");
    await expect(card.getByText("월 ₩112,000", { exact: true })).toBeVisible();

    const nextMonth = addMonths(getAccountingMonthKey(today), 1);
    const state = await (await page.request.get(`/api/v1/ledger?month=${nextMonth}`)).json() as {
      state: { entries: LedgerEntry[] }; analytics: { monthlyOccurrences: LedgerOccurrence[] };
    };
    expect(state.state.entries.find((row) => row.id === id)?.loan?.repaymentMethod).toBe("equal-principal");
    expect(state.analytics.monthlyOccurrences.find((row) => row.sourceId === id)?.amount).toBe(111_000);
    await page.goto(`/ledger?month=${nextMonth}`);
    await page.getByPlaceholder("항목·계좌·메모 검색").filter({ visible: true }).fill(title);
    await expect(page.locator("[data-ledger-row]").filter({ has: page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }) })).toContainText("₩111,000");
    await page.goto("/ledger/cashflow");
    await expect(page.getByRole("row").filter({ hasText: title }).first()).toContainText("112,000");

    await page.goto("/ledger/loans");
    card = page.locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    await card.getByRole("button", { name: "수정", exact: true }).click();
    dialog = page.getByRole("dialog", { name: "대출 수정" });
    await dialog.getByRole("combobox", { name: "상환 방식", exact: true }).click();
    await page.getByRole("option", { name: "원리금균등상환", exact: true }).click();
    await expect(dialog.getByLabel("월 납입/이자")).toHaveValue("106,619");
    await dialog.getByLabel("월 납입/이자").fill("107000");
    const updated = page.waitForResponse((result) => result.url().endsWith(`/api/v1/ledger/${id}`) && result.request().method() === "PATCH");
    await dialog.getByRole("button", { name: "수정", exact: true }).click();
    expect((await updated).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(card).toContainText("원리금균등상환");
    await expect(card.getByText("월 ₩107,000", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "수정", exact: true }).click();
    await expect(dialog.getByLabel("월 납입/이자")).toHaveValue("107,000");
    await dialog.getByRole("button", { name: "월 납입액 계산" }).click();
    await expect(dialog.getByLabel("월 납입/이자")).toHaveValue("106,619");
    expect(pageErrors).toEqual([]);
  } finally {
    if (id) expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
  }
});

test.describe("Galaxy Fold loan registration", () => {
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });
  test("keeps repayment fields and previews inside the cover and main screens", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium");
    await page.goto("/ledger/loans");
    await page.getByRole("button", { name: "대출 등록", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "대출 등록" });
    await dialog.getByLabel("원금/사용액").fill("1200000");
    await dialog.getByLabel("연 이율(%)").fill("12");
    await dialog.getByLabel("총 상환개월").fill("12");
    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      await page.setViewportSize(viewport);
      const method = dialog.getByRole("combobox", { name: "상환 방식", exact: true });
      await method.scrollIntoViewIfNeeded();
      await expect(method).toBeVisible();
      await expect(dialog.getByLabel("월 납입/이자")).toBeVisible();
      await expect(dialog.getByLabel("총 상환개월")).toBeEnabled();
      await expect(dialog.getByRole("button", { name: "월 납입액 계산" })).toBeEnabled();
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      for (const control of [method, dialog.getByLabel("월 납입/이자"), dialog.getByLabel("총 상환개월"), dialog.getByLabel("매월 납입일")]) {
        const box = await control.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
        expect(box!.height).toBeGreaterThanOrEqual(43.5);
      }
      await page.screenshot({ path: testInfo.outputPath(`loan-registration-fold-${viewport.width}.png`), fullPage: true });
    }
  });
});
