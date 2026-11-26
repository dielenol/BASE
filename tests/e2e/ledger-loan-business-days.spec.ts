import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { getNextKoreanBankingDay } from "../../src/lib/korean-business-day";
import { addMonths, formatCurrency, getAccountingMonthKey, type LedgerOccurrence } from "../../src/modules/ledger/domain";

const profiles = [
  { name: "desktop", mobile: false, viewports: [{ width: 1440, height: 1000 }] },
  { name: "Galaxy Fold", mobile: true, viewports: [{ width: 344, height: 882 }, { width: 768, height: 884 }] },
];

for (const profile of profiles) test.describe(`loan banking dates ${profile.name}`, () => {
  test.use({ isMobile: profile.mobile, hasTouch: profile.mobile, deviceScaleFactor: profile.mobile ? 2.625 : 1 });

  test("keeps basis and effective dates aligned across loans, ledger and cashflow without double charging", async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    if (profile.mobile) {
      // Android Chromium's ICU returns e.g. "01" even when asked for a numeric lunar month.
      await page.addInitScript(() => {
        Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
          construct(target, args) {
            const [locales, options] = args;
            return options?.calendar === "dangi"
              ? new target(locales, { ...options, month: "2-digit", day: "2-digit" })
              : new target(locales, options);
          },
        });
      });
    }
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    const month = today.slice(0, 7);
    const contractualDate = Array.from({ length: 21 }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`)
      .find((date) => getNextKoreanBankingDay(date) !== date)!;
    expect(contractualDate).toBeDefined();
    const effectiveDate = getNextKoreanBankingDay(contractualDate);
    const title = `E2E 영업일 조정 대출 ${profile.name} ${Date.now()}`;
    const amount = 100_000;
    const ids: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const note = `기준 ${dateLabel(contractualDate)} · 휴일 조정`;
    try {
      const created = await page.request.post("/api/v1/ledger", { data: {
        title, amount, kind: "expense", cadence: "fixed", category: "대출", date: contractualDate,
        repeat: "monthly", occurrenceDay: Number(contractualDate.slice(8)), account: "E2E 영업일 은행",
        settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
        loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 1_200_000,
          annualInterestRate: 0, totalPaymentMonths: 12, monthlyPaymentAmount: amount,
          paymentDay: Number(contractualDate.slice(8)) },
      } });
      expect(created.status()).toBe(201);
      const loanId = (await created.json()).entry.id as string;
      ids.push(loanId);

      for (const viewport of profile.viewports) {
        await page.goto("/ledger");
        await setViewport(page, viewport);
        await expect(page.getByRole("heading", { name: "가계", exact: true })).toBeVisible();
        await page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "대출", exact: true }).click();
        await hideDevIndicator(page);
        const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
        const status = effectiveDate <= today ? "납입 반영(일정 기준)" : "납입 예정";
        await expect(card.getByText(`${dateLabel(effectiveDate)} ${status}`, { exact: true })).toBeVisible();
        await expect(card.getByText(note, { exact: true })).toBeVisible();
        await expect(card).toContainText(`${effectiveDate <= today ? 1 : 0}/12회`);
        await expect(page.getByRole("group", { name: `${Number(month.slice(5))}월 총 납입`, exact: true })).toContainText("₩100,000");
        await capture(page, card, testInfo, `overview-${viewport.width}`);
        await card.getByRole("button", { name: new RegExp(title), expanded: false }).click();
        await expect(card.getByText(note, { exact: true })).toHaveCount(2);
        await expect(card.getByText(`${Number(effectiveDate.slice(5, 7))}월 ${Number(effectiveDate.slice(8))}일 · 1회차`, { exact: false })).toBeVisible();
        await capture(page, card, testInfo, `detail-${viewport.width}`);

        await page.goto(`/ledger?month=${getAccountingMonthKey(effectiveDate)}`);
        await hideDevIndicator(page);
        await page.getByPlaceholder("항목·계좌·메모 검색").filter({ visible: true }).fill(title);
        const ledgerRow = page.locator("[data-ledger-row]").filter({ has: page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }) });
        await expect(ledgerRow).toHaveCount(1);
        await expect(ledgerRow).toContainText(effectiveDate);
        await expect(ledgerRow.getByText(note, { exact: true })).toBeVisible();
        await capture(page, ledgerRow, testInfo, `ledger-${viewport.width}`);

        await page.goto("/ledger/cashflow");
        await hideDevIndicator(page);
        await chooseDate(page, "시작일", contractualDate);
        await chooseDate(page, "종료일", effectiveDate);
        const cashRow = page.locator("tbody tr").filter({ hasText: title });
        await expect(cashRow).toHaveCount(1);
        await expect(cashRow.locator('[data-cashflow-cell="date"]')).toContainText(effectiveDate);
        await expect(cashRow.getByText(note, { exact: true })).toBeVisible();
        await expect(cashRow.locator('[data-cashflow-cell="amount"]')).toHaveText(formatCurrency(-amount));
        await capture(page, cashRow.locator('[data-cashflow-cell="date"]'), testInfo, `cashflow-${viewport.width}`);
      }

      const actualTitle = `${title} 실제 납입`;
      const actualDate = new Date(new Date(`${effectiveDate}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
      const actual = await page.request.post("/api/v1/ledger", { data: {
        title: actualTitle, amount, kind: "expense", cadence: "variable", category: "대출", date: actualDate,
        repeat: "none", account: "E2E 영업일 은행", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
      } });
      expect(actual.status()).toBe(201);
      const actualId = (await actual.json()).entry.id as string;
      ids.push(actualId);
      const linked = await page.request.post("/api/v1/ledger/recurring-links", { data: {
        actualEntryId: actualId, recurringEntryId: loanId, occurrenceDate: contractualDate, decision: "matched",
      } });
      expect(linked.status()).toBe(200);
      const response = await page.request.get(`/api/v1/ledger?month=${getAccountingMonthKey(effectiveDate)}`);
      expect(response.status()).toBe(200);
      const { analytics } = await response.json() as { analytics: { monthlyOccurrences: LedgerOccurrence[] } };
      expect(analytics.monthlyOccurrences.filter((row) => ids.includes(row.sourceId))).toMatchObject([
        { sourceId: actualId, occurrenceDate: actualDate, contractualDate, amount },
      ]);
      for (const viewport of profile.viewports) {
        await page.goto("/ledger/loans");
        await setViewport(page, viewport);
        await hideDevIndicator(page);
        const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
        await expect(card.getByText(`${dateLabel(actualDate)} 납입 확인`, { exact: true })).toBeVisible();
        await expect(card.getByText(`예정 ${dateLabel(effectiveDate)}`, { exact: true })).toBeVisible();
        await card.getByRole("button", { name: new RegExp(title), expanded: false }).click();
        await expect(card.getByText(`${Number(actualDate.slice(5, 7))}월 ${Number(actualDate.slice(8))}일 · 1회차`, { exact: false })).toBeVisible();
        await capture(page, card, testInfo, `linked-detail-${viewport.width}`);
        await page.goto("/ledger/cashflow");
        await hideDevIndicator(page);
        await chooseDate(page, "시작일", contractualDate);
        await chooseDate(page, "종료일", actualDate);
        const charged = page.locator("tbody tr").filter({ hasText: title });
        await expect(charged).toHaveCount(1);
        await expect(charged).toContainText(actualTitle);
        await expect(charged.locator('[data-cashflow-cell="date"]')).toContainText(actualDate);
        await expect(charged.locator('[data-cashflow-cell="amount"]')).toHaveText(formatCurrency(-amount));
        await capture(page, charged.locator('[data-cashflow-cell="date"]'), testInfo, `linked-cashflow-${viewport.width}`);
      }
      expect(errors).toEqual([]);
    } finally {
      for (const id of ids.reverse()) expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  });

  test("carries the final February installment through the March public holiday into one cash charge", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    // Feb 28 is Saturday; Mar 2 is the substitute for Independence Movement Day.
    const contractualDate = "2026-02-28";
    const effectiveDate = "2026-03-03";
    const title = `E2E 만기 월말 휴일 대출 ${profile.name} ${Date.now()}`;
    const created = await page.request.post("/api/v1/ledger", { data: {
      title, amount: 100_000, kind: "expense", cadence: "fixed", category: "대출",
      date: contractualDate, endDate: contractualDate, repeat: "monthly", occurrenceDay: 28,
      account: "E2E 월말 은행", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
      loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 100_000,
        annualInterestRate: 0, totalPaymentMonths: 1, monthlyPaymentAmount: 100_000, paymentDay: 28 },
    } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).entry.id as string;
    try {
      for (const viewport of profile.viewports) {
        await page.goto(`/ledger?month=${getAccountingMonthKey(effectiveDate)}`);
        await setViewport(page, viewport);
        await hideDevIndicator(page);
        await page.getByPlaceholder("항목·계좌·메모 검색").filter({ visible: true }).fill(title);
        const ledger = page.locator("[data-ledger-row]").filter({ has: page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }) });
        await expect(ledger).toHaveCount(1);
        await expect(ledger).toContainText(effectiveDate);
        await expect(ledger.getByText("기준 2월 28일(토) · 휴일 조정", { exact: true })).toBeVisible();
        await capture(page, ledger, testInfo, `rollover-ledger-${viewport.width}`);
        await page.goto("/ledger/cashflow");
        await hideDevIndicator(page);
        await chooseDate(page, "시작일", contractualDate);
        await chooseDate(page, "종료일", "2026-03-02");
        const cashRow = page.locator("tbody tr").filter({ hasText: title });
        await expect(cashRow).toHaveCount(0);
        await chooseDate(page, "종료일", effectiveDate);
        await expect(cashRow).toHaveCount(1);
        await expect(cashRow.locator('[data-cashflow-cell="date"]')).toContainText(effectiveDate);
        await expect(cashRow.getByText("기준 2월 28일(토) · 휴일 조정", { exact: true })).toBeVisible();
        await expect(cashRow.locator('[data-cashflow-cell="amount"]')).toHaveText(formatCurrency(-100_000));
        await capture(page, cashRow.locator('[data-cashflow-cell="date"]'), testInfo, `rollover-cashflow-${viewport.width}`);
      }
    } finally {
      expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  });

  test("shows every prior and current month-end installment in one cash-month loan card", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    const month = today.slice(0, 7);
    const previousMonth = addMonths(month, -1);
    const monthName = `${Number(month.slice(5))}월`;
    const title = `E2E 한 달 두 회차 월말 대출 ${profile.name} ${Date.now()}`;
    const payments = monthEndPaymentsInCashMonth(month);
    const total = formatCurrency(100_000 * payments.length);
    expect(payments.length).toBeLessThanOrEqual(2);
    const created = await page.request.post("/api/v1/ledger", { data: {
      title, amount: 100_000, kind: "expense", cadence: "fixed", category: "대출", date: `${previousMonth}-01`,
      repeat: "monthly", occurrenceDay: 31, account: "E2E 두 회차 월말 은행", settled: true,
      paymentMethod: "bank-account", aggregationStatus: "included",
      loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 1_200_000,
        annualInterestRate: 0, totalPaymentMonths: 12, monthlyPaymentAmount: 100_000, paymentDay: 31 },
    } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).entry.id as string;
    try {
      for (const viewport of profile.viewports) {
        await page.goto("/ledger/loans");
        await setViewport(page, viewport);
        await hideDevIndicator(page);
        const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
        await expect(card.getByRole("group", { name: `${title} 월 납입금`, exact: true })).toHaveCount(payments.length);
        for (const payment of payments) {
          const status = payment.effectiveDate <= today ? "납입 반영(일정 기준)" : "납입 예정";
          const date = payment.contractualDate === payment.effectiveDate
            ? dateLabel(payment.effectiveDate).replace(/\([^)]*\)$/, "")
            : dateLabel(payment.effectiveDate);
          await expect(card.getByText(`${date} ${status}`, { exact: true })).toBeVisible();
          if (payment.contractualDate !== payment.effectiveDate) {
            await expect(card.getByText(`기준 ${dateLabel(payment.contractualDate)} · 휴일 조정`, { exact: true })).toHaveCount(1);
          }
        }
        if (!payments.length) await expect(card.getByText(`${monthName} 납입 없음`, { exact: true })).toBeVisible();
        await expect(page.getByRole("group", { name: `${monthName} 총 납입`, exact: true })).toContainText(total);
        await expect(page.getByRole("group", { name: `${monthName} 원금`, exact: true })).toContainText(total);
        await captureReadableSection(page, card, testInfo, `month-end-overview-${viewport.width}`);
        await card.getByRole("button", { name: new RegExp(title), expanded: false }).click();
        await expect(card.getByText(`${monthName} 납입 상세`, { exact: true })).toHaveCount(Math.max(1, payments.length));
        for (const payment of payments) {
          const date = dateLabel(payment.effectiveDate).replace(/\([^)]*\)$/, "");
          await expect(card.getByText(`${date} · ${payment.installmentNumber}회차`, { exact: false })).toBeVisible();
        }
        if (!payments.length) await expect(card.getByText("대출 기간 또는 종료일 기준으로 이번 달 납입 내역이 없습니다.")).toBeVisible();
        await capture(page, card, testInfo, `month-end-detail-${viewport.width}`);
        const detailHeadings = card.getByText(`${monthName} 납입 상세`, { exact: true });
        for (let index = 0; index < Math.max(1, payments.length); index++) {
          // Include the installment heading, amounts and explanatory paragraph.
          const detail = detailHeadings.nth(index).locator("xpath=../../..");
          await captureReadableSection(page, detail, testInfo,
            `month-end-installment-${payments[index]?.installmentNumber ?? "empty"}-${viewport.width}`);
        }
      }
    } finally {
      expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  });
});

function monthEndPaymentsInCashMonth(month: string) {
  return [addMonths(month, -1), month].map((contractualMonth, index) => {
    const [year, monthNumber] = contractualMonth.split("-").map(Number);
    const contractualDate = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
    return { contractualDate, effectiveDate: getNextKoreanBankingDay(contractualDate), installmentNumber: index + 1 };
  }).filter((payment) => payment.effectiveDate.startsWith(month));
}

function dateLabel(date: string) {
  const [, month, day] = date.split("-").map(Number);
  const weekday = new Intl.DateTimeFormat("ko-KR", { timeZone: "UTC", weekday: "short" }).format(new Date(`${date}T00:00:00Z`));
  return `${month}월 ${day}일(${weekday})`;
}

async function setViewport(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
}

async function chooseDate(page: Page, label: string, date: string) {
  await page.getByLabel(label, { exact: true }).click();
  const calendar = page.getByRole("dialog", { name: "날짜 선택 달력" });
  const [year, month] = date.split("-").map(Number);
  await calendar.getByRole("combobox", { name: "연도 선택" }).click();
  await page.getByRole("option", { name: `${year}년`, exact: true }).click();
  await calendar.getByRole("combobox", { name: "월 선택" }).click();
  await page.getByRole("option", { name: `${month}월`, exact: true }).click();
  await calendar.locator(`[data-calendar-date="${date}"]`).click();
  await expect(calendar).toBeHidden();
}

async function hideDevIndicator(page: Page) {
  await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
}

async function captureReadableSection(page: Page, target: Locator, testInfo: TestInfo, name: string) {
  await target.evaluate((element) => {
    window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 80, behavior: "instant" });
  });
  const obscuredText = await target.evaluate((element) => {
    const issues: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        if (rect.top < 64 || rect.bottom > innerHeight - 70) {
          issues.push(`${node.textContent.trim()}: outside readable viewport`);
          continue;
        }
        for (const x of [rect.left + 1, (rect.left + rect.right) / 2, rect.right - 1]) {
          const hit = document.elementFromPoint(x, (rect.top + rect.bottom) / 2);
          if (!hit || !element.contains(hit)) issues.push(`${node.textContent.trim()}: covered by another element`);
        }
      }
    }
    return issues;
  });
  expect(obscuredText).toEqual([]);
  // Preserve the user's scroll position instead of centering the whole card again.
  await capture(page, target, testInfo, name, false);
}

async function capture(page: Page, target: Locator, testInfo: TestInfo, name: string, scrollIntoView = true) {
  if (scrollIntoView) await target.scrollIntoViewIfNeeded();
  const issues = await target.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const issues: string[] = [];
    if (bounds.left < 0 || bounds.right > innerWidth + 1) issues.push("target outside viewport");
    for (const note of element.querySelectorAll("span")) {
      if (!note.textContent?.startsWith("기준 ")) continue;
      const box = note.getBoundingClientRect();
      if (box.left < bounds.left - 1 || box.right > bounds.right + 1) issues.push("date note outside container");
      if (note.scrollWidth > note.clientWidth + 1) issues.push("date note clipped");
      const previous = note.previousElementSibling;
      if (previous && previous.getBoundingClientRect().bottom > box.top + 1) issues.push("date note overlaps previous content");
    }
    return issues;
  });
  expect(issues).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(`business-days-${name}.png`), scale: "css" });
}
