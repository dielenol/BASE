import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { getAccountingMonthKey, type CreditCard, type LedgerEntry, type LedgerOccurrence, type LedgerState } from "../../src/modules/ledger/domain";

const importAccount = "현대카드 9***-****-****-123*";
const foldViewports = [{ width: 344, height: 882 }, { width: 768, height: 884 }] as const;

type LedgerResponse = {
  state: Pick<LedgerState, "entries" | "creditCards">;
  analytics: { monthlyOccurrences: LedgerOccurrence[] };
};

test("connects Hyundai imports and fixed expenses to cards and preserves monthly totals across pages", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "One browser covers persistence and both explicit Fold viewports.");
  test.setTimeout(120_000);

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const month = getAccountingMonthKey(today);
  const unique = `${Date.now()}_${testInfo.retry}`;
  const titlePrefix = `E2E 고정 ${unique}`;
  const variableTitle = `E2E 일반 사용 ${unique}`;
  const otherTitle = `E2E 다른 카드 사용 ${unique}`;
  const entryIds: string[] = [];
  const cardIds: string[] = [];
  const importedEntryIds = new Set<string>();
  const initial = await readLedger(page, month);
  // This fixture must never reassign another test's or a populated database's account.
  expect(initial.state.entries.some((entry) => entry.account === importAccount)).toBe(false);
  expect(initial.state.creditCards.some((card) => card.importAccounts?.includes(importAccount))).toBe(false);

  async function createCard(name: string, monthlyTargetAmount?: number): Promise<CreditCard> {
    const response = await page.request.post("/api/v1/ledger/credit-cards", { data: {
      name, statementClosingDay: 14, paymentDay: 25, monthlyTargetAmount,
    } });
    expect(response.status()).toBe(201);
    const { creditCard } = await response.json() as { creditCard: CreditCard };
    cardIds.push(creditCard.id);
    return creditCard;
  }

  async function createEntry(patch: Partial<LedgerEntry>): Promise<LedgerEntry> {
    const response = await page.request.post("/api/v1/ledger", { data: {
      kind: "expense", cadence: "variable", category: "개인 생활비", date: today,
      repeat: "none", account: importAccount, paymentMethod: "credit-card",
      settled: true, aggregationStatus: "included", source: "hyundai-card", ...patch,
    } });
    expect(response.status()).toBe(201);
    const { entry } = await response.json() as { entry: LedgerEntry };
    entryIds.push(entry.id);
    if (entry.source === "hyundai-card") importedEntryIds.add(entry.id);
    return entry;
  }

  try {
    const cardA = await createCard(`E2E 카드 ${unique} A`, 100_000);
    const cardB = await createCard(`E2E 카드 ${unique} B`);
    const fixedEntries: LedgerEntry[] = [];
    for (const [index, amount] of [10_000, 20_000, 30_000].entries()) {
      fixedEntries.push(await createEntry({
        title: `${titlePrefix} ${String.fromCharCode(65 + index)}`, amount,
        cadence: "fixed", category: "개인 고정지출", repeat: "monthly", occurrenceDay: Number(today.slice(8, 10)),
        source: "manual", account: "현대카드", settled: false,
      }));
    }
    const actual = await createEntry({ title: fixedEntries[0].title, amount: 10_000, sourceKey: `${unique}:fixed-actual` });
    const variable = await createEntry({ title: variableTitle, amount: 40_000, sourceKey: `${unique}:variable` });
    const otherActual = await createEntry({
      title: otherTitle, amount: 70_000, sourceKey: `${unique}:other-card`, creditCardId: cardB.id,
    });

    await page.goto("/ledger/cards");
    const accountSelect = page.getByLabel(importAccount, { exact: true });
    const mappingSave = page.getByRole("button", { name: `${importAccount} 연결 저장`, exact: true });
    for (const viewport of foldViewports) {
      await page.setViewportSize(viewport);
      await accountSelect.scrollIntoViewIfNeeded();
      await expect(accountSelect).toHaveAccessibleName(importAccount);
      await accountSelect.click();
      await page.getByRole("option", { name: cardA.name, exact: true }).click();
      await expect(accountSelect).toHaveText(cardA.name);
      await expect(mappingSave).toBeEnabled();
      await expectWithinViewport(page, accountSelect, viewport.width);
      await expectWithinViewport(page, mappingSave, viewport.width);
      await snapshot(page, testInfo, `card-import-link-${viewport.width}`);
    }
    const mappingResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/ledger/card-links" && response.request().method() === "POST");
    await mappingSave.click();
    const savedMapping = await mappingResponse;
    expect(savedMapping.status()).toBe(200);
    expect(await savedMapping.json()).toMatchObject({ updatedCount: 2, skippedCount: 1 });
    await page.reload();
    await expect(page.getByLabel(importAccount, { exact: true })).toHaveText(cardA.name);
    const mapped = await readLedger(page, month);
    expect(mapped.state.creditCards.find((card) => card.id === cardA.id)?.importAccounts).toContain(importAccount);
    expect(mapped.state.entries.filter((entry) => [actual.id, variable.id].includes(entry.id)))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: actual.id, creditCardId: cardA.id, account: importAccount }),
        expect.objectContaining({ id: variable.id, creditCardId: cardA.id, account: importAccount }),
      ]));
    expect(mapped.state.entries.find((entry) => entry.id === otherActual.id)?.creditCardId).toBe(cardB.id);

    await page.goto("/ledger/recurring");
    for (const entry of fixedEntries) {
      await page.getByRole("checkbox", { name: `${entry.title} 카드 연결 선택`, exact: true }).check();
    }
    await page.getByRole("button", { name: "선택 항목 카드 연결", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "선택 항목 카드 연결", exact: true });
    const cardSelect = dialog.getByLabel("연결할 카드", { exact: true });
    const bulkSave = dialog.getByRole("button", { name: "카드 연결 저장", exact: true });
    await expect(bulkSave).toBeDisabled();
    for (const viewport of foldViewports) {
      await page.setViewportSize(viewport);
      await cardSelect.click();
      await page.getByRole("option", { name: cardA.name, exact: true }).click();
      await expect(cardSelect).toHaveText(cardA.name);
      await expect(bulkSave).toBeEnabled();
      await expectWithinViewport(page, cardSelect, viewport.width);
      await expectWithinViewport(page, bulkSave, viewport.width);
      await snapshot(page, testInfo, `fixed-card-dialog-${viewport.width}`);
    }
    const bulkResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/ledger/bulk" && response.request().method() === "PATCH");
    await bulkSave.click();
    const savedBulk = await bulkResponse;
    expect(savedBulk.status()).toBe(200);
    expect(await savedBulk.json()).toMatchObject({ updatedCount: 3 });
    await expect(dialog).toHaveCount(0);
    await page.reload();

    const summary = page.getByRole("region", { name: `${cardA.name} 월별 요약`, exact: true });
    await expectMetric(summary, "월 고정 예정", "₩60,000");
    await expectMetric(summary, "기록된 사용액", "₩50,000");
    await expectMetric(summary, "미확인 고정 예정", "₩50,000");
    await expectMetric(summary, "확정 사용 내역", "2건");
    await expect(summary.getByText("월 사용 목표 ₩100,000", { exact: true })).toBeVisible();
    await expect(summary.getByText("₩50,000 남음", { exact: true })).toBeVisible();
    await expect(summary.getByRole("progressbar", { name: `${cardA.name} 월 사용 목표 진행률`, exact: true }))
      .toHaveAttribute("aria-valuenow", "50");
    await expect(summary.getByText("연결된 고정 지출 3개", { exact: true })).toBeVisible();
    for (const viewport of foldViewports) {
      await page.setViewportSize(viewport);
      await summary.scrollIntoViewIfNeeded();
      const checkbox = summary.getByRole("checkbox", { name: `${fixedEntries[0].title} 카드 연결 선택`, exact: true });
      await expect(checkbox).toBeEnabled();
      await expectWithinViewport(page, summary, viewport.width);
      await expectWithinViewport(page, checkbox, viewport.width);
      await snapshot(page, testInfo, `fixed-card-summary-${viewport.width}`);
    }

    const linked = await readLedger(page, month);
    expect(linked.state.entries.filter((entry) => fixedEntries.some((fixedEntry) => fixedEntry.id === entry.id)))
      .toEqual(expect.arrayContaining(fixedEntries.map((entry) => expect.objectContaining({ id: entry.id, creditCardId: cardA.id }))));
    expect(linked.analytics.monthlyOccurrences.filter((entry) => entry.sourceId === fixedEntries[0].id)).toHaveLength(0);
    expect(linked.analytics.monthlyOccurrences.filter((entry) => entry.sourceId === actual.id))
      .toMatchObject([{ sourceId: actual.id, amount: 10_000, occurrenceDate: today, recurringSourceId: fixedEntries[0].id, creditCardId: cardA.id }]);
    expect(linked.state.entries.filter((entry) => entryIds.includes(entry.id))).toHaveLength(6);

    await page.goto(`/ledger?month=${month}`);
    await expect(page.getByRole("button", { name: `${otherTitle} 수정 화면 열기`, exact: true })).toBeVisible();
    const cardFilter = page.getByRole("combobox", { name: "원장 카드 필터", exact: true });
    for (const viewport of foldViewports) {
      await page.setViewportSize(viewport);
      await cardFilter.click();
      await page.getByRole("option", { name: cardA.name, exact: true }).click();
      await expect(cardFilter).toHaveText(cardA.name);
      await expect(page.getByRole("button", { name: `${otherTitle} 수정 화면 열기`, exact: true })).toHaveCount(0);
      const actualRow = page.getByRole("button", { name: `${fixedEntries[0].title} 수정 화면 열기`, exact: true });
      await expect(actualRow).toHaveCount(1);
      await expect(actualRow).toContainText(cardA.name);
      await expect(actualRow).toContainText(importAccount);
      await expect(page.getByRole("button", { name: `${variableTitle} 수정 화면 열기`, exact: true })).toBeVisible();
      await expectWithinViewport(page, cardFilter, viewport.width);
      await snapshot(page, testInfo, `ledger-card-filter-${viewport.width}`);
    }
  } finally {
    // Unmap while the synthetic approvals still exist, then remove only this test's records.
    if (importedEntryIds.size > 0) {
      expect((await page.request.post("/api/v1/ledger/card-links", { data: { account: importAccount, creditCardId: null } })).status()).toBe(200);
    }
    for (const id of [...entryIds].reverse()) {
      // Synthetic approvals need no future-import suppression record after the test.
      if (importedEntryIds.has(id)) {
        expect((await page.request.patch(`/api/v1/ledger/${id}`, { data: { source: "manual" } })).status()).toBe(200);
      }
      expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    }
    for (const id of [...cardIds].reverse()) {
      expect((await page.request.delete(`/api/v1/ledger/credit-cards/${id}`)).status()).toBe(200);
    }
  }
});

async function readLedger(page: Page, month: string): Promise<LedgerResponse> {
  const response = await page.request.get(`/api/v1/ledger?month=${month}`);
  expect(response.status()).toBe(200);
  return await response.json() as LedgerResponse;
}

async function expectMetric(summary: Locator, label: string, value: string) {
  await expect(summary.getByText(label, { exact: true }).locator("..").locator("dd")).toHaveText(value);
}

async function expectWithinViewport(page: Page, locator: Locator, width: number) {
  await expect(locator).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
}

async function snapshot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
}
