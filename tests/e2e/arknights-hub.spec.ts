import { devices, expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";

import type { ArknightsCatalog } from "../../src/modules/arknights/catalog-types";
import { createEmptyArknightsAccount, createEmptyOperatorProgress, type ArknightsAccount, type ArknightsAccountState } from "../../src/modules/arknights/state";
import { createEmptyGameRecord, GAME_PROFILES } from "../../src/modules/game-hub/catalog";
import type { GameRecord } from "../../src/modules/game-hub/types";

const accountUrl = "/api/v1/arknights/account";
const workspaceUrl = "/games/workspaces/arknights";
const notesUrl = "/api/v1/game-workspaces/arknights/records";
const ARKNIGHTS_CATALOG = JSON.parse(readFileSync(new URL("../../src/modules/arknights/data/catalog.json", import.meta.url), "utf8")) as ArknightsCatalog;
const exusiai = ARKNIGHTS_CATALOG.operators.find((operator) => operator.englishName === "Exusiai")!;
const hub = (page: Page) => page.locator("[data-arknights-hub]");
const tabs = (page: Page) => hub(page).getByRole("tablist", { name: "명일방주 작업 공간" });
const currentPanel = (page: Page) => hub(page).getByRole("tabpanel").first();

test.use({ actionTimeout: 15_000 });

async function readAccount(request: APIRequestContext) {
  const response = await request.get(accountUrl);
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { account: ArknightsAccount }).account;
}

async function writeAccount(request: APIRequestContext, state: ArknightsAccountState, expectedUpdatedAt: string | null) {
  const response = await request.put(accountUrl, { data: { state, expectedUpdatedAt } });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { account: ArknightsAccount }).account;
}

async function restoreAccount(request: APIRequestContext, snapshot: ArknightsAccount) {
  // Restore the original data against the latest server revision, never a stale write token.
  const latest = await readAccount(request);
  await writeAccount(request, snapshot.state, latest.updatedAt);
}

async function saveThroughUi(page: Page) {
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname === accountUrl && response.request().method() === "PUT");
  await hub(page).getByRole("button", { name: "변경사항 저장", exact: true }).click();
  const response = await saved;
  expect(response.ok(), await response.text()).toBe(true);
  await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
  return ((await response.json()) as { account: ArknightsAccount }).account;
}

async function openTab(page: Page, name: string) {
  const tab = tabs(page).getByRole("tab", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(currentPanel(page)).toBeVisible();
}

async function openExusiai(page: Page) {
  await openTab(page, "오퍼레이터");
  await currentPanel(page).getByRole("textbox", { name: "오퍼레이터 검색" }).fill("Exusiai");
  await currentPanel(page).getByRole("button", { name: /^엑시아 상세/ }).click();
  return page.getByRole("dialog", { name: "엑시아", exact: true });
}

async function closeDialog(dialog: Locator) {
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function assertLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const result = await tabs(page).getByRole("tab").evaluateAll((elements) => {
    const rects = elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const parent = element.parentElement!.getBoundingClientRect();
      const label = element.querySelector("span")!.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, contained: rect.left >= parent.left - 1 && rect.right <= parent.right + 1 && rect.top >= parent.top - 1 && rect.bottom <= parent.bottom + 1 && label.left >= rect.left - 1 && label.right <= rect.right + 1 && label.top >= rect.top - 1 && label.bottom <= rect.bottom + 1 };
    });
    return { contained: rects.every((rect) => rect.contained), overlap: rects.some((a, index) => rects.slice(index + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)) };
  });
  expect(result).toEqual({ contained: true, overlap: false });
  await expect.poll(() => currentPanel(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
}

async function assertDialogFits(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const dialog = page.getByRole("dialog");
  const images = (await dialog.count()) ? dialog.locator("img") : page.locator("img");
  await expect.poll(() => images.evaluateAll((nodes) => nodes.filter((image) => {
    const box = image.getBoundingClientRect();
    let top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
    let left = Math.max(0, box.left), right = Math.min(innerWidth, box.right);
    for (let parent = image.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const rect = parent.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom); }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { left = Math.max(left, rect.left); right = Math.min(right, rect.right); }
    }
    return bottom > top && right > left;
  }).filter((element) => { const image = element as HTMLImageElement; return !image.complete || !image.naturalWidth; }).map((image) => image.getAttribute("src"))), { timeout: 15_000 }).toEqual([]);
  const path = testInfo.outputPath(`${name}.png`);
  // Keep touch emulation intact: device evidence is always one actual viewport.
  await page.screenshot({ path, fullPage: false });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test("starts with usable tools without requiring a roster or importing personal data", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit web and Galaxy Fold contexts run once");
  test.setTimeout(120_000);
  const original = await readAccount(request);
  try {
    await writeAccount(request, createEmptyArknightsAccount(), original.updatedAt);
    await page.goto(workspaceUrl);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-479", options: { viewport: { width: 479, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-480", options: { viewport: { width: 480, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-639", options: { viewport: { width: 639, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-640", options: { viewport: { width: 640, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        let personalWrites = 0;
        view.on("request", (entry) => { if (new URL(entry.url()).pathname === accountUrl && entry.method() === "PUT") personalWrites += 1; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        await expect(hub(view).getByRole("heading", { level: 1, name: "명일방주", exact: true })).toBeVisible();
        await expect(tabs(view).getByRole("tab")).toHaveText(["오늘", "오퍼레이터", "티어표", "육성·파밍", "미래시", "공략노트"]);
        await expect(currentPanel(view).getByRole("button", { name: "보유 오퍼레이터 0명", exact: true })).toHaveCount(0);
        await expect(hub(view).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
        const actions = ["육성 계산", "공개모집", "오퍼레이터 검색"];
        const boxes: Awaited<ReturnType<Locator["boundingBox"]>>[] = [];
        for (const name of actions) {
          const action = currentPanel(view).getByRole("button", { name, exact: true });
          await expect(action).toBeVisible();
          expect(await action.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const content = [...element.querySelectorAll("span")].map((node) => node.getBoundingClientRect());
            return box.left >= 0 && box.right <= innerWidth && content.every((rect) => rect.left >= box.left && rect.right <= box.right + 1 && rect.top >= box.top && rect.bottom <= box.bottom + 1);
          })).toBe(true);
          boxes.push(await action.boundingBox());
        }
        expect(boxes.every(Boolean)).toBe(true);
        expect(boxes.some((a, index) => boxes.slice(index + 1).some((b) => a && b && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1))).toBe(false);
        await assertLayout(view);
        await capture(view, testInfo, `${profile.name}-entry-empty`);
        await currentPanel(view).getByRole("button", { name: "육성 계산", exact: true }).focus();
        await view.keyboard.press("Tab");
        await expect(currentPanel(view).getByRole("button", { name: "공개모집", exact: true })).toBeFocused();
        await currentPanel(view).getByRole("button", { name: "목표 추가", exact: true }).click();
        await expect(view.getByRole("dialog").getByRole("combobox", { name: "목표 오퍼레이터", exact: true })).toBeVisible();
        await closeDialog(view.getByRole("dialog"));
        await currentPanel(view).getByRole("button", { name: "육성 계산", exact: true }).click();
        await expect(tabs(view).getByRole("tab", { name: "육성·파밍", exact: true })).toHaveAttribute("aria-selected", "true");
        await currentPanel(view).getByRole("button", { name: "목표 추가", exact: true }).click();
        await expect(view.getByRole("dialog").getByRole("combobox", { name: "목표 오퍼레이터", exact: true })).toBeVisible();
        await closeDialog(view.getByRole("dialog"));
        await openTab(view, "오늘");
        await currentPanel(view).getByRole("button", { name: "공개모집", exact: true }).click();
        const recruitment = view.getByRole("dialog", { name: "공개모집 태그 계산", exact: true });
        await recruitment.getByRole("button", { name: "고급 특별 채용", exact: true }).click();
        await expect(recruitment.getByText("최소 6★", { exact: true })).toBeVisible();
        await closeDialog(recruitment);
        await currentPanel(view).getByRole("button", { name: "오퍼레이터 검색", exact: true }).click();
        await currentPanel(view).getByRole("textbox", { name: "오퍼레이터 검색", exact: true }).fill("Exusiai");
        await expect(currentPanel(view).getByRole("button", { name: "엑시아 상세", exact: true })).toBeVisible();
        await hub(view).getByRole("button", { name: "저장한 내용 불러오기", exact: true }).click();
        const reload = view.getByRole("alertdialog", { name: "저장한 내용을 불러올까요?", exact: true });
        await expect(reload).toContainText("사이트에 저장한 내용");
        await reload.getByRole("button", { name: "취소", exact: true }).click();
        expect(personalWrites).toBe(0);
      } finally { await context.close(); }
    }
    expect((await readAccount(request)).state).toEqual(createEmptyArknightsAccount());
  } finally { await restoreAccount(request, original); }
});

test("shows release sorting and public tier, future and guide references without account writes", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Reference behavior and explicit responsive contexts run once");
  test.setTimeout(180_000);
  const original = await readAccount(request);
  try {
    await writeAccount(request, createEmptyArknightsAccount(), original.updatedAt);
    let personalWrites = 0;
    page.on("request", (entry) => { if (new URL(entry.url()).pathname === accountUrl && entry.method() === "PUT") personalWrites += 1; });
    await page.goto(workspaceUrl);
    await openTab(page, "오퍼레이터");
    const sort = currentPanel(page).getByRole("combobox", { name: "정렬", exact: true });
    await expect(sort).toHaveText("출시 최신순");
    const cards = currentPanel(page).getByRole("button", { name: / 상세/ });
    const newest = await cards.first().getAttribute("aria-label");
    const latestDates = await cards.allTextContents();
    const dates = latestDates.map((value) => value.match(/CN (\d{4}-\d{2}-\d{2})/)?.[1]).filter((value): value is string => Boolean(value));
    expect(dates.length).toBeGreaterThan(1);
    expect(dates).toEqual([...dates].sort().reverse());
    await sort.click();
    await page.getByRole("option", { name: "출시 오래된순", exact: true }).click();
    await expect(sort).toHaveText("출시 오래된순");
    await expect(cards.first()).not.toHaveAttribute("aria-label", newest!);
    const oldestDates = (await cards.allTextContents()).map((value) => value.match(/CN (\d{4}-\d{2}-\d{2})/)?.[1]).filter((value): value is string => Boolean(value));
    expect(oldestDates.length).toBeGreaterThan(1);
    expect(oldestDates).toEqual([...oldestDates].sort());
    await expect(currentPanel(page).getByRole("link", { name: "출시일 출처", exact: true })).toHaveAttribute("href", /^https:\/\//);

    await openTab(page, "티어표");
    await expect(currentPanel(page).getByRole("link", { name: "로도스티스 원본" })).toHaveAttribute("href", /^https:\/\//);
    await expect(currentPanel(page)).toContainText(/최소 \d+표/);
    const tierSearch = currentPanel(page).getByRole("textbox", { name: "티어표 오퍼레이터 검색" });
    await tierSearch.fill("Exusiai");
    await expect(currentPanel(page).getByRole("article", { name: /^엑시아 ·/ })).toContainText("미보유");
    const ownership = currentPanel(page).getByRole("combobox", { name: "티어표 보유 상태" });
    await ownership.click();
    await page.getByRole("option", { name: "보유 오퍼레이터", exact: true }).click();
    await expect(currentPanel(page)).toContainText("조건에 맞는 오퍼레이터가 없습니다");
    await ownership.click();
    await page.getByRole("option", { name: "전체 오퍼레이터", exact: true }).click();
    await tierSearch.fill("no-such-operator-e2e");
    await expect(currentPanel(page).getByRole("article")).toHaveCount(0);
    await expect(currentPanel(page)).toContainText("검색 결과 0명");
    expect(personalWrites).toBe(0);

    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-479", options: { viewport: { width: 479, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-480", options: { viewport: { width: 480, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-639", options: { viewport: { width: 639, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-640", options: { viewport: { width: 640, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        let writes = 0;
        view.on("request", (entry) => { if (new URL(entry.url()).pathname === accountUrl && entry.method() === "PUT") writes += 1; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        await openTab(view, "티어표");
        await assertLayout(view);
        await currentPanel(view).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
        await capture(view, testInfo, `${profile.name}-tier-empty-account`);
        const band = currentPanel(view).getByRole("region", { name: "OP 오퍼레이터", exact: true });
        await band.scrollIntoViewIfNeeded();
        const cardBoxes = await band.getByRole("article").evaluateAll((elements) => elements.map((element) => {
          const box = element.getBoundingClientRect(), parent = element.parentElement!.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, contained: box.left >= parent.left && box.right <= parent.right + 1 && element.scrollWidth <= element.clientWidth };
        }));
        expect(cardBoxes.every((box) => box.contained)).toBe(true);
        expect(cardBoxes.some((a, index) => cardBoxes.slice(index + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1))).toBe(false);
        await band.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
        await capture(view, testInfo, `${profile.name}-tier-cards`);
        if (!profile.name.startsWith("web-")) {
          await openTab(view, "미래시");
          await expect(currentPanel(view).getByRole("heading", { name: "공개된 미래시 · 중국 7.5주년까지", exact: true })).toBeVisible();
          await expect(currentPanel(view)).toContainText("개인 플래너");
          await assertLayout(view);
          await currentPanel(view).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
          await capture(view, testInfo, `${profile.name}-future-reference-empty`);
          const talulah = currentPanel(view).getByRole("article").filter({ has: view.getByRole("heading", { name: "중국 7.5주년 · 탈룰라 / 토스카", exact: true }) });
          await talulah.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
          await capture(view, testInfo, `${profile.name}-future-reference-talulah`);
          await openTab(view, "공략노트");
          await expect(currentPanel(view).getByRole("heading", { name: "복귀·진행 가이드", exact: true })).toBeVisible();
          await expect(currentPanel(view)).toContainText("보안파견");
          await assertLayout(view);
          await currentPanel(view).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
          await capture(view, testInfo, `${profile.name}-guide-reference-empty`);
        }
        expect(writes).toBe(0);
        await expect(hub(view).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
      } finally { await context.close(); }
    }
    expect((await readAccount(request)).state).toEqual(createEmptyArknightsAccount());
  } finally { await restoreAccount(request, original); }
});

test("shows future operator portraits and official banner artwork without account writes", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit future portrait viewports run once");
  test.setTimeout(120_000);
  await page.goto(workspaceUrl);
  const storageState = await page.context().storageState();
  const profiles = [
    { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
    { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
    { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
  ];
  for (const profile of profiles) {
    const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState });
    try {
      const view = await context.newPage();
      let writes = 0;
      view.on("request", (entry) => { if (new URL(entry.url()).pathname === accountUrl && entry.method() === "PUT") writes += 1; });
      await view.goto(workspaceUrl);
      await openTab(view, "미래시");
      expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
      const panel = currentPanel(view);
      const featured = panel.getByRole("list", { name: "픽업 오퍼레이터", exact: true });
      await expect(featured).toHaveCount(9);
      await expect(featured.first().locator("img")).toHaveCount(6);
      for (const list of await featured.all()) {
        for (const item of await list.getByRole("listitem").all()) {
          await item.scrollIntoViewIfNeeded();
          const image = item.locator("img");
          if (await image.count()) await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
        }
      }
      const allLists = panel.getByRole("list").filter({ has: view.locator("img") });
      expect(await allLists.evaluateAll((lists) => lists.every((list) => Array.from(list.children).every((item) => {
        const bounds = item.getBoundingClientRect(), parent = list.getBoundingClientRect();
        const parts = Array.from(item.children).map((part) => part.getBoundingClientRect());
        const contained = parts.every((part) => part.left >= bounds.left - 1 && part.right <= bounds.right + 1 && part.top >= bounds.top - 1 && part.bottom <= bounds.bottom + 1);
        const overlap = parts.some((a, index) => parts.slice(index + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
        return contained && !overlap && bounds.left >= parent.left - 1 && bounds.right <= parent.right + 1 && item.scrollWidth <= item.clientWidth;
      })))).toBe(true);
      const firstBanner = panel.getByRole("article").filter({ has: view.getByRole("heading", { name: "지향 헤드헌팅", exact: true }) });
      await firstBanner.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
      await capture(view, testInfo, `${profile.name}-future-portraits`);
      const newOperators = panel.getByRole("article").filter({ has: view.getByRole("heading", { name: "여름 한정 · 안젤리나 이격 / 섬피", exact: true }) });
      await newOperators.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
      await capture(view, testInfo, `${profile.name}-future-cn-portraits`);
      const celebration = panel.getByRole("article").filter({ has: view.getByRole("heading", { name: "중국 7.5주년 · 탈룰라 / 토스카", exact: true }) });
      await celebration.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
      const banner = celebration.getByRole("img", { name: "토스카와 탈룰라가 등장하는 중국 7.5주년 공식 픽업 배너", exact: true });
      await expect.poll(() => banner.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
      await expect(celebration).toContainText("왼쪽 토스카 / 오른쪽 탈룰라");
      await capture(view, testInfo, `${profile.name}-future-official-banner`);
      const mixed = panel.getByRole("heading", { name: "사이에 배치될 수 있는 혼합 픽업", exact: true });
      await mixed.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
      await expect(panel.getByRole("list", { name: "혼합 픽업 오퍼레이터", exact: true }).first().locator("img")).toHaveCount(4);
      await capture(view, testInfo, `${profile.name}-future-mixed-portraits`);
      await assertLayout(view);
      expect(writes).toBe(0);
      await expect(hub(view).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
    } finally { await context.close(); }
  }
});

test("persists Arknights roster, goals, inventory and budget while retaining a conflicting draft", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Account behavior runs once without competing account writers");
  test.setTimeout(150_000);
  const original = await readAccount(request);
  try {
    await writeAccount(request, createEmptyArknightsAccount(), original.updatedAt);
    await page.goto(workspaceUrl);
    await expect(hub(page).getByRole("heading", { level: 1, name: "명일방주", exact: true })).toBeVisible();
    await expect(currentPanel(page).getByRole("button", { name: "육성 계산", exact: true })).toBeVisible();
    await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();

    let detail = await openExusiai(page);
    await detail.getByLabel("현재 레벨", { exact: true }).fill("2");
    await detail.getByRole("button", { name: "보유 등록", exact: true }).click();
    await expect(hub(page)).toContainText("저장하지 않은 변경사항");
    const rosterSaved = await saveThroughUi(page);
    expect(rosterSaved.state.roster[exusiai.id].level).toBe(2);
    await page.reload();
    detail = await openExusiai(page);
    await expect(detail.getByLabel("현재 레벨", { exact: true })).toHaveValue("2");
    await detail.getByRole("button", { name: "목표 추가", exact: true }).click();
    const goal = page.getByRole("dialog", { name: "엑시아 육성 목표", exact: true });
    await goal.getByRole("button", { name: "육성 목표 추가", exact: true }).click();
    await openTab(page, "육성·파밍");
    await expect(currentPanel(page).getByRole("heading", { name: "부족 재료 · 합성", exact: true })).toBeVisible();
    await expect(currentPanel(page)).toContainText("합성에 필요한 하위 재료 기준");
    await currentPanel(page).getByRole("textbox", { name: "재료 검색" }).fill("용문폐");
    await currentPanel(page).getByLabel("용문폐 보유량", { exact: true }).fill("12345");
    await openTab(page, "미래시");
    await currentPanel(page).getByLabel("보유 합성옥", { exact: true }).fill("18000");
    const resourceSaved = await saveThroughUi(page);
    expect(resourceSaved.state.goals).toHaveLength(1);
    expect(resourceSaved.state.inventory["4001"]).toBe(12345);
    expect(resourceSaved.state.budget.orundum).toBe(18000);
    await page.reload();
    await openTab(page, "미래시");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,000");

    await openTab(page, "오늘");
    await currentPanel(page).getByRole("button", { name: "공개모집", exact: true }).click();
    const recruitment = page.getByRole("dialog", { name: "공개모집 태그 계산", exact: true });
    await recruitment.getByRole("button", { name: "고급 특별 채용", exact: true }).click();
    await expect(recruitment.getByText("최소 6★", { exact: true })).toBeVisible();
    await expect(recruitment.getByText("엑시아", { exact: true })).toBeVisible();
    await closeDialog(recruitment);

    await openTab(page, "미래시");
    await currentPanel(page).getByLabel("보유 합성옥", { exact: true }).fill("18600");
    const concurrent = await readAccount(request);
    await writeAccount(request, { ...concurrent.state, budget: { ...concurrent.state.budget, orundum: 19200 } }, concurrent.updatedAt);
    const conflictResponse = page.waitForResponse((response) => new URL(response.url()).pathname === accountUrl && response.request().method() === "PUT");
    await hub(page).getByRole("button", { name: "변경사항 저장", exact: true }).click();
    expect((await conflictResponse).status()).toBe(409);
    await expect(hub(page).getByRole("alert")).toContainText("현재 입력을 보존했습니다");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,600");
    await openTab(page, "오늘");
    await openTab(page, "미래시");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,600");
    expect((await readAccount(request)).state.budget.orundum).toBe(19200);
  } finally { await restoreAccount(request, original); }
});

test("recovers an Arknights draft after internal navigation and reload without bypassing a newer server revision", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Account behavior runs once without competing account writers");
  test.setTimeout(120_000);
  const original = await readAccount(request);
  page.on("dialog", (dialog) => dialog.accept());
  try {
    await writeAccount(request, createEmptyArknightsAccount(), original.updatedAt);
    await page.goto(workspaceUrl);
    await openTab(page, "미래시");
    await currentPanel(page).getByLabel("보유 합성옥", { exact: true }).fill("18600");
    const documentOrigin = await page.evaluate(() => performance.timeOrigin);
    await page.getByRole("navigation", { name: "주 내비게이션", exact: true }).getByRole("link", { name: "게임 허브", exact: true }).click();
    await expect(page).toHaveURL(/\/games$/);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentOrigin);
    await page.locator("#app-main").getByRole("link", { name: "명일방주 전용 페이지", exact: true }).click();
    const recovery = page.getByRole("alertdialog", { name: "저장하지 않은 초안을 복구할까요?" });
    await expect(recovery).toBeVisible();
    await recovery.getByRole("button", { name: "초안 복구", exact: true }).click();
    await openTab(page, "미래시");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,600");
    expect((await readAccount(request)).state.budget.orundum).toBe(0);

    const server = await readAccount(request);
    await writeAccount(request, { ...server.state, budget: { ...server.state.budget, orundum: 19200 } }, server.updatedAt);
    await page.reload();
    await expect(recovery).toContainText("초안 작성 후 사이트에 저장한 내용이 바뀌었습니다");
    const actual = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    testInfo.annotations.push({ type: "ui-evidence", description: `Arknights conflicting-draft recovery dialog: actual ${actual.width}×${actual.height}; screenshot requires visual inspection.` });
    await capture(page, testInfo, "arknights-draft-recovery-conflict");
    await recovery.getByRole("button", { name: "초안 복구", exact: true }).click();
    await openTab(page, "미래시");
    const response = page.waitForResponse((entry) => new URL(entry.url()).pathname === accountUrl && entry.request().method() === "PUT");
    await hub(page).getByRole("button", { name: "변경사항 저장", exact: true }).click();
    expect((await response).status()).toBe(409);
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,600");
    await page.reload();
    await expect(recovery).toBeVisible();
    await recovery.getByRole("button", { name: "초안 버리기", exact: true }).click();
    await openTab(page, "미래시");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("19,200");
    await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
  } finally { await restoreAccount(request, original); }
});

function visualFixture(): ArknightsAccountState {
  const state = createEmptyArknightsAccount();
  const current = { ...createEmptyOperatorProgress(), elite: 1, level: 50, skillLevel: 7 };
  state.roster[exusiai.id] = current;
  for (const name of ["SilverAsh", "Nightingale"]) {
    const operator = ARKNIGHTS_CATALOG.operators.find((item) => item.englishName === name)!;
    state.roster[operator.id] = { ...createEmptyOperatorProgress(), elite: 2, level: 60, skillLevel: 7 };
  }
  state.goals = [{ id: "e2e-ark-training", operatorId: exusiai.id, priority: 1, target: { ...current, elite: 2, level: 60, masteries: { [exusiai.skills[2].id]: 3 }, modules: { [exusiai.modules[1].id]: 1 } } }];
  state.inventory = { "4001": 123456, "30011": 12, "30024": 2, "2004": 20 };
  state.budget = { orundum: 18000, originium: 36, tickets: 10, dailyOrundum: 100, weeklyOrundum: 2300, monthlyCard: true };
  const date = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  state.plans = [
    { id: "e2e-ark-banner", kind: "banner", title: "예상 한정 헤드헌팅 · 다음 대규모 이벤트를 위한 장기 모집 예산과 천장 준비 계획", date: date(30), certainty: "estimated", pulls: 120, primeCost: 0 },
    { id: "e2e-ark-skin", kind: "skin", title: "엑시아 코디 구매 계획 · 긴 이름의 복각 컬렉션과 순오리지늄 예약", date: date(45), certainty: "confirmed", pulls: 0, primeCost: 21, operatorId: exusiai.id },
  ];
  return state;
}

test("today connects owned portraits and unfinished preparation to the original note without account writes", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit desktop and Galaxy Fold contexts run once");
  test.setTimeout(180_000);
  const original = await readAccount(request);
  const fixture = visualFixture();
  for (const operator of ARKNIGHTS_CATALOG.operators.filter((item) => !fixture.roster[item.id]).slice(0, 3)) {
    fixture.roster[operator.id] = createEmptyOperatorProgress();
  }
  const input = createEmptyGameRecord(GAME_PROFILES.find((item) => item.key === "arknights")!);
  input.title = `오늘 화면 준비 목록 ${Date.now()}`;
  input.tables.goals = [
    { target: "이미 끝낸 준비", state: "완료" },
    { target: "다음 육성을 위한 스킬개론과 상위 재료를 확인하고 현재 창고 보유량에 맞춰 합성 순서 정리", state: "필요" },
    { target: "주간 임무 보상 수령 확인", state: "필요" },
  ];
  let note: GameRecord | undefined;
  try {
    await writeAccount(request, fixture, original.updatedAt);
    const created = await request.post(notesUrl, { data: input });
    expect(created.status(), await created.text()).toBe(201);
    note = ((await created.json()) as { record: GameRecord }).record;
    await page.goto(workspaceUrl);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-559", options: { viewport: { width: 559, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-560", options: { viewport: { width: 560, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        let writes = 0;
        view.on("request", (entry) => { if (["POST", "PUT", "PATCH", "DELETE"].includes(entry.method()) && new URL(entry.url()).pathname.startsWith("/api/v1/")) writes += 1; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        const panel = currentPanel(view);
        const portraits = panel.getByRole("list", { name: "등록한 보유 오퍼레이터", exact: true });
        await expect(portraits.getByRole("button")).toHaveCount(profile.options.viewport.width < 560 ? 3 : 6);
        await expect(portraits.getByRole("button", { name: /E2 Lv.60/ }).first()).toBeVisible();
        await assertLayout(view);
        await capture(view, testInfo, `${profile.name}-today-overview`);
        const preparations = panel.locator("section").filter({ has: view.getByRole("heading", { name: "이어서 할 준비", exact: true }) });
        await expect(preparations).toContainText("1 / 3개 완료");
        await expect(preparations.getByText("이미 끝낸 준비", { exact: true })).toHaveCount(0);
        const target = preparations.getByRole("link", { name: `${input.tables.goals[1].target} ${input.title}`, exact: true });
        await expect(target).toHaveAttribute("href", `${workspaceUrl}?recordId=${note.id}`);
        await preparations.scrollIntoViewIfNeeded();
        expect(await target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return element.scrollWidth <= element.clientWidth && [...element.querySelectorAll("span")].every((span) => {
            const label = span.getBoundingClientRect();
            return label.left >= box.left && label.right <= box.right + 1 && label.top >= box.top && label.bottom <= box.bottom + 1;
          });
        })).toBe(true);
        await capture(view, testInfo, `${profile.name}-today-preparations`);
        expect(writes).toBe(0);
        await target.click();
        await expect(tabs(view).getByRole("tab", { name: "공략노트", exact: true })).toHaveAttribute("aria-selected", "true");
        await expect(view).toHaveURL(new RegExp(`recordId=${note.id}`));
        await expect(panel.getByRole("heading", { name: input.title, exact: true })).toBeVisible();
        expect(writes).toBe(0);
      } finally { await context.close(); }
    }
    expect((await readAccount(request)).state).toEqual(fixture);
    // A checklist link stays inside the workspace even when account edits are unsaved.
    await page.goto(workspaceUrl);
    await openTab(page, "미래시");
    const orundum = currentPanel(page).getByLabel("보유 합성옥", { exact: true });
    await orundum.fill("18600");
    await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeEnabled();
    await openTab(page, "오늘");
    await currentPanel(page).getByRole("link", { name: `${input.tables.goals[1].target} ${input.title}`, exact: true }).click();
    await expect(tabs(page).getByRole("tab", { name: "공략노트", exact: true })).toHaveAttribute("aria-selected", "true");
    await openTab(page, "미래시");
    await expect(currentPanel(page).getByLabel("보유 합성옥", { exact: true })).toHaveValue("18,600");
    expect((await readAccount(request)).state.budget.orundum).toBe(18000);
    await hub(page).getByRole("button", { name: "저장한 내용 불러오기", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "불러오기", exact: true }).click();
    await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
  } finally {
    if (note) {
      const removed = await request.delete(`${notesUrl}/${note.id}`, { data: { expectedUpdatedAt: note.updatedAt } });
      expect(removed.ok(), await removed.text()).toBe(true);
    }
    await restoreAccount(request, original);
  }
});

test("captures populated Arknights tabs and editors at desktop and Galaxy Fold cover/main viewports", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit Galaxy Fold touch contexts supply the device matrix");
  test.setTimeout(240_000);
  const original = await readAccount(request);
  const fixture = visualFixture();
  let ownedNote: GameRecord | undefined;
  const marker = `ARK UI ${Date.now()} ${testInfo.workerIndex}`;
  try {
    await writeAccount(request, fixture, original.updatedAt);
    const profile = GAME_PROFILES.find((item) => item.key === "arknights")!;
    const input = createEmptyGameRecord(profile);
    input.title = `${marker} · 긴 스테이지 공략과 현재 보유 편성 비교`;
    input.status = "active";
    input.fields = { stage: "EX-8 강습", server: "한국", objective: "자동 지휘와 대체 편성 준비", constraints: "지원 오퍼레이터 없이 현재 계정 상태를 기준으로 확인" };
    input.tables.squad = [{ operator: "엑시아", skill: "S3", requiredElite: "2", requiredLevel: "60", requiredMastery: "3", requiredModule: "1", module: exusiai.modules[1].id }, { operator: "실버애쉬", skill: "S3", requiredElite: "2", requiredLevel: "60", requiredMastery: "0", requiredModule: "0" }, { operator: "확인하지 못한 신규 오퍼레이터", skill: "S2", mastery: "M1", module: "미사용" }];
    input.notes = "원본 공략은 보존됩니다. 긴 스테이지 이름과 오퍼레이터 요구 조건을 작은 화면에서도 읽을 수 있어야 합니다.";
    const created = await request.post(notesUrl, { data: input });
    expect(created.status(), await created.text()).toBe(201);
    ownedNote = ((await created.json()) as { record: GameRecord }).record;
    await page.goto(workspaceUrl);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        await view.goto(workspaceUrl);
        await expect(hub(view).getByRole("heading", { level: 1 })).toBeVisible();
        const actual = await view.evaluate(() => ({ width: innerWidth, height: innerHeight, coarse: matchMedia("(pointer: coarse)").matches }));
        expect(actual).toEqual({ ...profile.options.viewport, coarse: profile.options.hasTouch });
        testInfo.annotations.push({ type: "ui-evidence", description: `${profile.name}: actual ${actual.width}×${actual.height}, touch=${actual.coarse}, KR populated account; screenshots require main-agent visual inspection.` });
        for (const name of ["오늘", "오퍼레이터", "티어표", "육성·파밍", "미래시", "공략노트"]) {
          await openTab(view, name);
          if (name === "오퍼레이터") {
            await currentPanel(view).getByRole("combobox", { name: "보유 상태" }).click();
            await view.getByRole("option", { name: "보유 오퍼레이터", exact: true }).click();
          }
          if (name === "티어표") {
            await currentPanel(view).getByRole("combobox", { name: "티어표 보유 상태" }).click();
            await view.getByRole("option", { name: "보유 오퍼레이터", exact: true }).click();
            await expect(currentPanel(view).getByRole("article", { name: /^엑시아 ·/ })).toContainText("내 육성 E1 · Lv.50");
          }
          if (name === "공략노트") {
            await currentPanel(view).getByRole("combobox", { name: "원본 공략 선택" }).click();
            await view.getByRole("option", { name: input.title, exact: true }).click();
          }
          await assertLayout(view);
          await view.evaluate(() => scrollTo(0, 0));
          await capture(view, testInfo, `${profile.name}-tab-${name}`);
          if (actual.width < 800) {
            await currentPanel(view).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 72));
            await capture(view, testInfo, `${profile.name}-content-${name}`);
          }
          if (name === "육성·파밍") {
            const farming = currentPanel(view).getByRole("heading", { name: "파밍 추천", exact: true });
            await farming.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 80));
            await capture(view, testInfo, `${profile.name}-farming`);
          }
        }
        const rosterDialog = await openExusiai(view);
        await assertDialogFits(view, rosterDialog);
        await capture(view, testInfo, `${profile.name}-roster-editor`);
        await closeDialog(rosterDialog);
        await openTab(view, "육성·파밍");
        await currentPanel(view).getByRole("button", { name: "엑시아 목표 수정", exact: true }).click();
        const goalDialog = view.getByRole("dialog", { name: "엑시아 육성 목표", exact: true });
        await assertDialogFits(view, goalDialog);
        await capture(view, testInfo, `${profile.name}-goal-editor`);
        await closeDialog(goalDialog);
        await openTab(view, "오늘");
        await currentPanel(view).getByRole("button", { name: "공개모집", exact: true }).click();
        const recruitment = view.getByRole("dialog", { name: "공개모집 태그 계산", exact: true });
        await recruitment.getByRole("button", { name: "고급 특별 채용", exact: true }).click();
        await assertDialogFits(view, recruitment);
        await capture(view, testInfo, `${profile.name}-recruitment-results`);
        await closeDialog(recruitment);
        await openTab(view, "미래시");
        await currentPanel(view).getByRole("button", { name: `${fixture.plans[0].title} 수정`, exact: true }).click();
        const future = view.getByRole("dialog", { name: "미래 일정 수정", exact: true });
        await assertDialogFits(view, future);
        await capture(view, testInfo, `${profile.name}-future-editor-long`);
        await closeDialog(future);
      } finally { await context.close(); }
    }
  } finally {
    try {
      if (ownedNote) {
        const latest = await request.get(`${notesUrl}/${ownedNote.id}`);
        if (latest.ok()) {
          const record = ((await latest.json()) as { record: GameRecord }).record;
          const removed = await request.delete(`${notesUrl}/${record.id}`, { data: { expectedUpdatedAt: record.updatedAt } });
          expect(removed.ok(), await removed.text()).toBe(true);
        } else expect(latest.status()).toBe(404);
      }
    } finally { await restoreAccount(request, original); }
  }
});

test("keeps lower panels and dialog actions reachable on Galaxy Fold screens", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit Fold contexts run once");
  test.setTimeout(150_000);
  const original = await readAccount(request);
  try {
    await writeAccount(request, visualFixture(), original.updatedAt);
    await page.goto(workspaceUrl);
    const storageState = await page.context().storageState();
    for (const [name, device, viewport] of [
      ["fold-cover-344", devices["Galaxy Z Fold 7 Cover"], { width: 344, height: 882 }],
      ["fold-main-690", devices["Galaxy Z Fold 7"], { width: 690, height: 829 }],
    ] as const) {
      const context = await browser.newContext({ ...device, viewport, screen: viewport, deviceScaleFactor: 1, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
        await openTab(view, "미래시");
        await currentPanel(view).getByRole("heading", { name: "미래시 플래너", exact: true }).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 80));
        await capture(view, testInfo, `${name}-lower-future`);
        await openTab(view, "공략노트");
        await currentPanel(view).getByRole("heading", { name: "내 공략노트", exact: true }).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 80));
        await capture(view, testInfo, `${name}-lower-notes`);
        await openTab(view, "육성·파밍");
        const inventory = currentPanel(view).getByLabel("스킬개론 제3권 보유량", { exact: true });
        await inventory.evaluate((element) => element.scrollIntoView({ block: "center" }));
        await inventory.click({ trial: true });
        await capture(view, testInfo, `${name}-inventory-access`);
        const detail = await openExusiai(view);
        await detail.getByRole("button", { name: "보유 해제", exact: true }).scrollIntoViewIfNeeded();
        await detail.getByRole("button", { name: "보유 해제", exact: true }).click({ trial: true });
        await capture(view, testInfo, `${name}-roster-bottom`);
        await closeDialog(detail);
        await openTab(view, "육성·파밍");
        await currentPanel(view).getByRole("button", { name: "엑시아 목표 수정", exact: true }).click();
        const goal = view.getByRole("dialog", { name: "엑시아 육성 목표", exact: true });
        await goal.getByRole("button", { name: "육성 목표 추가", exact: true }).scrollIntoViewIfNeeded();
        await goal.getByRole("button", { name: "육성 목표 추가", exact: true }).click({ trial: true });
        await capture(view, testInfo, `${name}-goal-bottom`);
        await closeDialog(goal);
        await openTab(view, "오늘");
        await currentPanel(view).getByRole("button", { name: "공개모집", exact: true }).click();
        const recruitment = view.getByRole("dialog", { name: "공개모집 태그 계산", exact: true });
        await recruitment.getByRole("button", { name: "고급 특별 채용", exact: true }).click();
        await recruitment.evaluate((element) => { element.scrollTop = element.scrollHeight; });
        await expect(recruitment.getByText(/채용 후보는 한국 서버 스냅샷 기준/)).toBeInViewport();
        await capture(view, testInfo, `${name}-recruitment-bottom`);
      } finally { await context.close(); }
    }
  } finally { await restoreAccount(request, original); }
});

test("keeps workspace launchers in the header without covering the account", async ({ page, browser, request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit web and Fold contexts run once");
  test.setTimeout(180_000);
  const original = await readAccount(request);
  try {
    await writeAccount(request, visualFixture(), original.updatedAt);
    await page.goto(workspaceUrl);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "fold-cover-344", device: devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } },
      { name: "fold-main-690", device: devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } },
      ...[479, 639, 1023, 1024, 1280].map((width) => ({ name: `web-${width}`, device: {}, viewport: { width, height: 900 } })),
    ];
    for (const { name, device, viewport } of profiles) {
      const context = await browser.newContext({ ...device, viewport, screen: viewport, deviceScaleFactor: 1, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        await view.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [], enabled: true } }));
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
        const chat = view.getByRole("button", { name: "BASE와 대화 열기", exact: true });
        const quick = view.getByRole("button", { name: "인박스에 빠르게 추가", exact: true });
        for (const control of [chat, quick]) {
          await expect(control).toHaveCount(1);
          await control.click({ trial: true });
          // A floating button can be clickable while still obscuring account values.
          // Require each complete touch target to remain inside the actual header.
          expect(await control.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const header = element.closest("header")?.getBoundingClientRect();
            return !!header && box.top >= header.top && box.bottom <= header.bottom && box.left >= header.left && box.right <= header.right;
          })).toBe(true);
        }
        await assertLayout(view);
        await capture(view, testInfo, `${name}-toolbar-entry`);
        if (name.startsWith("fold") || name === "web-1024") {
          await chat.click();
          const conversation = view.getByRole("dialog", { name: "BASE와 대화", exact: true });
          await assertDialogFits(view, conversation);
          const triggerBox = await chat.boundingBox();
          const panelBox = await conversation.boundingBox();
          expect(panelBox!.y).toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height);
          await capture(view, testInfo, `${name}-toolbar-chat`);
          await conversation.getByRole("button", { name: "대화 닫기", exact: true }).click();
          await expect(chat).toBeFocused();
        }
        if (name.startsWith("fold")) {
          await quick.click();
          const dialog = view.getByRole("dialog", { name: "인박스 빠른 추가", exact: true });
          await assertDialogFits(view, dialog);
          await capture(view, testInfo, `${name}-toolbar-quick-add`);
          await closeDialog(dialog);
          await expect(quick).toBeFocused();
          await currentPanel(view).getByRole("button", { name: "오퍼레이터 검색", exact: true }).scrollIntoViewIfNeeded();
          await currentPanel(view).getByRole("button", { name: "오퍼레이터 검색", exact: true }).click({ trial: true });
          await currentPanel(view).getByRole("button", { name: "오퍼레이터 검색", exact: true }).evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 80));
          expect(await view.evaluate(() => scrollY)).toBeGreaterThan(100);
          await capture(view, testInfo, `${name}-toolbar-scrolled`);
          await view.getByRole("link", { name: "BASE 홈", exact: true }).click();
          await expect(view).toHaveURL(/\/today$/);
          await expect(view.locator("[data-today-stats]")).toBeVisible();
          for (const control of [chat, quick]) {
            await control.click({ trial: true });
            expect(await control.evaluate((element) => getComputedStyle(element).position)).toBe("fixed");
          }
          await capture(view, testInfo, `${name}-other-page-launchers`);
        }
      } finally { await context.close(); }
    }
  } finally { await restoreAccount(request, original); }
});
