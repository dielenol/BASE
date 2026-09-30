import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { CREDIT_CARD_CATALOG } from "../../src/modules/ledger/credit-card-catalog";

type RegisteredCard = {
  id: string;
  name: string;
  statementClosingDay: number;
  paymentDay: number;
  catalogCardId?: string | null;
};

const catalogNames = CREDIT_CARD_CATALOG.map((card) => card.name);

const foldViewports = [
  { width: 344, height: 882 },
  { width: 768, height: 884 },
] as const;

test("connects a benefit-guide card from an entry and reuses its saved identity across payment forms", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "One browser covers persistence and the explicit Fold viewport matrix.");
  test.setTimeout(90_000);

  const initialCards = await readCards(page);
  const catalogName = chooseCatalogName(initialCards, testInfo);
  let card = findCard(initialCards, catalogName);
  let createdCardId: string | undefined;
  let entryId: string | undefined;
  const title = `E2E_CATALOG_ENTRY_${Date.now()}`;
  const alias = `E2E_생활비 카드_${Date.now()}`;
  const memo = "카드 등록 중에도 보존할 원장 메모";
  const entryRequests: unknown[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/ledger" && request.method() === "POST") {
      entryRequests.push(request.postDataJSON());
    }
  });

  try {
    // Populate client navigation caches before registration, then revisit them through the menu.
    await page.goto("/ledger/recurring");
    await expect(page.getByRole("heading", { name: "고정 항목", exact: true })).toBeVisible();
    await page.getByRole("navigation", { name: "가계부 메뉴" })
      .getByRole("link", { name: "가용현금", exact: true }).click();
    await expect(page.getByRole("heading", { name: "가용현금", exact: true })).toBeVisible();
    await page.getByRole("navigation", { name: "가계부 메뉴" })
      .getByRole("link", { name: "원장·분석", exact: true }).click();
    await page.getByRole("button", { name: "원장 항목", exact: true }).click();
    const entryDialog = page.getByRole("dialog", { name: "원장 항목 추가", exact: true });
    await entryDialog.getByLabel("항목명", { exact: true }).fill(title);
    await entryDialog.getByLabel("금액", { exact: true }).fill("12345");
    await entryDialog.getByLabel("메모", { exact: true }).fill(memo);
    await entryDialog.getByLabel("등록 카드", { exact: true }).click();
    for (const name of catalogNames) {
      await expect(page.getByRole("option", { name: findCard(initialCards, name)?.name ?? name, exact: true }))
        .toHaveCount(1);
    }
    await page.getByRole("option", { name: card?.name ?? catalogName, exact: true }).click();

    if (!card) {
      const registration = page.getByRole("dialog", { name: "신용카드 등록", exact: true });
      await expectBlankBillingDates(registration, catalogName);
      await verifyCardDialogLayouts(page, registration, testInfo, "nested-card-registration");

      // Cancelling the nested dialog must retain the original entry and restore its trigger focus.
      await page.keyboard.press("Escape");
      await expect(registration).toHaveCount(0);
      await expect(entryDialog).toBeVisible();
      await expect(entryDialog.getByLabel("등록 카드", { exact: true })).toBeFocused();
      await expect(entryDialog.getByLabel("항목명", { exact: true })).toHaveValue(title);
      await entryDialog.getByLabel("등록 카드", { exact: true }).click();
      await page.getByRole("option", { name: catalogName, exact: true }).click();
      await expectBlankBillingDates(registration, catalogName);
      await registration.getByLabel("카드명", { exact: true }).fill(alias);
      await registration.getByLabel("청구 마감일", { exact: true }).fill("20");
      await registration.getByLabel("결제일", { exact: true }).fill("14");
      const creation = page.waitForResponse((response) => (
        new URL(response.url()).pathname === "/api/v1/ledger/credit-cards" &&
        response.request().method() === "POST"
      ));
      await registration.getByRole("button", { name: "등록", exact: true }).click();
      const response = await creation;
      const payload = await response.json() as { creditCard?: RegisteredCard };
      createdCardId = payload.creditCard?.id;
      expect(response.status()).toBe(201);
      expect(payload.creditCard).toMatchObject({
        name: alias, catalogCardId: catalogId(catalogName), statementClosingDay: 20, paymentDay: 14,
      });
      card = payload.creditCard;
      await expect(registration).toHaveCount(0);
      await expect(entryDialog.getByLabel("등록 카드", { exact: true })).toBeFocused();
    }

    expect(card).toBeDefined();
    const savedCard = card!;
    await expect(entryDialog.getByLabel("등록 카드", { exact: true })).toHaveText(savedCard.name);
    await expect(entryDialog.getByLabel("항목명", { exact: true })).toHaveValue(title);
    await expect(entryDialog.getByLabel("금액", { exact: true })).toHaveValue("12,345");
    await expect(entryDialog.getByLabel("메모", { exact: true })).toHaveValue(memo);
    await expect(entryDialog.getByText(billingText(savedCard), { exact: true })).toBeVisible();
    expect(entryRequests).toHaveLength(0);

    const creation = page.waitForResponse((response) => (
      new URL(response.url()).pathname === "/api/v1/ledger" && response.request().method() === "POST"
    ));
    await entryDialog.getByRole("button", { name: "저장", exact: true }).click();
    const response = await creation;
    const payload = await response.json() as { entry?: { id: string } };
    entryId = payload.entry?.id;
    expect(response.status()).toBe(201);
    expect(entryId).toBeTruthy();
    expect(entryRequests).toEqual([expect.objectContaining({
      title, amount: 12345, memo, account: savedCard.name,
      creditCardId: savedCard.id, cardPaymentDay: null,
    })]);
    await expect(entryDialog).toHaveCount(0);

    for (const consumer of [
      { route: "/ledger/recurring", link: "고정 항목", trigger: "고정 항목", dialog: "고정 항목 추가", paymentLabel: null },
      { route: "/ledger/loans", link: "대출", trigger: "대출 등록", dialog: "대출 등록", paymentLabel: "결제수단" },
      { route: "/ledger/cashflow", link: "가용현금", trigger: "예정 항목", dialog: "예정 항목 추가", paymentLabel: "수단" },
    ]) {
      await test.step(consumer.route, async () => {
        await page.getByRole("navigation", { name: "가계부 메뉴" })
          .getByRole("link", { name: consumer.link, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${consumer.route}$`));
        await page.getByRole("button", { name: consumer.trigger, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: consumer.dialog, exact: true });
        if (consumer.paymentLabel) {
          await dialog.getByLabel(consumer.paymentLabel, { exact: true }).click();
          await page.getByRole("option", { name: "신용카드", exact: true }).click();
        }
        await dialog.getByLabel("등록 카드", { exact: true }).click();
        await expect(page.getByRole("option", { name: savedCard.name, exact: true })).toHaveCount(1);
        if (savedCard.name !== catalogName) {
          await expect(page.getByRole("option", { name: catalogName, exact: true })).toHaveCount(0);
        }
        await page.getByRole("option", { name: savedCard.name, exact: true }).click();
        await expect(page.getByRole("dialog", { name: "신용카드 등록", exact: true })).toHaveCount(0);
        await expect(dialog.getByLabel("등록 카드", { exact: true })).toHaveText(savedCard.name);
        await expect(dialog.getByText(billingText(savedCard), { exact: true })).toBeVisible();
        await expect(dialog.getByLabel("카드 결제일", { exact: true })).toHaveCount(0);
        await dialog.getByRole("button", { name: "Close", exact: true }).click();
      });
    }

    await page.getByRole("navigation", { name: "가계부 메뉴" })
      .getByRole("link", { name: "원장·분석", exact: true }).click();
    await expect(page).toHaveURL(/\/ledger$/);
    await page.reload();
    const ledgerResponse = await page.request.get("/api/v1/ledger");
    expect(ledgerResponse.status()).toBe(200);
    const ledger = await ledgerResponse.json() as {
      state: { entries: Array<{ id: string; creditCardId?: string | null }> };
    };
    expect(ledger.state.entries.find((entry) => entry.id === entryId))
      .toMatchObject({ creditCardId: savedCard.id });
    await page.getByRole("button", { name: `${title} 수정 화면 열기`, exact: true }).click();
    const editDialog = page.getByRole("dialog", { name: "원장 항목 수정", exact: true });
    await expect(editDialog.getByLabel("등록 카드", { exact: true })).toHaveText(savedCard.name);
    await expect(editDialog.getByLabel("메모", { exact: true })).toHaveValue(memo);
    await editDialog.getByRole("button", { name: "Close", exact: true }).click();

    const currentCards = await readCards(page);
    expect(findCard(currentCards, catalogName)).toEqual(savedCard);
    expect(currentCards).toHaveLength(initialCards.length + (createdCardId ? 1 : 0));
  } finally {
    if (!entryId) {
      const response = await page.request.get("/api/v1/ledger");
      if (response.ok()) {
        const payload = await response.json() as { state: { entries: Array<{ id: string; title: string }> } };
        entryId = payload.state.entries.find((entry) => entry.title === title)?.id;
      }
    }
    if (entryId) expect((await page.request.delete(`/api/v1/ledger/${entryId}`)).status()).toBe(200);
    if (createdCardId) {
      expect((await page.request.delete(`/api/v1/ledger/credit-cards/${createdCardId}`)).status()).toBe(200);
    }
  }
});

test("registers cards from the benefit guide and changes the same card through its edit action", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "The guide persistence flow only needs one browser project.");
  test.setTimeout(60_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const initialCards = await readCards(page);
  const catalogName = chooseCatalogName(initialCards, testInfo);
  let card = findCard(initialCards, catalogName);
  let createdCardId: string | undefined;
  const initialAlias = `E2E_가이드 카드_${Date.now()}`;
  const editedAlias = `${initialAlias}_수정`;

  try {
    await page.goto("/ledger/cards");
    const guideCard = page.locator('[data-slot="card"]').filter({
      has: page.getByRole("heading", { name: catalogName, exact: true }),
    });
    if (!card) {
      await guideCard.getByRole("button", { name: `${catalogName} 결제수단으로 등록`, exact: true }).click();
      const registration = page.getByRole("dialog", { name: "신용카드 등록", exact: true });
      await expectBlankBillingDates(registration, catalogName);
      await registration.getByLabel("카드명", { exact: true }).fill(initialAlias);
      await registration.getByLabel("청구 마감일", { exact: true }).fill("20");
      await registration.getByLabel("결제일", { exact: true }).fill("14");
      const creation = page.waitForResponse((response) => (
        new URL(response.url()).pathname === "/api/v1/ledger/credit-cards" &&
        response.request().method() === "POST"
      ));
      await registration.getByRole("button", { name: "등록", exact: true }).click();
      const response = await creation;
      const payload = await response.json() as { creditCard?: RegisteredCard };
      createdCardId = payload.creditCard?.id;
      expect(response.status()).toBe(201);
      expect(createdCardId).toBeTruthy();
      expect(payload.creditCard).toMatchObject({ name: initialAlias, catalogCardId: catalogId(catalogName) });
      card = payload.creditCard;
      await expect(registration).toHaveCount(0);
    }

    expect(card).toBeDefined();
    const savedCard = card!;
    await page.reload();
    await expect(guideCard.getByText("등록됨", { exact: true })).toBeVisible();
    await expect(guideCard.getByRole("button", { name: `${catalogName} 결제수단으로 등록`, exact: true }))
      .toHaveCount(0);
    await guideCard.getByRole("button", { name: `${catalogName} 결제 정보 수정`, exact: true }).click();
    const editDialog = page.getByRole("dialog", { name: "신용카드 수정", exact: true });
    await expect(editDialog.getByLabel("카드명", { exact: true })).toHaveValue(savedCard.name);
    await expect(editDialog.getByLabel("청구 마감일", { exact: true })).toHaveValue(String(savedCard.statementClosingDay));
    await expect(editDialog.getByLabel("결제일", { exact: true })).toHaveValue(String(savedCard.paymentDay));

    if (createdCardId) {
      await editDialog.getByLabel("카드명", { exact: true }).fill(editedAlias);
      await editDialog.getByLabel("결제일", { exact: true }).fill("15");
      const update = page.waitForResponse((response) => (
        new URL(response.url()).pathname === `/api/v1/ledger/credit-cards/${createdCardId}` &&
        response.request().method() === "PATCH"
      ));
      await editDialog.getByRole("button", { name: "수정", exact: true }).click();
      const response = await update;
      expect(response.status()).toBe(200);
      expect((await response.json()).creditCard).toMatchObject({
        id: createdCardId, name: editedAlias, catalogCardId: catalogId(catalogName),
      });
      await expect(editDialog).toHaveCount(0);
      await page.reload();
      await expect(guideCard.getByText("매월 20일 청구 마감 · 15일 결제", { exact: true })).toBeVisible();
      await expect(guideCard.getByRole("button", { name: `${catalogName} 결제수단으로 등록`, exact: true }))
        .toHaveCount(0);
      await expect(guideCard.getByRole("button", { name: `${catalogName} 결제 정보 수정`, exact: true }))
        .toBeVisible();
    } else {
      // A populated local test database may already own all five cards. Never edit its billing data.
      await verifyCardDialogLayouts(page, editDialog, testInfo, "existing-card-edit");
      await editDialog.getByRole("button", { name: "Close", exact: true }).click();
    }

    const currentCards = await readCards(page);
    expect(currentCards).toHaveLength(initialCards.length + (createdCardId ? 1 : 0));
    expect(findCard(currentCards, catalogName))
      .toEqual({
        ...savedCard,
        name: createdCardId ? editedAlias : savedCard.name,
        paymentDay: createdCardId ? 15 : savedCard.paymentDay,
      });
    expect(pageErrors).toEqual([]);
  } finally {
    if (createdCardId) {
      expect((await page.request.delete(`/api/v1/ledger/credit-cards/${createdCardId}`)).status()).toBe(200);
    }
  }
});

async function readCards(page: Page): Promise<RegisteredCard[]> {
  const response = await page.request.get("/api/v1/ledger/credit-cards");
  expect(response.status()).toBe(200);
  const payload = await response.json() as { creditCards: RegisteredCard[] };
  return payload.creditCards;
}

function normalizedName(name: string) {
  return name.trim().toLowerCase();
}

function findCard(cards: RegisteredCard[], name: string) {
  return cards.find((card) => card.catalogCardId === catalogId(name)) ??
    cards.find((card) => !card.catalogCardId && normalizedName(card.name) === normalizedName(name));
}

function catalogId(name: string) {
  return CREDIT_CARD_CATALOG.find((card) => card.name === name)!.id;
}

function chooseCatalogName(cards: RegisteredCard[], testInfo: TestInfo) {
  const unregisteredName = catalogNames.find((name) => !findCard(cards, name));
  if (unregisteredName) return unregisteredName;
  testInfo.annotations.push({
    type: "existing-catalog",
    description: "All five cards already exist; verify their selection/edit identity without changing pre-existing billing data. A fresh synthetic CI account covers first registration.",
  });
  return catalogNames[0];
}

function billingText(card: RegisteredCard) {
  return `매월 ${card.statementClosingDay}일 청구 마감 · ${card.paymentDay}일 결제`;
}

async function expectBlankBillingDates(dialog: Locator, name: string) {
  await expect(dialog.getByLabel("카드명", { exact: true })).toHaveValue(name);
  await expect(dialog.getByLabel("카드명", { exact: true })).toBeFocused();
  for (const label of ["청구 마감일", "결제일"]) {
    await expect(dialog.getByLabel(label, { exact: true })).toHaveValue("");
    await expect(dialog.getByLabel(label, { exact: true })).toHaveAttribute("required", "");
  }
}

async function verifyCardDialogLayouts(page: Page, dialog: Locator, testInfo: TestInfo, screenshotPrefix: string) {
  for (const viewport of foldViewports) {
    await page.setViewportSize(viewport);
    for (const label of ["카드명", "청구 마감일", "결제일"]) {
      await expect(dialog.getByText(label, { exact: true })).toBeVisible();
      await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
      await expect(dialog.getByLabel(label, { exact: true })).toBeEnabled();
    }
    await dialog.getByLabel("청구 마감일", { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(dialog.getByLabel("결제일", { exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByLabel("청구 마감일", { exact: true })).toBeFocused();
    // Responsive controls transition their size after a viewport change.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    for (const button of await dialog.getByRole("button").all()) {
      await expect(button).toBeVisible();
      await expect(button).toBeEnabled();
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    }
    await page.screenshot({ path: testInfo.outputPath(`${screenshotPrefix}-${viewport.width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}
