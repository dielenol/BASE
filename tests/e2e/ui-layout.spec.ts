import { devices, expect, test, type Locator, type Page } from "@playwright/test";

const ledgerUrl = "/ledger?month=2030-06&periodStart=2030-05-14&periodEnd=2030-06-13";

test("keeps ledger values, filters and header actions inside their containers at layout breakpoints", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit web viewport coverage");
  test.setTimeout(90_000);
  const ids: string[] = [];
  const title = `UI_LAYOUT_${Date.now()}`;
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  const main = page.getByRole("main");
  try {
    for (const [kind, amount] of [["income", 3_219_614], ["expense", 4_427_568]] as const) {
      const response = await page.request.post("/api/v1/ledger", {
        data: { title: `${title}_${kind}`, kind, amount, date: "2030-05-20", cadence: "variable", category: "개인 생활비", repeat: "none", account: "UI 테스트", settled: true, paymentMethod: "bank-account", aggregationStatus: "included", source: "manual" },
      });
      expect(response.status()).toBe(201);
      ids.push((await response.json()).entry.id);
    }
    await page.goto(ledgerUrl);
    for (const width of [344, 639, 640, 768, 1024, 1280, 1440]) {
      await test.step(`${width}px web viewport`, async () => {
        await page.setViewportSize({ width, height: 1000 });
        await expect(main.getByRole("button", { name: "선택 기간 흐름 거래 보기" })).toContainText("-₩1,207,954");
        await expectContentToFit(main.getByRole("button", { name: /^선택 기간 .* 거래 보기$/ }));
        await expectHeaderToFit(page);
        await expectContentToFit(main.locator("[data-ledger-metric]"));
        await expectContentToFit(main.getByRole("combobox", { name: /^원장 (구분|카테고리|집계 상태)$/ }));
        await expectContentToFit(main.locator("[data-ledger-row]"));
        await expectNoPageOverflow(page);
        if (width === 344 || width === 768 || width === 1440) {
          await page.screenshot({ path: testInfo.outputPath(`ledger-${width}.png`), fullPage: true });
        }
      });
    }
    const periodExpense = main.getByRole("button", { name: "선택 기간 지출 거래 보기" });
    await periodExpense.focus();
    await expect(periodExpense).toBeFocused();
    await periodExpense.press("Enter");
    await expect(main.locator("#ledger-transactions")).toHaveText("선택 기간 원장");
    await expect(main.getByRole("combobox", { name: "원장 구분" })).toHaveText("지출");
    await expect(main.getByRole("button", { name: `${title}_expense 수정 화면 열기` })).toBeVisible();
    await expect(main.getByRole("button", { name: `${title}_income 수정 화면 열기` })).toHaveCount(0);
    await main.getByRole("combobox", { name: "원장 구분" }).click();
    await page.getByRole("option", { name: "수입", exact: true }).click();
    await expect(main.getByRole("button", { name: `${title}_income 수정 화면 열기` })).toBeVisible();
  } finally {
    for (const id of ids) await page.request.delete(`/api/v1/ledger/${id}`);
  }
});

test("keeps shared controls usable on Galaxy Fold cover and main displays", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Galaxy device contexts");
  test.setTimeout(120_000);
  const storageState = await page.context().storageState();
  for (const [profile, device] of [["cover", devices["Galaxy Z Fold 7 Cover"]], ["main", devices["Galaxy Z Fold 7"]]] as const) {
    const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
    try {
      const devicePage = await context.newPage();
      const deviceMain = devicePage.getByRole("main");
      const errors: string[] = [];
      devicePage.on("pageerror", (error) => errors.push(error.message));
      await devicePage.goto(ledgerUrl);
      await expectHeaderToFit(devicePage);
      await expectContentToFit(deviceMain.getByRole("button", { name: /^선택 기간 .* 거래 보기$/ }));
      await expectTouchTarget(deviceMain.getByRole("button", { name: "기간 시작", exact: true }));
      await expectTouchTarget(deviceMain.getByRole("combobox", { name: "원장 구분" }));
      await expectTouchTarget(deviceMain.getByRole("textbox", { name: "검색", exact: true }));
      await expectTouchTarget(deviceMain.getByRole("navigation", { name: "가계부 메뉴" }).getByRole("link"));
      await deviceMain.getByRole("button", { name: "기간 시작", exact: true }).click();
      const calendar = devicePage.locator("[data-date-picker-calendar]");
      await expect(calendar).toBeVisible();
      await expectContentToFit(calendar);
      const days = calendar.locator("[data-calendar-date]");
      await expectTouchTarget(days);
      await expectCalendarDaysSeparated(days);
      await devicePage.screenshot({ path: testInfo.outputPath(`date-picker-${profile}.png`) });
      if (profile === "cover") {
        // The same touch UI must reflow at the minimum supported web width.
        await devicePage.setViewportSize({ width: 320, height: device.viewport.height });
        await expectTouchTarget(days);
        await expectContentToFit(calendar);
        await expectCalendarDaysSeparated(days);
        await expectNoPageOverflow(devicePage);
        await devicePage.setViewportSize(device.viewport);
      }
      await devicePage.keyboard.press("Escape");
      await expect(calendar).toBeHidden();
      await expectNoPageOverflow(devicePage);

      await devicePage.goto("/tasks?view=all");
      await expectHeaderToFit(devicePage);
      await expectTouchTarget(deviceMain.locator("[data-task-view-tabs]").getByRole("link"));
      await deviceMain.getByRole("button", { name: "할 일 사용법" }).click();
      const guide = devicePage.getByRole("dialog");
      await expectTouchTarget(guide.getByRole("tab"));
      await expectContentToFit(guide.getByRole("tablist"));
      await guide.getByRole("button", { name: "사용법 닫기" }).click();
      await expect(guide).toBeHidden();
      await expectNoPageOverflow(devicePage);
      await expectTouchTarget(devicePage.getByRole("link", { name: "BASE 홈" }));
      await expectTouchTarget(devicePage.getByRole("button", { name: "전체 검색", exact: true }));

      await devicePage.goto("/projects");
      await expectHeaderToFit(devicePage);
      const projectFilters = deviceMain.locator("[data-slot=filter-panel]");
      await expect(projectFilters).toBeVisible();
      await expectContentToFit(projectFilters);
      await expectTouchTarget(projectFilters.getByRole("textbox", { name: "프로젝트 검색" }));
      await expectTouchTarget(projectFilters.getByRole("combobox"));
      await expectNoPageOverflow(devicePage);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test("keeps review step descriptions and page actions readable across the workspace", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Shared desktop component coverage");
  test.setTimeout(90_000);
  const main = page.getByRole("main");
  for (const width of [768, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of ["/today", "/inbox", "/tasks", "/projects", "/calendar", "/ledger/cards", "/ledger/cashflow", "/knowledge", "/games", "/tools", "/review", "/settings", "/learning"]) {
      await page.goto(route);
      await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
      // Learning has its own route heading; the app pages share PageHeader.
      if (await main.locator("[data-page-header-content]").count()) await expectHeaderToFit(page);
      await expectNoPageOverflow(page);
      if (route === "/review" && width === 1280) {
        const steps = main.locator("[data-review-step-button]:visible");
        expect(await steps.count()).toBeGreaterThan(0);
        await expectContentToFit(steps);
        await steps.first().focus();
        await expect(steps.first()).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath("review-desktop.png"), fullPage: true });
      }
    }
  }
});

test("draws one frame per level instead of boxes inside cards", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Frame nesting does not depend on the viewport");
  test.setTimeout(90_000);
  const main = page.getByRole("main");
  // Include the connection warning even when the developer's Toolbox is running.
  await page.route("http://127.0.0.1:8000/api/health", (route) => route.abort("connectionfailed"));
  for (const route of ["/today", "/inbox", "/tasks?view=all", "/projects", "/calendar?view=month", "/ledger", "/ledger/cards", "/ledger/cashflow", "/review", "/settings", "/tools"]) {
    await page.goto(route);
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    if (route === "/tools") {
      await expect(main.getByRole("alert")).toContainText("로컬 Toolbox에 연결하지 못했습니다");
    }
    if (route === "/settings") {
      // Cover both a populated connection row and the one-time token panel
      // without issuing or recording a real credential in this layout check.
      await page.route("**/api/v1/agent/integrations", async (request) => {
        if (request.request().method() !== "POST") { await request.continue(); return; }
        await request.fulfill({ status: 201, json: {
          integration: { id: "layout-integration", name: "레이아웃 검증 연결", scopes: ["read"], createdAt: "2026-10-18T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null, lastUsedAt: null },
          token: "display-only-layout-not-a-credential",
        } });
      });
      await main.locator("#settings-agent").getByRole("button", { name: "읽기 전용 토큰 발급" }).click();
      await expect(main.locator("#settings-agent code")).toHaveText("display-only-layout-not-a-credential");
      await expect(main.getByRole("button", { name: "레이아웃 검증 연결 토큰 폐기" })).toBeVisible();
    }
    // Client-loaded sections (the notification settings, streamed Today cards) must be on screen before the scan.
    await expect(main.locator(".animate-spin, [data-slot=skeleton]")).toHaveCount(0);
    const { frames, nested } = await findNestedFrames(page);
    expect(frames, `${route} should still show its page-level cards`).toBeGreaterThan(0);
    expect(nested, route).toEqual([]);
    if (route === "/tools") {
      await page.screenshot({ path: testInfo.outputPath("toolbox-offline.png"), fullPage: true });
    }
  }
});

async function expectNoPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function expectTouchTarget(locator: Locator) {
  expect(await locator.count()).toBeGreaterThan(0);
  // Popovers scale in; measure their settled hit targets, not an animation frame.
  await expect.poll(() => locator.evaluateAll((elements) => {
    // Radix's 1/3px placement can measure a 44px box as 43.9999847px.
    const geometryEpsilon = 0.001;
    return elements.map((element) => {
      const { width, height } = element.getBoundingClientRect();
      return { label: element.getAttribute("aria-label") ?? element.textContent, width, height };
    }).filter(({ width, height }) => width + geometryEpsilon < 44 || height + geometryEpsilon < 44);
  })).toEqual([]);
}

async function expectCalendarDaysSeparated(days: Locator) {
  await expect.poll(() => days.evaluateAll((elements) => elements.every((element, index, row) => (
    index % 7 === 0 || row[index - 1].getBoundingClientRect().right <= element.getBoundingClientRect().left + 1
  )))).toBe(true);
}

async function expectContentToFit(locator: Locator) {
  expect(await locator.count()).toBeGreaterThan(0);
  const layouts = await locator.evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    const children = [...element.querySelectorAll("span, p, button")].filter((child) => {
      const style = getComputedStyle(child);
      return style.position !== "absolute" && style.position !== "fixed" && child.getBoundingClientRect().height > 0;
    });
    return {
      text: element.textContent?.slice(0, 80),
      fits: element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1
        && children.every((child) => {
          const rect = child.getBoundingClientRect();
          return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 && rect.left >= box.left - 1 && rect.right <= box.right + 1;
        }),
    };
  }));
  expect(layouts.filter((layout) => !layout.fits)).toEqual([]);
}

/**
 * Counts framed regions (a full border or a 1px ring) in the main area and lists the ones inside another frame.
 * Form controls and badges keep their own edges, and a current item may keep its emphasis ring.
 */
function findNestedFrames(page: Page) {
  return page.getByRole("main").evaluate((main) => {
    const alpha = (color: string) => {
      if (!color || color === "transparent") return 0;
      const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
      if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
      const rgba = color.match(/^rgba\(.*,\s*([\d.]+)\)$/);
      return rgba ? Number(rgba[1]) : 1;
    };
    const hasRing = (shadow: string) => shadow.split(/,(?![^(]*\))/).some((part) => {
      const color = part.match(/^\s*((?:rgba?|oklab|oklch|lab|lch|color)\([^)]*\)|#\w+)/)?.[1] ?? "";
      const [x, y, blur, spread] = part.replace(color, "").replace("inset", "").trim().split(/\s+/).map(parseFloat);
      return x === 0 && y === 0 && blur === 0 && spread > 0 && alpha(color) >= 0.03;
    });
    const isFramed = (element: Element) => {
      const box = element.getBoundingClientRect();
      if (box.width < 80 || box.height < 28) return false;
      const style = getComputedStyle(element);
      const bordered = (["Top", "Right", "Bottom", "Left"] as const).every((side) => (
        parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) >= 0.5
        && !["none", "hidden"].includes(style.getPropertyValue(`border-${side.toLowerCase()}-style`))
        && alpha(style.getPropertyValue(`border-${side.toLowerCase()}-color`)) >= 0.03
      ));
      return bordered || hasRing(style.boxShadow);
    };
    const exempt = "input, textarea, select, kbd, img, svg, [role=combobox], [role=switch], [role=checkbox], [data-slot=badge], [data-slot=input-group]";
    // Buttons and links keep their outline; only card-sized ones count as frames.
    const inSmallControl = (element: Element) => {
      const control = element.closest("button, a");
      return Boolean(control && control.getBoundingClientRect().height < 64);
    };
    const frames = [...main.querySelectorAll("*")].filter((element) => (
      !element.closest(exempt) && !element.hasAttribute("aria-current") && !inSmallControl(element) && isFramed(element)
    ));
    return {
      frames: frames.length,
      nested: frames.filter((element) => frames.some((other) => other !== element && other.contains(element)))
        .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 80)} «${element.textContent?.trim().slice(0, 30)}»`),
    };
  });
}

async function expectHeaderToFit(page: Page) {
  const header = page.getByRole("main").locator("header:has([data-page-header-content])");
  await expect(header).toBeVisible();
  const fits = await header.evaluate((element) => {
    const content = element.querySelector("[data-page-header-content]")!.getBoundingClientRect();
    const actions = element.querySelector("[data-page-header-actions]")?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return content.width >= Math.min(300, box.width) && (!actions || (
      actions.left >= box.left - 1 && actions.right <= box.right + 1
      && (content.right <= actions.left + 1 || content.bottom <= actions.top + 1)
    ));
  });
  expect(fits).toBe(true);
}
