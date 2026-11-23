import { devices, expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";

import type { GameRecord } from "../../src/modules/game-hub/types";
import type { WuwaCatalog } from "../../src/modules/wuthering-waves/catalog-types";
import { getWuwaEchoGuide } from "../../src/modules/wuthering-waves/echo-guides";
import type { WuwaInventory, WuwaInventoryState, WuwaOwnedEcho } from "../../src/modules/wuthering-waves/inventory-state";
import { createWuwaBuild } from "../../src/modules/wuthering-waves/records";

const catalog = JSON.parse(readFileSync(new URL("../../src/modules/wuthering-waves/data/catalog.json", import.meta.url), "utf8")) as WuwaCatalog;
const inventoryEndpoint = "/api/v1/wuthering-waves/inventory";
const recordsEndpoint = "/api/v1/game-workspaces/wuthering-waves/records";
const workspaceUrl = "/games/workspaces/wuthering-waves";
const character = catalog.characters.find((entry) => getWuwaEchoGuide(entry.id)?.status === "verified")!;
const species = catalog.echoes[0];
const sonata = catalog.sonatas.find((entry) => entry.id === species.sonataIds[0])!;
const hub = (page: Page) => page.locator("[data-wuwa-workspace]");
const inventory = (page: Page) => page.locator("[data-wuwa-inventory]");
const ownedCard = (page: Page, name: string) => inventory(page).locator("[data-owned-echo]").filter({ has: page.getByRole("heading", { name, exact: true }) });
const topTabs = (page: Page) => hub(page).getByRole("tablist", { name: "명조 작업 공간", exact: true });
const echoTabs = (page: Page) => hub(page).getByRole("tablist", { name: "에코 관리 도구", exact: true });
const markerFor = (info: TestInfo) => `WUWA TOOLS ${info.testId.slice(-8)} ${Date.now()}`;
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "Shared account mutations run once, with explicit Galaxy Fold contexts below."); });

async function readInventory(request: APIRequestContext): Promise<WuwaInventory> {
  const response = await request.get(inventoryEndpoint);
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json() as { inventory: WuwaInventory }).inventory;
}
async function writeInventory(request: APIRequestContext, state: WuwaInventoryState, expectedUpdatedAt: string | null): Promise<WuwaInventory> {
  const response = await request.put(inventoryEndpoint, { data: { state, expectedUpdatedAt } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json() as { inventory: WuwaInventory }).inventory;
}
async function restoreInventory(request: APIRequestContext, original: WuwaInventory) {
  const latest = await readInventory(request);
  await writeInventory(request, original.state, latest.updatedAt);
}
async function readRecords(request: APIRequestContext): Promise<GameRecord[]> {
  const response = await request.get(recordsEndpoint);
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json() as { records: GameRecord[] }).records;
}
async function createBuild(request: APIRequestContext, title: string) {
  const input = createWuwaBuild(character, catalog.version); input.title = title;
  const response = await request.post(recordsEndpoint, { data: input });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json() as { record: GameRecord }).record;
}
async function cleanupBuilds(request: APIRequestContext, marker: string) {
  for (const record of (await readRecords(request)).filter((entry) => entry.title.startsWith(marker))) {
    const response = await request.delete(`${recordsEndpoint}/${record.id}`, { data: { expectedUpdatedAt: record.updatedAt } });
    expect(response.ok(), await response.text()).toBe(true);
  }
}
async function openTools(page: Page, tab: "캐릭터 세팅" | "보유 창고" | "빌드 비교" | "육성 계산") {
  await topTabs(page).getByRole("tab", { name: "에코 연구", exact: true }).click();
  const selected = echoTabs(page).getByRole("tab", { name: tab, exact: true });
  await selected.click();
  // Opening the warehouse can show recovery, correctly hiding the selected tab behind a modal.
  await expect(hub(page).getByRole("tab", { name: tab, exact: true, includeHidden: true })).toHaveAttribute("aria-selected", "true");
}
async function selectBuild(page: Page, title: string) {
  await topTabs(page).getByRole("tab", { name: "한눈에", exact: true }).click();
  await hub(page).getByRole("button").filter({ hasText: title }).first().click();
  await expect(hub(page).getByRole("textbox", { name: "빌드 이름", exact: true })).toHaveValue(title);
}
async function loadInventory(page: Page) {
  const received = page.waitForResponse((response) => new URL(response.url()).pathname === inventoryEndpoint && response.request().method() === "GET");
  await inventory(page).getByRole("button", { name: "창고 불러오기", exact: true }).click();
  expect((await received).ok()).toBe(true);
  await expect.poll(async () => await inventory(page).getByRole("button", { name: "보유 에코 추가", exact: true }).isEnabled()
    || await inventory(page).getByRole("button", { name: "서버 창고 사용", exact: true }).isVisible()).toBe(true);
}
async function saveInventory(page: Page, expectedStatus = 200) {
  const received = page.waitForResponse((response) => new URL(response.url()).pathname === inventoryEndpoint && response.request().method() === "PUT");
  await inventory(page).getByRole("button", { name: "창고 저장", exact: true }).click();
  const response = await received; expect(response.status(), await response.text()).toBe(expectedStatus);
  await expect(inventory(page).getByRole("button", { name: "창고 저장", exact: true })).toBeDisabled();
  if (expectedStatus === 200) {
    await expect(inventory(page).getByRole("status").filter({ hasText: "보관함을 저장했습니다." })).toBeVisible();
    await expect(inventory(page).getByRole("alert")).toHaveCount(0);
  }
  return response;
}
async function saveBuild(page: Page): Promise<GameRecord> {
  const received = page.waitForResponse((response) => new URL(response.url()).pathname.startsWith(recordsEndpoint) && response.request().method() === "PATCH");
  await hub(page).getByRole("button", { name: "빌드 저장", exact: true }).click();
  const response = await received; expect(response.ok(), await response.text()).toBe(true);
  await expect(hub(page).getByRole("button", { name: "빌드 저장", exact: true })).toBeDisabled();
  return (await response.json() as { record: GameRecord }).record;
}
async function editOwned(page: Page, name: string, nextName: string, critRate = "10.5") {
  await ownedCard(page, name).getByRole("button", { name: `${name} 편집`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "보유 에코 편집", exact: true });
  await dialog.getByRole("textbox", { name: "보유 에코 이름", exact: true }).fill(nextName);
  await dialog.getByRole("textbox", { name: "치명타 확률 (%)", exact: true }).fill(critRate);
  await dialog.getByRole("button", { name: "창고 초안에 적용", exact: true }).click();
  await expect(dialog).toBeHidden();
}
function fixture(name: string): WuwaOwnedEcho {
  return { id: crypto.randomUUID(), echoId: species.id, setId: sonata.id, name, main: "치명타 확률 22%", role: "공명자별 비교용 · 창고와 빌드 사본은 독립", level: 25, tuned: 2, locked: true, stats: { critRate: 10.5, critDamage: 21 } };
}

// This account aggregate is shared by all builds. Each test restores the original state
// with its latest revision; only marker-owned build records are deleted.
test("saves a manual inventory and copies independent specimens into two saved builds", async ({ page, request }, info) => {
  test.setTimeout(150_000);
  const marker = markerFor(info), name = `${marker} 잠금 에코`;
  const original = await readInventory(request);
  expect(original.state.echoes.length).toBeLessThan(1_000);
  let gets = 0, puts = 0;
  page.on("request", (entry) => { if (new URL(entry.url()).pathname === inventoryEndpoint) { if (entry.method() === "GET") gets++; if (entry.method() === "PUT") puts++; } });
  try {
    const builds = await Promise.all([createBuild(request, `${marker} 빌드 A`), createBuild(request, `${marker} 빌드 B`)]);
    await page.goto(workspaceUrl);
    for (const tab of ["캐릭터 세팅", "보유 창고", "빌드 비교", "육성 계산", "보유 창고"] as const) await openTools(page, tab);
    expect({ gets, puts }).toEqual({ gets: 0, puts: 0 });
    await loadInventory(page); expect(gets).toBe(1);
    if (original.state.echoes.length === 0) await capture(page, info, "desktop-empty-inventory", inventory(page), "loaded empty inventory; explicit GET only");
    await inventory(page).getByRole("button", { name: "보유 에코 추가", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "보유 에코 편집", exact: true });
    await dialog.getByRole("textbox", { name: "보유 에코 이름", exact: true }).fill(name);
    await dialog.getByRole("textbox", { name: "주 옵션과 수치", exact: true }).fill("치명타 확률 22%");
    await dialog.getByRole("spinbutton", { name: "창고 에코 레벨", exact: true }).fill("25");
    await dialog.getByRole("spinbutton", { name: "완료한 튜닝 횟수", exact: true }).fill("3");
    await dialog.getByRole("textbox", { name: "치명타 확률 (%)", exact: true }).fill("10.5");
    await dialog.getByRole("textbox", { name: "치명타 피해 (%)", exact: true }).fill("21");
    await dialog.getByRole("textbox", { name: "공격력 (고정)", exact: true }).fill("50");
    await dialog.getByRole("checkbox", { name: "잠금 · 실수로 삭제하지 않도록 보호", exact: true }).check();
    await dialog.getByRole("button", { name: "창고 초안에 적용", exact: true }).click();
    expect(puts).toBe(0);
    await saveInventory(page); expect(puts).toBe(1);
    await capture(page, info, "desktop-inventory-saved", inventory(page), "mixed crit and flat ATK stats saved through PostgreSQL JSONB; success notice, no conflict");
    const persisted = (await readInventory(request)).state.echoes.find((echo) => echo.name === name)!;
    expect(persisted).toMatchObject({ level: 25, tuned: 3, locked: true, stats: { critRate: 10.5, critDamage: 21, flatAtk: 50 } });
    await page.reload(); await openTools(page, "보유 창고"); expect(gets).toBe(1);
    await loadInventory(page);
    await editOwned(page, name, name);
    await expect(inventory(page).getByRole("button", { name: "창고 저장", exact: true })).toBeDisabled();
    await expect(inventory(page).getByRole("alert")).toHaveCount(0);
    await expect(inventory(page).getByRole("status").filter({ hasText: "저장하지 않은 창고 변경" })).toHaveCount(0);
    expect(puts).toBe(1);
    await inventory(page).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill("없는 검색 결과 __none__");
    await expect(inventory(page).locator("[data-owned-echo]")).toHaveCount(0);
    await inventory(page).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill(name);
    await expect(ownedCard(page, name)).toBeVisible();
    for (const [label, option] of [["창고 세트 필터", sonata.name], ["창고 코스트 필터", `COST ${species.cost}`], ["잠금 필터", "잠근 에코"]]) {
      await inventory(page).getByRole("combobox", { name: label, exact: true }).click(); await page.getByRole("option", { name: option, exact: true }).click();
      await expect(ownedCard(page, name)).toBeVisible();
    }
    await expect(ownedCard(page, name).getByRole("button", { name: `${name} 삭제`, exact: true })).toBeDisabled();
    const snapshots: GameRecord[] = [];
    for (const build of builds) {
      await selectBuild(page, build.title); await openTools(page, "보유 창고");
      await inventory(page).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill(marker);
      await ownedCard(page, name).getByRole("button", { name: "현재 빌드 후보로 복사", exact: true }).click();
      await expect(ownedCard(page, name).getByRole("button", { name: "이 빌드에 사본 있음", exact: true })).toBeDisabled();
      expect((await readRecords(request)).find((record) => record.id === build.id)).toEqual(build);
      snapshots.push(await saveBuild(page));
    }
    for (const saved of snapshots) expect(saved.tables.echoCandidates).toContainEqual(expect.objectContaining({ id: `warehouse_${persisted.id}`, echoId: species.id, name, critRate: "10.5", critDamage: "21", flatAtk: "50" }));
    await editOwned(page, name, `${marker} 창고만 변경`, "8.1");
    await inventory(page).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill(marker);
    await saveInventory(page);
    const renamed = `${marker} 창고만 변경`;
    await ownedCard(page, renamed).getByRole("button", { name: `${renamed} 잠금 해제`, exact: true }).click();
    await inventory(page).getByRole("combobox", { name: "잠금 필터", exact: true }).click(); await page.getByRole("option", { name: "모두", exact: true }).click();
    await ownedCard(page, renamed).getByRole("button", { name: `${renamed} 삭제`, exact: true }).click();
    await page.getByRole("alertdialog", { name: "보유 에코를 삭제할까요?", exact: true }).getByRole("button", { name: "창고에서 삭제", exact: true }).click();
    expect((await readInventory(request)).state.echoes.some((echo) => echo.id === persisted.id)).toBe(true);
    await saveInventory(page); expect((await readInventory(request)).state.echoes.some((echo) => echo.id === persisted.id)).toBe(false);
    const records = await readRecords(request);
    for (const saved of snapshots) expect(records.find((record) => record.id === saved.id)).toEqual(saved);
  } finally { await restoreInventory(request, original); await cleanupBuilds(request, marker); }
});

test("preserves conflicts and committed writes with lost responses until explicit server/local resolution", async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const marker = markerFor(info), echo = fixture(`${marker} 원본`), original = await readInventory(request);
  expect(original.state.echoes.length).toBeLessThan(1_000);
  let puts = 0;
  page.on("request", (entry) => { if (new URL(entry.url()).pathname === inventoryEndpoint && entry.method() === "PUT") puts++; });
  try {
    const seeded = await writeInventory(request, { version: 1, echoes: [...original.state.echoes, echo] }, original.updatedAt);
    await page.goto(workspaceUrl); await openTools(page, "보유 창고"); await loadInventory(page);
    await inventory(page).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill(marker);
    const local = `${marker} 로컬 초안`, remote = `${marker} 다른 화면`;
    await editOwned(page, echo.name, local);
    await writeInventory(request, { version: 1, echoes: seeded.state.echoes.map((entry) => entry.id === echo.id ? { ...entry, name: remote } : entry) }, seeded.updatedAt);
    await saveInventory(page, 409); expect(puts).toBe(1);
    await expect(ownedCard(page, local)).toBeVisible(); await expect(inventory(page).getByRole("alert")).toContainText("초안을 보존");
    await openTools(page, "육성 계산"); await openTools(page, "보유 창고");
    await page.evaluate(() => { dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
    expect(puts).toBe(1);
    await loadInventory(page);
    await inventory(page).getByRole("button", { name: "내 창고 초안 유지", exact: true }).click();
    const retain = page.getByRole("alertdialog", { name: "내 초안으로 교체할 준비를 할까요?", exact: true });
    await expect(retain).toContainText("서버 창고 전체가 내 초안으로 교체"); await retain.getByRole("button", { name: "확인 후 적용", exact: true }).click();
    await saveInventory(page); expect(puts).toBe(2); expect((await readInventory(request)).state.echoes.find((entry) => entry.id === echo.id)?.name).toBe(local);
    const lost = `${marker} 응답 유실 저장`;
    await editOwned(page, local, lost, "9.3");
    let committed = false;
    await page.route(`**${inventoryEndpoint}`, async (route) => {
      if (route.request().method() !== "PUT") { await route.continue(); return; }
      const upstream = await route.fetch(); expect(upstream.ok(), await upstream.text()).toBe(true); committed = true;
      await route.abort("failed");
    }, { times: 1 });
    await inventory(page).getByRole("button", { name: "창고 저장", exact: true }).click();
    await expect(inventory(page).getByRole("alert")).toContainText("초안을 보존");
    expect(committed).toBe(true); expect(puts).toBe(3);
    expect((await readInventory(request)).state.echoes.find((entry) => entry.id === echo.id)).toMatchObject({ name: lost, stats: { critRate: 9.3 } });
    await expect(inventory(page).getByRole("button", { name: "창고 저장", exact: true })).toBeDisabled();
    await page.reload(); await openTools(page, "보유 창고");
    await page.getByRole("alertdialog", { name: "저장하지 않은 창고를 복구할까요?", exact: true }).getByRole("button", { name: "창고 초안 복구", exact: true }).click();
    expect(puts).toBe(3); await expect(ownedCard(page, lost)).toBeVisible();
    await loadInventory(page); await inventory(page).getByRole("button", { name: "서버 창고 사용", exact: true }).click();
    await page.getByRole("alertdialog", { name: "서버 창고로 바꿀까요?", exact: true }).getByRole("button", { name: "확인 후 적용", exact: true }).click();
    await expect(ownedCard(page, lost)).toBeVisible(); expect(puts).toBe(3);
    await expect(inventory(page).getByRole("button", { name: "창고 저장", exact: true })).toBeDisabled();
  } finally { await page.unroute(`**${inventoryEndpoint}`); await restoreInventory(request, original); }
});

async function imagesReady(scope: Locator) {
  await expect.poll(() => scope.locator("img").evaluateAll((elements) => (elements as HTMLImageElement[]).filter((image) => {
    const box = image.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  }).filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.getAttribute("src"))), { timeout: 15_000 }).toEqual([]);
}
async function checkLayout(page: Page, scope: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await scope.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const tabs = await echoTabs(page).getByRole("tab").evaluateAll((elements) => {
    const boxes = elements.map((element) => {
      const box = element.getBoundingClientRect(), parent = element.parentElement!.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(element.querySelector("span") ?? element);
      const labels = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom,
        contained: box.left >= parent.left - 1 && box.right <= parent.right + 1 && labels.every((rect) => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) };
    });
    return { contained: boxes.every((box) => box.contained), overlap: boxes.some((a, index) => boxes.slice(index + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)) };
  });
  expect(tabs).toEqual({ contained: true, overlap: false });
  const fields = await scope.locator("input:not([type=hidden])").evaluateAll((elements) => elements.map((element) => {
    const input = element as HTMLInputElement, box = element.getBoundingClientRect();
    const label = input.labels?.[0], labelBox = label?.getBoundingClientRect();
    return { contained: box.left >= -1 && box.right <= innerWidth + 1, clearLabel: !labelBox || labelBox.bottom <= box.top + 1 || labelBox.right <= box.left + 1 };
  }));
  expect(fields.every((field) => field.contained && field.clearLabel)).toBe(true);
}
async function capture(page: Page, info: TestInfo, name: string, target: Locator, state: string, scroll = true) {
  if (scroll) await target.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 88));
  await imagesReady(page.locator("body"));
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const path = info.outputPath(`${name}.png`); await page.screenshot({ path, fullPage: false, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
  info.annotations.push({ type: "ui-evidence", description: `${name}: actual ${viewport.width}×${viewport.height}; ${state}; captured, awaiting direct image inspection. Source revision: current tested worktree.` });
}

test("captures populated inventory, editor, character guide and calculator at desktop and Galaxy Fold viewports", async ({ page, browser, request }, info) => {
  test.setTimeout(180_000);
  const marker = markerFor(info), original = await readInventory(request);
  const echo = fixture(`${marker} 긴 이름 · 주력 에코 옵션과 세트 비교`);
  expect(original.state.echoes.length).toBeLessThan(1_000);
  try {
    await writeInventory(request, { version: 1, echoes: [...original.state.echoes, echo] }, original.updatedAt);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: info.project.use.baseURL, storageState });
      try {
        const view = await context.newPage(); let writes = 0;
        view.on("request", (entry) => { if ([inventoryEndpoint, recordsEndpoint].some((endpoint) => new URL(entry.url()).pathname.startsWith(endpoint)) && entry.method() !== "GET") writes++; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        if (profile.name.startsWith("fold-")) expect(await view.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
        await openTools(view, "보유 창고"); await loadInventory(view);
        await inventory(view).getByRole("textbox", { name: "보유 에코 검색", exact: true }).fill(marker);
        await expect(ownedCard(view, echo.name)).toBeVisible(); await checkLayout(view, inventory(view));
        await capture(view, info, `${profile.name}-populated-inventory`, ownedCard(view, echo.name), "saved level25 / tuned2 / locked specimen, filtered list");
        await ownedCard(view, echo.name).getByRole("button", { name: `${echo.name} 편집`, exact: true }).click();
        const dialog = view.getByRole("dialog", { name: "보유 에코 편집", exact: true });
        await expect(dialog.getByRole("textbox", { name: "보유 에코 이름", exact: true })).toHaveValue(echo.name);
        await checkLayout(view, dialog);
        const bounds = await dialog.boundingBox(); expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(profile.options.viewport.width + 1);
        expect(bounds!.y).toBeGreaterThanOrEqual(0); expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(profile.options.viewport.height + 1);
        await capture(view, info, `${profile.name}-inventory-editor`, dialog, "existing specimen editor top, remaining fields available through dialog scroll", false);
        await dialog.getByRole("button", { name: "창고 초안에 적용", exact: true }).scrollIntoViewIfNeeded();
        await capture(view, info, `${profile.name}-inventory-editor-options`, dialog, "editor substats, lock and apply button after scrolling", false);
        await view.keyboard.press("Escape"); await expect(dialog).toBeHidden();
        await openTools(view, "캐릭터 세팅");
        await hub(view).getByRole("combobox", { name: "가이드 공명자", exact: true }).click();
        await view.getByPlaceholder("공명자 이름 검색 (한국어·영어)", { exact: true }).fill(character.name);
        await view.getByRole("option", { name: new RegExp(`^${escaped(character.name)}(?: |$)`) }).first().click();
        const guide = hub(view).getByRole("article", { name: `${character.name} 에코 가이드`, exact: true });
        await expect(guide.getByRole("region", { name: "추천 소나타", exact: true })).toBeVisible();
        await checkLayout(view, guide); await capture(view, info, `${profile.name}-character-guide`, guide, `${character.name} verified character-specific preset, source-linked guide`);
        await capture(view, info, `${profile.name}-guide-mainstats`, guide.locator('[data-guide-section="main-stats"]'), "guide main stats and priorities after scrolling");
        await capture(view, info, `${profile.name}-guide-tips`, guide.locator('[data-guide-section="tips"]'), "guide lower tips and source link after scrolling");
        await openTools(view, "육성 계산");
        await hub(view).getByRole("textbox", { name: "현재 에코 레벨", exact: true }).fill("5");
        await hub(view).getByRole("textbox", { name: "현재 완료한 튜닝 수", exact: true }).fill("1");
        await hub(view).getByRole("textbox", { name: "육성할 에코 수", exact: true }).fill("2");
        const growth = hub(view).locator("section").filter({ has: view.getByRole("heading", { name: "에코 육성 재료 계산", exact: true }) });
        await expect(growth).toContainText("276,400"); await expect(growth).toContainText("부족 80");
        await checkLayout(view, growth);
        await capture(view, info, `${profile.name}-echo-calculator-inputs`, growth, "calculator inputs current5 target25 count2 tuning1to5");
        await capture(view, info, `${profile.name}-echo-calculator`, growth.getByRole("heading", { name: "에코 EXP 필요량", exact: true }), "two echoes +5→+25, tuning1→5, owned0; 276400EXP / 80tuners deficits");
        const recycleToggle = growth.getByRole("button", { name: "별도 회수 예상 계산", exact: true });
        await recycleToggle.click();
        await expect(growth).toContainText("통으로 회수 예상 59,000 EXP · 특급 튜너 12개");
        await capture(view, info, `${profile.name}-echo-recycle`, recycleToggle, "expanded independent recycle estimate; level20 tuning4 count1; 59000EXP / 12tuners");
        await capture(view, info, `${profile.name}-leveling-guide`, hub(view).getByRole("heading", { name: "+5씩 확인하는 에코 육성 가이드", exact: true }), "staged echo leveling decisions and cost guide");
        await hub(view).getByRole("button", { name: "목표 +10로 계산", exact: true }).click();
        await expect(hub(view).getByRole("textbox", { name: "목표 에코 레벨", exact: true })).toHaveValue("10");
        const finalStage = hub(view).getByRole("button", { name: "목표 +25로 계산", exact: true });
        await capture(view, info, `${profile.name}-leveling-guide-bottom`, finalStage.locator(".."), "last leveling stage, target25 action and source footer after scrolling");
        await finalStage.click();
        await expect(hub(view).getByRole("textbox", { name: "목표 에코 레벨", exact: true })).toHaveValue("25");
        await topTabs(view).getByRole("tab", { name: "한눈에", exact: true }).click();
        await capture(view, info, `${profile.name}-echo-shortcuts`, hub(view).getByRole("heading", { name: "에코 세팅과 육성", exact: true }), "overview entries for guides, warehouse, and growth calculator");
        expect(writes).toBe(0);
      } finally { await context.close(); }
    }
  } finally { await restoreInventory(request, original); }
});
