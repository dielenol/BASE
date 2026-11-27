import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { name: "desktop", width: 1440, height: 1000, scrollsCalendar: false },
  { name: "Galaxy Z Fold cover", width: 344, height: 882, scrollsCalendar: true },
  { name: "Galaxy Z Fold main", width: 768, height: 884, scrollsCalendar: true },
] as const;

test("explains available-cash options on hover, keyboard focus and touch", async ({ page }, testInfo) => {
  const touch = testInfo.project.use.hasTouch === true;
  const sizes = viewports.filter((viewport) => touch === (viewport.name !== "desktop"));
  const hint = page.getByRole("button", { name: "카드 사용분 도움말" });
  const option = page.getByRole("checkbox", { name: "카드 사용분", exact: true });
  const tooltip = page.locator('[data-slot="tooltip-content"]');
  const description = /카드 결제일에 보유현금이 줄어듭니다/;

  for (const { width, height } of sizes) {
    await page.setViewportSize({ width, height });
    await page.goto("/ledger/cashflow");
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width, height });
    await expect(option).toBeChecked();
    await hint.evaluate((element) => element.scrollIntoView({ block: "center" }));
    if (touch) await hint.tap();
    else await hint.hover();
    await expect(hint).toHaveAccessibleDescription(description);
    await expect(tooltip).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath(`cashflow-help-${width}.png`), animations: "disabled", scale: "css" });

    if (touch) {
      await hint.tap();
      await expect(tooltip).toHaveCount(0);
      await hint.tap();
      await expect(hint).toHaveAccessibleDescription(description);
      await page.getByText("계산에 넣을 원장 항목", { exact: true }).tap();
    } else {
      await tooltip.hover();
      await expect(tooltip).toBeVisible();
      await page.getByText("계산에 넣을 원장 항목", { exact: true }).hover();
      await expect(tooltip).toHaveCount(0);
      await option.focus();
      await page.keyboard.press("Tab");
      await expect(hint).toBeFocused();
      await expect(hint).toHaveAccessibleDescription(description);
      await page.keyboard.press("Escape");
      await expect(hint).toBeFocused();
    }
    await expect(tooltip).toHaveCount(0);
    await expect(option).toBeChecked();
  }
});

test("keeps the available-cash calendar and header actions readable across responsive layouts", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "One browser covers the explicit viewport matrix.");

  for (const viewport of viewports) {
    await test.step(viewport.name, async () => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/ledger/cashflow");

      await expect(page.getByRole("heading", { name: "가용현금" })).toBeVisible();
      const header = page.locator("header").filter({ has: page.locator("[data-page-guide-trigger]") });
      const headerContent = header.locator("[data-page-header-content]");
      const headerActions = header.locator("[data-page-header-actions]");

      if (viewport.width < 640) {
        const mobileAlignment = await header.evaluate((element) => {
          const content = element.querySelector<HTMLElement>("[data-page-header-content]");
          const actions = element.querySelector<HTMLElement>("[data-page-header-actions]");
          return content && actions
            ? Math.abs(content.getBoundingClientRect().left - actions.getBoundingClientRect().left)
            : Number.POSITIVE_INFINITY;
        });
        expect(mobileAlignment).toBeLessThanOrEqual(1);
      } else {
        await expect(headerContent).toBeVisible();
        await expect(headerActions).toBeVisible();
      }

      const minimumCash = page.locator('[data-summary-metric="최저 보유현금"]');
      await expect(minimumCash.locator(".lucide-trending-up")).toHaveCount(1);
      await expect(minimumCash.locator(".lucide-plus")).toHaveCount(0);

      const ledgerNavigation = page.getByRole("navigation", { name: "가계부 메뉴" });
      await expect(ledgerNavigation.getByRole("link", { name: "고정 항목" })).toBeVisible();
      await expect(ledgerNavigation.getByRole("link", { name: "대출", exact: true })).toBeVisible();
      await expect(ledgerNavigation.getByRole("link", { name: "신용카드" })).toBeVisible();

      const calendar = page.locator("[data-cashflow-calendar-scroll]");
      const firstBalance = calendar.locator("[data-cashflow-calendar-balance]").first();
      await expect(calendar).toBeVisible();
      await expect(firstBalance).toBeVisible();

      const balanceLayouts = await calendar.locator("[data-cashflow-calendar-balance]")
        .evaluateAll((elements) => elements.map((element) => {
          const styles = window.getComputedStyle(element);
          const cell = element.closest<HTMLElement>("[data-cashflow-calendar-cell]");
          return {
            fitsCell: cell
              ? element.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 0.5
              : false,
            fontSize: Number.parseFloat(styles.fontSize),
            textOverflow: styles.textOverflow,
            whiteSpace: styles.whiteSpace,
          };
        }));
      expect(balanceLayouts.length).toBeGreaterThan(0);
      expect(balanceLayouts.every((layout) => (
        layout.fitsCell &&
        layout.fontSize >= 14 &&
        layout.textOverflow === "clip" &&
        layout.whiteSpace === "nowrap"
      ))).toBe(true);

      const calendarScrolls = await calendar.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      );
      expect(calendarScrolls).toBe(viewport.scrollsCalendar);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

test("separates fixed items and loans into independent ledger routes", async ({ page }) => {
  await page.goto("/ledger/recurring");

  await expect(page.getByRole("heading", { name: "고정 항목" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "고정 수입·지출" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "대출 현황" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link", { name: "고정 항목" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("navigation", { name: "가계부 메뉴" })
    .getByRole("link", { name: "대출", exact: true })
    .click();

  await expect(page).toHaveURL(/\/ledger\/loans$/);
  await expect(page.getByRole("heading", { name: "대출", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "대출 현황" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "고정 수입·지출" })).toHaveCount(0);

  await page.getByRole("navigation", { name: "가계부 메뉴" })
    .getByRole("link", { name: "신용카드" })
    .click();
  await expect(page).toHaveURL(/\/ledger\/cards$/);
  await expect(page.getByRole("heading", { name: "신용카드", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "등록 카드" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "보유 카드 혜택 가이드" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Z work Edition2" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "현대카드 ZERO Edition2(할인형)" })).toBeVisible();
  await expect(page.getByRole("link", { name: /공식 혜택 보기/ })).toHaveCount(5);
});

test("uses a registered card billing cycle for fixed items and available cash", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "The persistence flow only needs one browser project.");

  const title = `E2E_CARD_CASHFLOW_${Date.now()}`;
  const cardName = `E2E_CARD_${Date.now()}`;
  const amount = 12_345;
  const today = getSeoulDateKey();
  const occurrenceDate = addDateKeyDays(today, 1);
  const paymentDate = addDateKeyDays(occurrenceDate, 7);
  const statementClosingDay = Number(occurrenceDate.slice(8, 10));
  const paymentDay = Number(paymentDate.slice(8, 10));
  let entryId: string | undefined;
  let creditCardId: string | undefined;

  try {
    await page.goto("/ledger/cards");
    await page.getByRole("button", { name: "카드 등록" }).click();
    const cardDialog = page.getByRole("dialog", { name: "신용카드 등록" });
    await cardDialog.getByLabel("카드명").fill(cardName);
    await cardDialog.getByLabel("청구 마감일").fill(String(statementClosingDay));
    await cardDialog.getByLabel("결제일").fill(String(paymentDay));
    const cardCreationResponsePromise = page.waitForResponse((response) => (
      new URL(response.url()).pathname === "/api/v1/ledger/credit-cards" &&
      response.request().method() === "POST"
    ));
    await cardDialog.getByRole("button", { name: "등록" }).click();
    const cardCreationResponse = await cardCreationResponsePromise;
    const cardCreationPayload = await cardCreationResponse.json() as {
      creditCard?: { id?: string };
    };
    creditCardId = cardCreationPayload.creditCard?.id;
    expect(cardCreationResponse.status()).toBe(201);
    expect(creditCardId).toBeTruthy();
    await expect(page.getByText("신용카드를 등록했습니다.")).toBeVisible();
    const registeredCardRow = page.locator(".divide-y > div")
      .filter({ has: page.getByText(cardName, { exact: true }) });
    await expect(registeredCardRow.getByText(`매월 ${statementClosingDay}일 청구 마감 · ${paymentDay}일 결제`))
      .toBeVisible();

    await page.goto("/ledger/recurring");
    await page.getByRole("button", { name: "고정 항목", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "고정 항목 추가" });
    await dialog.getByLabel("항목명").fill(title);
    await dialog.getByLabel("금액").fill(String(amount));
    await dialog.getByLabel("시작/거래일").click();
    await selectCalendarDate(page, occurrenceDate);
    await dialog.getByLabel("매월 발생일").fill(String(Number(occurrenceDate.slice(8, 10))));
    await dialog.getByLabel("등록 카드").click();
    await page.getByRole("option", { name: cardName }).click();
    await expect(dialog.getByText(`매월 ${statementClosingDay}일 청구 마감 · ${paymentDay}일 결제`))
      .toBeVisible();
    await expect(dialog.getByLabel("카드 결제일")).toHaveCount(0);
    const creationResponsePromise = page.waitForResponse((response) => (
      new URL(response.url()).pathname === "/api/v1/ledger" &&
      response.request().method() === "POST"
    ));
    await dialog.getByRole("button", { name: "저장" }).click();

    const creationResponse = await creationResponsePromise;
    const creationPayload = await creationResponse.json() as { entry?: { id?: string } };
    entryId = creationPayload.entry?.id;
    expect(creationResponse.status()).toBe(201);
    expect(entryId).toBeTruthy();
    await expect(page.getByText("고정 항목을 추가했습니다.")).toBeVisible();
    const ledgerResponse = await page.request.get("/api/v1/ledger");
    expect(ledgerResponse.status()).toBe(200);
    const ledgerPayload = await ledgerResponse.json() as {
      state: { entries: Array<{ id: string; title: string; creditCardId?: string | null; cardPaymentDay?: number | null }> };
    };
    const savedEntry = ledgerPayload.state.entries.find((entry) => entry.title === title);
    expect(savedEntry).toMatchObject({ creditCardId, cardPaymentDay: null });

    await page.reload();
    await expect(page.getByRole("button", { name: `${title} 수정 화면 열기` }))
      .toContainText(`${cardName} · 마감 ${statementClosingDay}일 · 결제 ${paymentDay}일`);

    const protectedDelete = await page.request.delete(
      `/api/v1/ledger/credit-cards/${creditCardId}`,
    );
    expect(protectedDelete.status()).toBe(409);

    await page.getByRole("navigation", { name: "가계부 메뉴" })
      .getByRole("link", { name: "가용현금" })
      .click();
    await page.getByLabel("종료일", { exact: true }).click();
    await selectCalendarDate(page, paymentDate);

    const matchingRows = page.locator("tbody tr").filter({ hasText: title });
    await expect(matchingRows).toHaveCount(2);
    const chargeRow = matchingRows.filter({ hasText: "카드 사용" });
    const paymentRow = matchingRows.filter({ hasText: "카드 결제" });
    await expect(chargeRow).toContainText(occurrenceDate);
    await expect(paymentRow).toContainText(paymentDate);
    await expect(paymentRow).toContainText(cardName);
    await expect(paymentRow).toContainText(`마감 ${statementClosingDay}일`);

    const heldCash = parseCurrency(await chargeRow.locator('[data-cashflow-balance="cash"]').innerText());
    const availableCash = parseCurrency(await chargeRow.locator('[data-cashflow-balance="available"]').innerText());
    expect(heldCash - availableCash).toBeGreaterThanOrEqual(amount);
  } finally {
    if (!entryId) {
      const ledgerResponse = await page.request.get("/api/v1/ledger");
      if (ledgerResponse.ok()) {
        const ledgerPayload = await ledgerResponse.json() as {
          state: { entries: Array<{ id: string; title: string }> };
        };
        entryId = ledgerPayload.state.entries.find((entry) => entry.title === title)?.id;
      }
    }
    if (entryId) {
      const cleanupResponse = await page.request.delete(`/api/v1/ledger/${entryId}`);
      expect(cleanupResponse.status()).toBe(200);
    }
    if (!creditCardId) {
      const cardsResponse = await page.request.get("/api/v1/ledger/credit-cards");
      if (cardsResponse.ok()) {
        const cardsPayload = await cardsResponse.json() as {
          creditCards: Array<{ id: string; name: string }>;
        };
        creditCardId = cardsPayload.creditCards.find((card) => card.name === cardName)?.id;
      }
    }
    if (creditCardId) {
      const cleanupResponse = await page.request.delete(
        `/api/v1/ledger/credit-cards/${creditCardId}`,
      );
      expect(cleanupResponse.status()).toBe(200);
    }
  }
});

test("excludes a whole card statement from available cash and keeps the choice after reload", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "The persistence flow only needs one browser project.");

  const stamp = Date.now();
  const cardName = `E2E_EXCLUDE_CARD_${stamp}`;
  const titles = [`E2E_EXCLUDE_A_${stamp}`, `E2E_EXCLUDE_B_${stamp}`];
  const amounts = [11_000, 22_000];
  const occurrenceDate = addDateKeyDays(getSeoulDateKey(), 1);
  const paymentDate = addDateKeyDays(occurrenceDate, 7);
  const entryIds: string[] = [];
  let creditCardId: string | undefined;
  const isExclusionSave = (method: string) => (response: { url(): string; request(): { method(): string } }) => (
    new URL(response.url()).pathname === "/api/v1/ledger/cashflow-exclusions" && response.request().method() === method
  );
  const openStatementRange = async () => {
    await page.goto("/ledger/cashflow");
    await page.getByLabel("종료일", { exact: true }).click();
    await selectCalendarDate(page, paymentDate);
  };
  const cardPaymentTotal = async () => parseCurrency(
    (await page.locator('[data-summary-metric="카드 결제 예정"]').innerText()).match(/[−-]?₩[\d,]+/)?.[0] ?? "",
  );

  try {
    const cardResponse = await page.request.post("/api/v1/ledger/credit-cards", {
      data: { name: cardName, statementClosingDay: Number(occurrenceDate.slice(8, 10)), paymentDay: Number(paymentDate.slice(8, 10)) },
    });
    expect(cardResponse.status()).toBe(201);
    creditCardId = (await cardResponse.json() as { creditCard: { id: string } }).creditCard.id;
    for (const [index, title] of titles.entries()) {
      const response = await page.request.post("/api/v1/ledger", {
        data: {
          title, amount: amounts[index], kind: "expense", cadence: "variable", category: "기타", date: occurrenceDate,
          repeat: "none", account: cardName, settled: false, paymentMethod: "credit-card", creditCardId,
        },
      });
      expect(response.status()).toBe(201);
      entryIds.push((await response.json() as { entry: { id: string } }).entry.id);
    }

    await openStatementRange();
    const statement = page.locator("[data-cashflow-group]").filter({ hasText: cardName });
    const statementCheckbox = statement.getByRole("checkbox");
    await expect(statement).toContainText(paymentDate);
    await expect(statement).toContainText("2건");
    await expect(statement).toContainText("33,000");
    await expect(statementCheckbox).toBeChecked();
    // The card name has no space to break at; it must wrap instead of running into the amount.
    expect(await statement.locator("td").evaluateAll((cells) => cells.every((cell) => {
      const box = cell.getBoundingClientRect();
      return [...cell.querySelectorAll("p, span:not(.sr-only), button")].every((child) => {
        const rect = child.getBoundingClientRect();
        return rect.width === 0 || (rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5);
      });
    }))).toBe(true);
    // The same statement is offered up front with its billing period, and the kind switch
    // hides ordinary card spending without saving anything.
    const listedStatement = page.locator("[data-cashflow-statement]").filter({ hasText: cardName });
    await expect(listedStatement).toContainText("2건");
    await expect(listedStatement).toContainText("사용분");
    await expect(listedStatement.getByRole("checkbox")).toBeChecked();
    const cardKind = page.getByRole("checkbox", { name: "카드 사용분", exact: true });
    await cardKind.click();
    await expect(statement).toHaveCount(0);
    await cardKind.click();
    await expect(statement).toHaveCount(1);
    const cardHelp = page.getByRole("button", { name: "카드 사용분 도움말", exact: true });
    await cardHelp.hover();
    await expect(cardHelp).toHaveAccessibleDescription(/카드 결제일에 보유현금이 줄어듭니다/);
    await page.keyboard.press("Escape");
    // The statement replaces its two payment lines until it is expanded.
    await expect(page.locator("tbody tr").filter({ hasText: titles[0] })).toHaveCount(1);
    const totalBefore = await cardPaymentTotal();

    const saved = page.waitForResponse(isExclusionSave("PATCH"));
    await statementCheckbox.click();
    expect((await saved).status()).toBe(200);
    await expect(statementCheckbox).not.toBeChecked();
    await expect(statement).toContainText("제외 2건");
    await expect.poll(cardPaymentTotal).toBe(totalBefore - 33_000);
    await expect(page.locator("[data-cashflow-exclusion-summary]")).toContainText("계산에서 제외했습니다");
    await expect(page.locator("tbody tr[data-cashflow-excluded]").filter({ hasText: titles[0] })).toHaveCount(1);

    await openStatementRange();
    await expect(statementCheckbox).not.toBeChecked();
    await expect.poll(cardPaymentTotal).toBe(totalBefore - 33_000);
    const ledgerResponse = await page.request.get("/api/v1/ledger");
    const ledger = await ledgerResponse.json() as { state: { entries: Array<{ id: string; aggregationStatus?: string | null }> } };
    expect(ledger.state.entries.filter((entry) => entryIds.includes(entry.id)).map((entry) => entry.aggregationStatus))
      .toEqual(["included", "included"]);

    await page.getByRole("button", { name: `${paymentDate} ${cardName} 결제 내역` }).click();
    const firstPayment = page.locator("tbody tr[data-cashflow-row]").filter({ hasText: titles[0] }).filter({ hasText: "카드 결제" });
    await expect(firstPayment).toContainText("계산 제외");
    const included = page.waitForResponse(isExclusionSave("PATCH"));
    await firstPayment.getByRole("checkbox").click();
    expect((await included).status()).toBe(200);
    await expect(statementCheckbox).toHaveAttribute("aria-checked", "mixed");
    await expect.poll(cardPaymentTotal).toBe(totalBefore - 22_000);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Galaxy Z Fold cover and main screens: the banner wraps and the table scrolls on its own.
    const exclusionSummary = page.locator("[data-cashflow-exclusion-summary]");
    for (const viewport of [{ width: 344, height: 882 }, { width: 768, height: 884 }]) {
      await page.setViewportSize(viewport);
      await expect.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
      await expect(exclusionSummary.getByRole("button", { name: "제외 초기화" })).toBeVisible();
      expect(await exclusionSummary.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const button = element.querySelector("button")!.getBoundingClientRect();
        return button.left >= box.left - 0.5 && button.right <= box.right + 0.5 && button.bottom <= box.bottom + 0.5;
      })).toBe(true);
      // The card name has no space to break at; in the statement list it must wrap, not be cut off.
      expect(await listedStatement.evaluate((element) => {
        const box = element.closest("[data-cashflow-card-statements]")!.getBoundingClientRect();
        return [...element.querySelectorAll("span")].every((child) => {
          const rect = child.getBoundingClientRect();
          return rect.width === 0 || (rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5);
        });
      })).toBe(true);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const statementHelp = page.getByRole("button", { name: "카드 결제분 도움말", exact: true });
      await statementHelp.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await statementHelp.hover();
      await expect(statementHelp).toHaveAccessibleDescription(/계산표에서 결제분을 펼치세요/);
      await expect(page.locator('[data-slot="tooltip-content"]')).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath(`statement-help-${viewport.width}.png`), scale: "css", animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(statementCheckbox).toHaveAttribute("aria-checked", "mixed");
    }
  } finally {
    if (entryIds.length > 0) {
      await page.request.patch("/api/v1/ledger/cashflow-exclusions", {
        data: { add: [], remove: entryIds.map((id) => `ledger-${id}-${occurrenceDate}`) },
      });
    }
    for (const id of entryIds) expect((await page.request.delete(`/api/v1/ledger/${id}`)).status()).toBe(200);
    if (creditCardId) expect((await page.request.delete(`/api/v1/ledger/credit-cards/${creditCardId}`)).status()).toBe(200);
  }
});

async function selectCalendarDate(page: Page, dateKey: string) {
  const [year, month] = dateKey.split("-").map(Number);
  const calendar = page.getByRole("dialog", { name: "날짜 선택 달력" });
  await calendar.getByRole("combobox", { name: "연도 선택" }).click();
  await page.getByRole("option", { name: `${year}년`, exact: true }).click();
  await calendar.getByRole("combobox", { name: "월 선택" }).click();
  await page.getByRole("option", { name: `${month}월`, exact: true }).click();
  await calendar.locator(`[data-calendar-date="${dateKey}"]`).click();
}

function getSeoulDateKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

function addDateKeyDays(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function parseCurrency(value: string) {
  const amount = Number(value.replace(/[^\d-]/g, ""));
  return value.includes("−") ? -amount : amount;
}
