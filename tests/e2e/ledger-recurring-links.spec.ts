import { expect, test } from "@playwright/test";

import { getNextKoreanBankingDay } from "../../src/lib/korean-business-day";
import { getAccountingMonthKey, type LedgerEntry, type LedgerOccurrence } from "../../src/modules/ledger/domain";

// One browser exercises the explicit Fold cover/main matrix and persisted flow.
test("reconciles a loan occurrence with its actual withdrawal and restores the plan on unlink", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const day = Number(today.slice(8, 10));
  const month = getAccountingMonthKey(today);
  const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "Asia/Seoul" })
    .format(new Date(`${today}T12:00:00+09:00`));
  // Holiday-adjusted installments retain their weekday even when the actual withdrawal is earlier.
  const paymentDateLabel = `${Number(today.slice(5, 7))}월 ${day}일${getNextKoreanBankingDay(today) === today ? "" : `(${weekday})`}`;
  const title = `E2E_RECURRING_${Date.now()}`;
  const actualTitle = `${title}_출금`;
  const ids: string[] = [];
  const common = {
    kind: "expense", category: "대출", date: today, account: "E2E 은행",
    settled: true, paymentMethod: "bank-account", aggregationStatus: "included", source: "manual",
  };
  let scheduleId = "";
  let actualId = "";
  try {
    const scheduleResponse = await page.request.post("/api/v1/ledger", { data: {
      ...common, title, amount: 100_001, cadence: "fixed", repeat: "monthly", occurrenceDay: day,
      loan: { loanKind: "amortized", principalAmount: 1_200_000, annualInterestRate: 0,
        monthlyPaymentAmount: 100_001, paymentDay: day, totalPaymentMonths: 12 },
    } });
    expect(scheduleResponse.status()).toBe(201);
    scheduleId = (await scheduleResponse.json()).entry.id;
    ids.push(scheduleId);
    const actualResponse = await page.request.post("/api/v1/ledger", { data: {
      ...common, title: actualTitle, amount: 103_001, cadence: "variable", repeat: "none",
    } });
    expect(actualResponse.status()).toBe(201);
    actualId = (await actualResponse.json()).entry.id;
    ids.push(actualId);

    await page.goto(`/ledger?month=${month}`);
    const linkButton = page.getByRole("button", { name: new RegExp(`${title} .*${actualTitle} .*실제 거래로 연결$`) });
    await expect(linkButton).toBeVisible();
    await expect(page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true })).toBeVisible();
    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      await page.setViewportSize(viewport);
      await linkButton.scrollIntoViewIfNeeded();
      await expect(linkButton).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const box = await linkButton.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      await page.screenshot({ path: testInfo.outputPath(`recurring-review-${viewport.width}.png`), fullPage: true });
    }
    const linkedResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/ledger/recurring-links") && response.request().method() === "POST");
    await linkButton.click();
    expect((await linkedResponse).status()).toBe(200);
    await expect(page.getByText("실제 거래를 연결했습니다.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: `${actualTitle} 수정 화면 열기`, exact: true })).toBeVisible();
    const ledger = await (await page.request.get(`/api/v1/ledger?month=${month}`)).json() as {
      state: { entries: LedgerEntry[] }; analytics: { monthlyOccurrences: LedgerOccurrence[] };
    };
    expect(ledger.state.entries.find((entry) => entry.id === actualId)).toMatchObject({
      recurringEntryId: scheduleId, recurringOccurrenceDate: today, recurringDecision: "matched", cadence: "variable",
    });
    expect(ledger.analytics.monthlyOccurrences.filter((entry) => ids.includes(entry.sourceId)))
      .toMatchObject([{ sourceId: actualId, amount: 103_001, occurrenceDate: today, cadence: "fixed" }]);

    await page.goto("/ledger/loans");
    const loanCard = page.locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    await expect(loanCard.getByText(`${paymentDateLabel} 납입 확인`, { exact: true })).toBeVisible();
    await expect(loanCard.getByText("월 ₩103,001", { exact: true })).toBeVisible();
    await loanCard.getByRole("button", { name: new RegExp(title), expanded: false }).click();
    await expect(loanCard.getByText(/실제 거래 ₩103,001가 연결되었습니다/)).toBeVisible();
    await loanCard.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("recurring-loan-linked.png"), fullPage: true });

    await page.goto(`/ledger?month=${month}`);
    const unlink = page.getByRole("button", { name: new RegExp(`${title} .*${actualTitle} .*연결 해제$`) });
    await expect(unlink).toBeVisible();
    await unlink.click();
    await expect(page.getByText("별도 거래로 구분했습니다.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true })).toBeVisible();
    const restored = await (await page.request.get(`/api/v1/ledger?month=${month}`)).json() as {
      analytics: { monthlyOccurrences: LedgerOccurrence[] };
    };
    expect(restored.analytics.monthlyOccurrences.filter((entry) => ids.includes(entry.sourceId)))
      .toHaveLength(2);
  } finally {
    for (const id of ids.reverse()) {
      const response = await page.request.delete(`/api/v1/ledger/${id}`);
      expect(response.status()).toBe(200);
    }
  }
});
