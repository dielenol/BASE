import { expect, test } from "@playwright/test";

import { getNextKoreanBankingDay } from "../../src/lib/korean-business-day";
import { addMonths, getAccountingMonthKey, type LedgerEntry } from "../../src/modules/ledger/domain";

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });

test("reflects an unlinked loan paid from another account and persists manual overrides and reset", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  test.setTimeout(90_000);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const calendarMonth = today.slice(0, 7);
  const accountingMonth = getAccountingMonthKey(today);
  const title = `E2E_LOAN_STATUS_${Date.now()}`;
  const ids: string[] = [];
  let loanId = "";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    const response = await page.request.post("/api/v1/ledger", { data: {
      title, amount: 100_000, kind: "expense", cadence: "fixed", category: "대출",
      date: `${addMonths(calendarMonth, -1)}-01`, repeat: "monthly", occurrenceDay: 1,
      account: "E2E 등록된 납입 계좌", settled: true, paymentMethod: "bank-account",
      aggregationStatus: "included", source: "manual",
      loan: { loanKind: "amortized", principalAmount: 1_200_000, annualInterestRate: 0,
        totalPaymentMonths: 12, monthlyPaymentAmount: 100_000, paymentDay: 1 },
    } });
    expect(response.status()).toBe(201);
    loanId = (await response.json()).entry.id;
    ids.push(loanId);

    const actualResponse = await page.request.post("/api/v1/ledger", { data: {
      title: `${title}_다른계좌`, amount: 100_000, kind: "expense", cadence: "variable",
      category: "대출", date: today, repeat: "none", account: "E2E 다른 은행 계좌",
      settled: true, paymentMethod: "bank-account", aggregationStatus: "included", source: "manual",
    } });
    expect(actualResponse.status()).toBe(201);
    const actualId = (await actualResponse.json()).entry.id as string;
    ids.push(actualId);

    const savedLoan = async () => {
      const result = await page.request.get(`/api/v1/ledger?month=${accountingMonth}`);
      expect(result.status()).toBe(200);
      const { state } = await result.json() as { state: { entries: LedgerEntry[] } };
      expect(state.entries.find((entry) => entry.id === actualId)?.recurringEntryId).toBeFalsy();
      const entry = state.entries.find((row) => row.id === loanId);
      expect(entry).toBeDefined();
      return entry!;
    };

    await page.goto("/ledger/loans");
    await page.reload();
    const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    const contractualDate = `${calendarMonth}-01`;
    const paymentDate = getNextKoreanBankingDay(contractualDate);
    const weekday = paymentDate !== contractualDate
      ? `(${new Intl.DateTimeFormat("ko-KR", { timeZone: "UTC", weekday: "short" }).format(new Date(`${paymentDate}T00:00:00Z`))})`
      : "";
    const paymentLabel = `${Number(paymentDate.slice(5, 7))}월 ${Number(paymentDate.slice(8))}일${weekday}`;
    const scheduleState = paymentDate <= today ? "납입 반영(일정 기준)" : "납입 예정";
    const scheduledStatus = `${paymentLabel} ${scheduleState}`;
    await expect(card.getByText(scheduledStatus, { exact: true })).toBeVisible();
    expect((await savedLoan()).loan?.paidPaymentCount).toBeUndefined();
    await card.getByRole("button", { name: new RegExp(title), expanded: false }).click();
    await expect(card.getByText(/다른 계좌에서 납입해도 거래 연결은 필요하지 않습니다/)).toBeVisible();
    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      await page.setViewportSize(viewport);
      await card.getByText(scheduledStatus, { exact: true }).scrollIntoViewIfNeeded();
      await expect(card.getByText(scheduledStatus, { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const box = await card.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      await page.screenshot({ path: testInfo.outputPath(`loan-payment-status-fold-${viewport.width}.png`), fullPage: true });
    }

    for (const [count, status] of [
      ["0", paymentDate <= today ? "납입 확인 필요" : "납입 예정"],
      ["2", "납입 확인"],
      ["", scheduleState],
    ]) {
      await card.getByRole("button", { name: "수정", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "대출 수정" });
      const paidCount = dialog.getByLabel("확인한 납입 회차", { exact: true });
      await expect(paidCount).toHaveValue(count === "0" ? "" : count === "2" ? "0" : "2");
      await paidCount.fill(count);
      const updated = page.waitForResponse((result) => result.url().endsWith(`/api/v1/ledger/${loanId}`) && result.request().method() === "PATCH");
      await dialog.getByRole("button", { name: "수정", exact: true }).click();
      expect((await updated).status()).toBe(200);
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect(card.getByText(`${paymentLabel} ${status}`, { exact: true })).toBeVisible();
      expect((await savedLoan()).loan?.paidPaymentCount).toBe(count === "" ? undefined : Number(count));
    }
    expect(pageErrors).toEqual([]);
  } finally {
    for (const id of ids.reverse()) {
      expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  }
});
