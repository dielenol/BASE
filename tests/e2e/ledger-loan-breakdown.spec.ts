import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { addMonths } from "../../src/modules/ledger/domain";

const profiles = [
  { name: "desktop", mobile: false, viewports: [{ width: 1720, height: 1220 }] },
  { name: "Galaxy Fold", mobile: true, viewports: [{ width: 344, height: 882 }, { width: 768, height: 884 }] },
];

for (const profile of profiles) test.describe(`loan breakdown ${profile.name}`, () => {
  test.use({ colorScheme: "dark", isMobile: profile.mobile, hasTouch: profile.mobile, deviceScaleFactor: profile.mobile ? 2.625 : 1 });

  test("shows collapsed payment splits and reconciles every monthly detail dialog", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    const month = today.slice(0, 7);
    const monthName = `${Number(month.slice(5))}월`;
    const marker = `E2E_${Date.now()}`;
    const names = [`무이자 사내 대출 ${marker}`, `생활안정 장기 분할상환 대출 긴 이름과 은행 계좌를 함께 확인하는 내역 ${marker}`, `다음 달 시작 대출 ${marker}`];
    const ids: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    try {
      for (let index = 0; index < names.length; index++) {
        const response = await page.request.post("/api/v1/ledger", { data: {
          title: names[index], amount: index === 1 ? 112_000 : 100_000,
          kind: "expense", cadence: "fixed", category: "대출",
          date: `${addMonths(month, index === 2 ? 1 : -1)}-01`, repeat: "monthly", occurrenceDay: 1,
          account: "테스트 대출 은행", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
          loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 1_200_000,
            annualInterestRate: index === 1 ? 12 : 0, totalPaymentMonths: 12,
            monthlyPaymentAmount: index === 1 ? 112_000 : 100_000, paymentDay: 1 },
        } });
        expect(response.status()).toBe(201);
        ids.push((await response.json()).entry.id);
      }
      for (const event of [
        { principalAmount: 200_000, interestAmount: 2_000, feeAmount: 3_000 },
        { principalAmount: 100_000, interestAmount: 1_000, feeAmount: 0 },
      ]) {
        const response = await page.request.post(`/api/v1/ledger/${ids[1]}/prepayments`, {
          data: { id: randomUUID(), date: today, ...event },
        });
        expect(response.status()).toBe(200);
      }

      await page.setViewportSize(profile.viewports[0]);
      await page.goto("/ledger/loans");
      // Hide only Next's development indicator from the visual evidence.
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      const overview = page.getByRole("tabpanel", { name: "대출 현황" });
      const cardFor = (name: string) => overview.locator('[data-slot="card"]').filter({ has: page.getByText(name, { exact: true }) });
      const loanCard = cardFor(names[1]);
      const summary = overview.locator('[data-slot="card"]').filter({ has: page.getByText(`${monthName} 납입 계획`, { exact: true }) });
      const expected = [
        ["총 납입", "₩517,000"], ["원금", "₩200,000"], ["이자", "₩11,000"],
        ["중도상환 원금", "₩300,000"], ["중도상환 이자·수수료", "₩6,000"],
      ];

      for (const viewport of profile.viewports) {
        await page.setViewportSize(viewport);
        expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
        await expect(loanCard.getByRole("button", { name: new RegExp(names[1]), expanded: false })).toBeVisible();
        const payment = loanCard.getByRole("group", { name: `${names[1]} 월 납입금` });
        await expect(payment).toContainText("₩111,000");
        await expect(payment).toContainText("원금 ₩100,000");
        await expect(payment).toContainText("이자 ₩11,000");
        const zeroInterest = cardFor(names[0]).getByRole("group", { name: `${names[0]} 월 납입금` });
        await expect(zeroInterest).toContainText("이자 ₩0");
        await expect(cardFor(names[2]).getByText(`${monthName} 납입 없음`, { exact: true })).toBeVisible();
        const repaymentSummary = summary.getByRole("group", { name: "전체 상환 현황", exact: true });
        await expect(repaymentSummary.getByText("남은 원금", { exact: true }).locator("..")).toContainText("₩2,900,000");
        await expect(repaymentSummary.getByText("남은 이자", { exact: true }).locator("..")).toContainText("₩38,500");
        await capture(page, repaymentSummary, testInfo, `remaining-balance-${viewport.width}`);
        await capture(page, summary, testInfo, `summary-${viewport.width}`);
        const lastMetric = summary.getByRole("group", { name: `${monthName} 중도상환 이자·수수료`, exact: true });
        await lastMetric.evaluate((element) => element.scrollIntoView({ block: "center" }));
        await capture(page, lastMetric, testInfo, `summary-footer-${viewport.width}`);
        await capture(page, payment, testInfo, `card-${viewport.width}`);

        for (const [label, amount] of expected) {
          const trigger = summary.getByRole("button", { name: `${monthName} ${label} 자세히보기`, exact: true });
          await expect(summary.getByRole("group", { name: `${monthName} ${label}`, exact: true })).toContainText(amount);
          await trigger.click();
          const dialog = page.getByRole("dialog", { name: `${monthName} ${label} 상세`, exact: true });
          await expect(dialog).toBeVisible();
          await expect(dialog.getByRole("group", { name: "상세 합계", exact: true })).toContainText(amount);
          const includedAmounts = await dialog.getByLabel("포함 금액", { exact: true }).allTextContents();
          const parseAmount = (text: string) => Number(text.replace(/[^0-9]/g, ""));
          expect(includedAmounts.reduce((sum, text) => sum + parseAmount(text), 0)).toBe(parseAmount(amount));
          await expect(dialog.getByText(names[1], { exact: true }).first()).toBeVisible();
          await expect(dialog.getByText(names[2], { exact: true })).toHaveCount(0);
          if (label === "총 납입") {
            await expect(dialog).toContainText("정기 납입");
            await expect(dialog).toContainText("중도상환");
            await expect(dialog).toContainText("₩205,000");
            await expect(dialog).toContainText("₩101,000");
          }
          if (label === "중도상환 이자·수수료") {
            await expect(dialog.locator("dl").first()).toContainText("₩2,000");
            await expect(dialog.locator("dl").first()).toContainText("₩3,000");
            await expect(dialog.locator("dl").nth(1)).toContainText("₩1,000");
          }
          await capture(page, dialog, testInfo, `${label}-${viewport.width}`);
          await page.keyboard.press("Escape");
          await expect(dialog).toBeHidden();
          await expect(trigger).toBeFocused();
        }
      }
      expect(errors).toEqual([]);
    } finally {
      for (const id of ids.reverse()) expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
  });
});

async function capture(page: Page, target: Locator, testInfo: TestInfo, name: string) {
  await target.scrollIntoViewIfNeeded();
  await target.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {})));
  });
  const issues = await target.evaluate((element) => {
    const result: string[] = [];
    const bounds = element.getBoundingClientRect();
    if (bounds.left < 0 || bounds.right > innerWidth + 1) result.push("outside viewport");
    if (element.scrollWidth > element.clientWidth + 1) result.push("horizontal overflow");
    for (const child of element.querySelectorAll("p, button, li, dt, dd")) {
      const box = child.getBoundingClientRect();
      if (box.left < bounds.left - 1 || box.right > bounds.right + 1) result.push(`${child.tagName} escapes container`);
      if (child.scrollWidth > child.clientWidth + 1) result.push(`${child.tagName} clips text`);
    }
    return result;
  });
  expect(issues).toEqual([]);
  await target.evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath(`breakdown-${name}.png`), scale: "css" });
  if (await target.evaluate((element) => element.scrollHeight > element.clientHeight + 1)) {
    await target.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await page.screenshot({ path: testInfo.outputPath(`breakdown-${name}-bottom.png`), scale: "css" });
  }
}
