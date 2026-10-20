import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { addMonths, getAccountingMonthKey, type LedgerEntry } from "../../src/modules/ledger/domain";

const profiles = [
  { name: "desktop", mobile: false, viewports: [{ width: 1280, height: 800 }] },
  { name: "Galaxy Fold", mobile: true, viewports: [{ width: 344, height: 882 }, { width: 768, height: 884 }] },
];

for (const profile of profiles) test.describe(`loan prepayment ${profile.name}`, () => {
  test.use({ isMobile: profile.mobile, hasTouch: profile.mobile, deviceScaleFactor: profile.mobile ? 2.625 : 1 });
  test("persists partial repayment, safely retries a lost response, pays off and cancels the latest event", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium");
    test.setTimeout(120_000);
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    const title = `E2E_PREPAY_${profile.mobile ? "FOLD" : "DESKTOP"}_${Date.now()}`;
    const created = await page.request.post("/api/v1/ledger", { data: {
      title, amount: 100_000, kind: "expense", cadence: "fixed", category: "대출",
      date: `${addMonths(today.slice(0, 7), -1)}-01`, repeat: "monthly", occurrenceDay: 1,
      account: "E2E 중도상환 계좌", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
      loan: { loanKind: "amortized", principalAmount: 1_200_000, annualInterestRate: 0, totalPaymentMonths: 12,
        monthlyPaymentAmount: 100_000, paymentDay: 1, repaymentMethod: "equal-principal" },
    } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).entry.id as string;
    const endpoint = `/api/v1/ledger/${id}/prepayments`;
    const saved = async () => {
      const response = await page.request.get(`/api/v1/ledger?month=${getAccountingMonthKey(today)}`);
      expect(response.status()).toBe(200);
      return (await response.json()).state.entries.find((entry: LedgerEntry) => entry.id === id) as LedgerEntry;
    };
    try {
      const invalid = await page.request.post(endpoint, { data: { id: randomUUID(), date: today, principalAmount: 1_000_001, interestAmount: 0, feeAmount: 0 } });
      expect(invalid.status()).toBe(400);
      expect((await saved()).loan?.prepayments ?? []).toHaveLength(0);
      await page.setViewportSize(profile.viewports[0]);
      await page.goto("/ledger/loans");
      const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
      await card.getByRole("button", { name: "중도상환", exact: true }).click();
      let dialog = page.getByRole("dialog", { name: "중도상환 기록" });
      await dialog.getByLabel("상환 원금", { exact: true }).fill("500000");
      await dialog.getByLabel("정산 이자", { exact: true }).fill("2000");
      await dialog.getByLabel("중도상환 수수료", { exact: true }).fill("3000");
      await expect(dialog.getByLabel("중도상환 미리보기")).toContainText("₩505,000");
      await expect(dialog.getByLabel("중도상환 미리보기")).toContainText("₩50,000");
      for (const viewport of profile.viewports) await capture(page, dialog, testInfo, viewport, "partial-dialog");

      // The server commits the first request but the browser loses its response.
      // Retrying the unchanged form must reuse the event ID and produce one event.
      let lostResponse = false;
      await page.route(`**${endpoint}`, async (route) => {
        if (route.request().method() === "POST" && !lostResponse) {
          lostResponse = true;
          expect((await route.fetch()).status()).toBe(200);
          await route.abort("failed");
        } else await route.continue();
      });
      await dialog.getByRole("button", { name: "중도상환 저장" }).click();
      await expect(dialog.getByRole("alert")).toContainText("네트워크 연결");
      await dialog.getByRole("button", { name: "중도상환 저장" }).click();
      await expect(dialog).toBeHidden();
      await page.unroute(`**${endpoint}`);
      await page.reload();
      expect((await saved()).loan?.prepayments).toHaveLength(1);
      await expect(card.getByRole("region", { name: `${title} 중도상환 이력` })).toContainText("₩500,000");
      for (const viewport of profile.viewports) await capture(page, card, testInfo, viewport, "partial-history");

      await page.goto(`/ledger?month=${getAccountingMonthKey(today)}`);
      await page.getByPlaceholder("항목·계좌·메모 검색").filter({ visible: true }).fill(title);
      const repaymentLink = page.getByRole("link", { name: `${title} 중도상환`, exact: true });
      const repaymentRow = page.locator("[data-ledger-row]").filter({ has: repaymentLink });
      await expect(repaymentRow).toHaveCount(1);
      await expect(repaymentRow).toContainText("₩505,000");
      await expect(repaymentRow).toContainText("대출에서 관리");
      await expect(repaymentRow.getByRole("checkbox")).toHaveCount(0);
      for (const viewport of profile.viewports) await capture(page, repaymentRow, testInfo, viewport, "ledger");
      await repaymentLink.click();
      await expect(page).toHaveURL(/\/ledger\/loans$/);

      await card.getByRole("button", { name: "중도상환", exact: true }).click();
      dialog = page.getByRole("dialog", { name: "중도상환 기록" });
      await dialog.getByRole("combobox", { name: "상환 구분" }).click();
      await page.getByRole("option", { name: "전액 상환", exact: true }).click();
      await expect(dialog.getByLabel("상환 원금", { exact: true })).toHaveValue("500,000");
      await expect(dialog.getByLabel("중도상환 미리보기")).toContainText("납입 없음");
      for (const viewport of profile.viewports) await capture(page, dialog, testInfo, viewport, "full-dialog");
      await dialog.getByRole("button", { name: "중도상환 저장" }).click();
      await expect(dialog).toBeHidden();
      await page.reload();
      expect((await saved()).loan?.prepayments).toHaveLength(2);
      await expect(card.getByText("상환 완료", { exact: true })).toBeVisible();
      await expect(card.getByRole("button", { name: "중도상환", exact: true })).toBeDisabled();
      for (const viewport of profile.viewports) await capture(page, card, testInfo, viewport, "completed");

      await card.getByRole("button", { name: "최근 중도상환 취소" }).click();
      const confirmation = page.getByRole("alertdialog", { name: "최근 중도상환을 취소할까요?" });
      expect((await saved()).loan?.prepayments).toHaveLength(2);
      await confirmation.getByRole("button", { name: "상환 기록 취소" }).click();
      await expect(confirmation).toBeHidden();
      await page.reload();
      expect((await saved()).loan?.prepayments).toHaveLength(1);
      await expect(card.getByText("상환 중", { exact: true })).toBeVisible();
      await expect(card.getByRole("button", { name: "중도상환", exact: true })).toBeEnabled();
    } finally {
      await page.unroute(`**${endpoint}`);
      expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  });
});

test("reduces a custom low installment in the preview and persisted ledger", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const title = `E2E_PREPAY_CUSTOM_${Date.now()}`;
  const created = await page.request.post("/api/v1/ledger", { data: {
    title, amount: 20_000, kind: "expense", cadence: "fixed", category: "대출",
    date: `${addMonths(today.slice(0, 7), -1)}-01`, repeat: "monthly", occurrenceDay: 1,
    account: "E2E 중도상환 계좌", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
    loan: { loanKind: "amortized", principalAmount: 1_200_000, annualInterestRate: 12, totalPaymentMonths: 12,
      monthlyPaymentAmount: 20_000, paymentDay: 1, repaymentMethod: "equal-payment" },
  } });
  expect(created.status()).toBe(201);
  const id = (await created.json()).entry.id as string;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/ledger/loans");
    const card = page.getByRole("main").locator('[data-slot="card"]').filter({ has: page.getByText(title, { exact: true }) });
    await card.getByRole("button", { name: "중도상환", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "중도상환 기록" });
    await dialog.getByLabel("상환 원금", { exact: true }).fill("100000");
    await expect(dialog.getByLabel("중도상환 미리보기")).toContainText("₩18,311");
    await capture(page, dialog, testInfo, { width: 1280, height: 800 }, "custom-dialog");
    await dialog.getByRole("button", { name: "중도상환 저장" }).click();
    await expect(dialog).toBeHidden();
    await page.goto(`/ledger?month=${addMonths(today.slice(0, 7), 1)}`);
    await page.getByPlaceholder("항목·계좌·메모 검색").filter({ visible: true }).fill(title);
    const regular = page.locator("[data-ledger-row]").filter({
      has: page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }),
    });
    await expect(regular).toContainText("₩18,311");
  } finally {
    expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
  }
});

async function capture(page: Page, target: Locator, testInfo: TestInfo, viewport: { width: number; height: number }, state: string) {
  await page.setViewportSize(viewport);
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(await target.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  // Check the visible label/control relationship rather than the CSS classes.
  const layoutIssues = await target.evaluate((element) => {
    const issues: string[] = [];
    for (const label of element.querySelectorAll<HTMLLabelElement>("label[for]")) {
      const control = document.getElementById(label.htmlFor);
      if (!control || control.getAttribute("role") === "checkbox") continue;
      const name = label.getBoundingClientRect();
      const field = control.getBoundingClientRect();
      const container = label.parentElement!.getBoundingClientRect();
      if (name.bottom > field.top + 1) issues.push(`${label.textContent}: label overlaps control`);
      if (field.left < container.left - 1 || field.right > container.right + 1) issues.push(`${label.textContent}: control escapes field`);
    }
    for (const label of element.querySelectorAll("dt")) {
      const value = label.nextElementSibling;
      if (!value) continue;
      const name = label.getBoundingClientRect();
      const amount = value.getBoundingClientRect();
      const container = label.parentElement!.getBoundingClientRect();
      if (name.bottom > amount.top + 1 || amount.left < container.left - 1 || amount.right > container.right + 1) issues.push(`${label.textContent}: preview overlaps or escapes`);
    }
    return issues;
  });
  expect(layoutIssues).toEqual([]);
  await target.evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath(`prepayment-${state}-${viewport.width}.png`), scale: "css" });
  if (await target.evaluate((element) => element.scrollHeight > element.clientHeight + 1)) {
    await target.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await page.screenshot({ path: testInfo.outputPath(`prepayment-${state}-${viewport.width}-bottom.png`), scale: "css" });
    await target.evaluate((element) => { element.scrollTop = 0; });
  }
}
