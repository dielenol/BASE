import { devices, expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";

import type { GameRecord, GameRecordInput } from "../../src/modules/game-hub/types";
import type { WuwaCatalog } from "../../src/modules/wuthering-waves/catalog-types";
import { planWuwaTraining, wuwaBuildIssues } from "../../src/modules/wuthering-waves/planning";
import { createWuwaBuild } from "../../src/modules/wuthering-waves/records";

const catalog = JSON.parse(readFileSync(new URL("../../src/modules/wuthering-waves/data/catalog.json", import.meta.url), "utf8")) as WuwaCatalog;
const character = catalog.characters.find((entry) => entry.skills.some((skill) => skill.levelCosts.length === 9) && entry.ascensions.length === 7)!;
const skill = character.skills.find((entry) => entry.levelCosts.length === 9)!;
const weapons = catalog.weapons.filter((entry) => entry.weaponType === character.weaponType);
const endpoint = "/api/v1/game-workspaces/wuthering-waves/records";
const workspaceUrl = "/games/workspaces/wuthering-waves";
const tabNames = ["한눈에", "도감", "내 빌드", "에코 연구", "육성·재료", "공략·도구"] as const;
const hub = (page: Page) => page.locator("[data-wuwa-workspace]");
const topTabs = (page: Page) => hub(page).getByRole("tablist", { name: "명조 작업 공간", exact: true });
// The catalog has nested tab panels; select the workspace's active panel first.
const panel = (page: Page) => hub(page).getByRole("tabpanel").first();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const markerFor = (info: TestInfo, label: string) => `WUWA E2E ${info.project.name} ${label} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`;

test.use({ actionTimeout: 15_000 });

function fixture(title: string): GameRecordInput {
  const input = createWuwaBuild(character, catalog.version);
  input.title = title;
  input.status = "active";
  input.notes = "기존 공략 메모 · 교대 전에 협주 에너지 확인";
  Object.assign(input.fields, { weaponId: weapons[0].id, weapon: weapons[0].name, chain: "0", role: "주력 공명자 · 로테이션 점검" });
  // Five distinct low-cost species satisfy the equipment limit without speculative build advice.
  const echoes = [...catalog.echoes].filter((entry) => entry.sonataIds.some((id) => catalog.sonatas.some((set) => set.id === id))).sort((a, b) => a.cost - b.cost).slice(0, 5);
  input.tables.echoCandidates = echoes.map((echo, index) => {
    const set = catalog.sonatas.find((entry) => entry.id === echo.sonataIds[0])!;
    return { id: crypto.randomUUID(), echoId: echo.id, setId: set.id, name: `보관 에코 ${index + 1}`, slot: String(echo.cost), set: set.name, main: "공격력 18%", role: "주력", critRate: String(6 + index), critDamage: "12.6" };
  });
  input.tables.equippedEchoes = input.tables.echoCandidates.map((row, index) => ({ slot: String(index + 1), candidateId: row.id }));
  input.tables.skillTargets = [{ skillId: skill.id, current: "1", target: "3" }];
  input.tables.teamMembers = catalog.characters.slice(0, 3).map((entry, index) => ({ resonatorId: entry.id, role: index ? `교대 ${index}` : "주력 공명자" }));
  input.tables.rotation = [{ order: "1", actor: character.name, action: "에코 → 공명 스킬 → 교대" }];
  const need = planWuwaTraining(catalog, input).needs[0];
  if (need) input.tables.trainingInventory = [{ itemId: need.id, owned: "1" }];
  expect(wuwaBuildIssues(catalog, input)).toEqual([]);
  return input;
}

async function readRecords(request: APIRequestContext) {
  const response = await request.get(endpoint);
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { records: GameRecord[] }).records;
}

async function createRecord(request: APIRequestContext, input: GameRecordInput) {
  const response = await request.post(endpoint, { data: input });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { record: GameRecord }).record;
}

async function cleanupRecords(request: APIRequestContext, marker: string) {
  // Only this test's records, read after its final writes, are deleted with their latest CAS.
  for (const record of (await readRecords(request)).filter((entry) => entry.title.startsWith(marker))) {
    const response = await request.delete(`${endpoint}/${record.id}`, { data: { expectedUpdatedAt: record.updatedAt } });
    expect(response.ok(), await response.text()).toBe(true);
  }
}

async function openTab(page: Page, name: typeof tabNames[number]) {
  const tab = topTabs(page).getByRole("tab", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(panel(page)).toBeVisible();
}

async function selectBuild(page: Page, title: string) {
  await openTab(page, "한눈에");
  await panel(page).getByRole("button").filter({ hasText: title }).first().click();
  await expect(topTabs(page).getByRole("tab", { name: "내 빌드", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(panel(page).getByRole("textbox", { name: "빌드 이름", exact: true })).toHaveValue(title);
}

async function save(page: Page, method: "POST" | "PATCH") {
  const received = page.waitForResponse((response) => new URL(response.url()).pathname.startsWith(endpoint) && response.request().method() === method);
  await hub(page).getByRole("button", { name: "변경사항 저장", exact: true }).click();
  const response = await received;
  expect(response.ok(), await response.text()).toBe(true);
  await expect(hub(page).getByRole("button", { name: "변경사항 저장", exact: true })).toBeDisabled();
  return ((await response.json()) as { record: GameRecord }).record;
}

async function chooseWeapon(page: Page, name: string) {
  await panel(page).getByRole("combobox", { name: "무기 선택", exact: true }).click();
  await page.getByPlaceholder("무기 검색", { exact: true }).fill(name);
  await page.getByRole("option", { name: new RegExp(`^${escape(name)}(?: |$)`) }).first().click();
  await expect(panel(page).getByRole("combobox", { name: "무기 선택", exact: true })).toContainText(name);
}

async function assertLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const tablist of [topTabs(page), hub(page).getByRole("tablist", { name: "명조 도감 분류", exact: true })]) {
    if (!(await tablist.count())) continue;
    const geometry = await tablist.getByRole("tab").evaluateAll((elements) => {
      const boxes = elements.map((element) => {
        const box = element.getBoundingClientRect(), parent = element.parentElement!.getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(element.querySelector("span") ?? element);
        const labels = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom,
          contained: box.left >= parent.left - 1 && box.right <= parent.right + 1 && box.top >= parent.top - 1 && box.bottom <= parent.bottom + 1
            && labels.every((rect) => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) };
      });
      return { contained: boxes.every((box) => box.contained), overlap: boxes.some((a, index) => boxes.slice(index + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)) };
    });
    expect(geometry).toEqual({ contained: true, overlap: false });
  }
  expect(await panel(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
}

async function imagesReady(page: Page, scope: Locator = hub(page)) {
  await expect.poll(() => scope.locator("img").evaluateAll((elements) => (elements as HTMLImageElement[]).filter((image) => {
    const box = image.getBoundingClientRect();
    let top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom), left = Math.max(0, box.left), right = Math.min(innerWidth, box.right);
    for (let parent = image.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), bounds = parent.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
    }
    return bottom > top && right > left;
  }).filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.getAttribute("src"))), { timeout: 15_000 }).toEqual([]);
  await scope.locator("img").evaluateAll(async (elements) => {
    const images = elements as HTMLImageElement[];
    await Promise.all(images.filter((image) => {
      const box = image.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth && image.complete && image.naturalWidth > 0;
    }).map((image) => image.decode()));
  });
}

async function capture(page: Page, info: TestInfo, name: string, target: Locator = panel(page)) {
  await target.evaluate((element) => scrollTo(0, scrollY + element.getBoundingClientRect().top - 88));
  await imagesReady(page);
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: false, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
  info.annotations.push({ type: "ui-evidence", description: `${name}: actual ${viewport.width}×${viewport.height}, populated fixture; captured, awaiting direct image inspection.` });
}

test("persists meaningful build, weapon, skill, echo and memo edits only on explicit save", async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const marker = markerFor(info, "EDIT");
  const input = fixture(`${marker} 원본`);
  const originalWeapon = weapons.find((entry) => entry.ascensions.some((phase) => phase.phase === 6 && phase.maxLevel === 90))!;
  const replacementWeapon = weapons.find((entry) => entry.id !== originalWeapon.id && Math.max(...entry.ascensions.map((phase) => phase.maxLevel)) === 70)!;
  expect(originalWeapon).toBeDefined();
  expect(replacementWeapon).toBeDefined();
  expect(replacementWeapon.id).not.toBe(originalWeapon.id);
  Object.assign(input.fields, { weaponId: originalWeapon.id, weapon: originalWeapon.name, weaponPhase: "6", targetWeaponPhase: "6", weaponLevel: "90", weaponRank: "5" });
  try {
    const created = await createRecord(request, input);
    await page.goto(workspaceUrl);
    await selectBuild(page, input.title);
    const title = `${marker} 수정한 공명자 빌드`;
    await panel(page).getByRole("textbox", { name: "빌드 이름", exact: true }).fill(title);
    await expect(panel(page).getByRole("spinbutton", { name: "무기 레벨", exact: true })).toHaveValue("90");
    await expect(panel(page).getByRole("spinbutton", { name: "무기 공명 단계", exact: true })).toHaveValue("5");
    await chooseWeapon(page, replacementWeapon.name);
    await expect(panel(page).getByRole("spinbutton", { name: "무기 레벨", exact: true })).toHaveValue("1");
    await expect(panel(page).getByRole("spinbutton", { name: "무기 공명 단계", exact: true })).toHaveValue("1");
    await panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true }).fill("에코 → 공명 스킬 → 반주 교대. 공명 에너지가 부족하면 한 차례 더 공격.");
    await openTab(page, "육성·재료");
    await expect(panel(page).getByRole("combobox", { name: "무기 현재 돌파", exact: true })).toHaveText(/^0단계 · 최대 Lv\.\d+$/);
    await expect(panel(page).getByRole("combobox", { name: "무기 목표 돌파", exact: true })).toHaveText(/^0단계 · 최대 Lv\.\d+$/);
    await panel(page).getByRole("spinbutton", { name: `${skill.name} 목표`, exact: true }).fill("4");
    const material = panel(page).locator("[data-wuwa-material]").first().getByLabel(/배정 수량$/);
    await material.fill("2");
    await openTab(page, "에코 연구");
    await panel(page).getByRole("button", { name: "보관 에코 1 편집", exact: true }).click();
    const candidate = page.getByRole("dialog", { name: "에코 후보 편집", exact: true });
    await candidate.getByRole("textbox", { name: "후보 이름", exact: true }).fill("주력 에코 · 치명타 비교");
    await candidate.getByRole("textbox", { name: "치명타 확률 (%)", exact: true }).fill("10.5");
    await candidate.getByRole("button", { name: "후보 변경 적용", exact: true }).click();
    await expect(candidate).toBeHidden();
    const beforeSave = (await readRecords(request)).find((record) => record.id === created.id)!;
    expect(beforeSave).toEqual(created);
    const updated = await save(page, "PATCH");
    expect(updated.id).toBe(created.id);
    expect(updated.title).toBe(title);
    expect(updated.fields).toMatchObject({ weaponId: replacementWeapon.id, weaponLevel: "1", weaponRank: "1", weaponPhase: "0", targetWeaponPhase: "0" });
    expect(updated.tables.skillTargets).toContainEqual({ skillId: skill.id, current: "1", target: "4" });
    expect(updated.tables.trainingInventory.some((row) => row.owned === "2")).toBe(true);
    expect(updated.tables.echoCandidates[0]).toMatchObject({ id: input.tables.echoCandidates[0].id, name: "주력 에코 · 치명타 비교", critRate: "10.5" });
    expect(updated.tables.equippedEchoes).toEqual(input.tables.equippedEchoes);
    expect(updated.tables.rotation).toEqual(input.tables.rotation);
    expect(updated.notes).toContain("공명 에너지");
    expect((await readRecords(request)).find((record) => record.id === created.id)).toEqual(updated);
    const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === endpoint && response.request().method() === "GET");
    await hub(page).getByRole("button", { name: "저장한 내용 불러오기", exact: true }).click();
    expect((await loaded).ok()).toBe(true);
    await page.reload();
    await selectBuild(page, title);
    await expect(panel(page).getByRole("combobox", { name: "무기 선택", exact: true })).toContainText(replacementWeapon.name);
    await expect(panel(page).getByRole("spinbutton", { name: "무기 레벨", exact: true })).toHaveValue("1");
    await expect(panel(page).getByRole("spinbutton", { name: "무기 공명 단계", exact: true })).toHaveValue("1");
    await expect(panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true })).toHaveValue(updated.notes);
    await openTab(page, "육성·재료");
    await expect(panel(page).getByRole("combobox", { name: "무기 현재 돌파", exact: true })).toHaveText(/^0단계 · 최대 Lv\.\d+$/);
    await expect(panel(page).getByRole("combobox", { name: "무기 목표 돌파", exact: true })).toHaveText(/^0단계 · 최대 Lv\.\d+$/);
    await expect(panel(page).getByRole("spinbutton", { name: `${skill.name} 목표`, exact: true })).toHaveValue("4");
    await expect(panel(page).locator("[data-wuwa-material]").first().getByLabel(/배정 수량$/)).toHaveValue("2");
    await openTab(page, "에코 연구");
    await expect(panel(page).getByRole("heading", { name: "주력 에코 · 치명타 비교", exact: true })).toBeVisible();
  } finally { await cleanupRecords(request, marker); }
});

test("creates a new build from a catalog character with one explicit POST", async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const marker = markerFor(info, "CREATE");
  try {
    let writes = 0;
    page.on("request", (entry) => { if (new URL(entry.url()).pathname.startsWith(endpoint) && entry.method() !== "GET") writes++; });
    const initiallyEmpty = (await readRecords(request)).length === 0;
    await page.goto(workspaceUrl);
    if (initiallyEmpty) {
      await openTab(page, "내 빌드");
      await expect(panel(page).getByRole("heading", { name: "관리할 빌드를 선택하세요", exact: true })).toBeVisible();
      await expect(panel(page)).toContainText("아직 저장한 빌드가 없습니다. 도감과 공략 도구는 빌드 없이도 이용할 수 있습니다.");
      await expect(panel(page).getByRole("button", { name: "새 빌드", exact: true })).toBeEnabled();
      await assertLayout(page);
      await capture(page, info, "new-build-empty-state");
    } else info.annotations.push({ type: "ui-evidence", description: "Empty build state unverified: existing user records were preserved." });
    await openTab(page, "도감");
    await panel(page).getByRole("textbox", { name: "공명자 검색", exact: true }).fill(character.name);
    await panel(page).getByRole("button", { name: `${character.name} 상세 보기`, exact: true }).click();
    const detail = page.getByRole("dialog", { name: character.name, exact: true });
    await expect(detail.getByRole("heading", { name: "공명 스킬", exact: true })).toBeVisible();
    await detail.getByRole("button", { name: "이 공명자로 빌드 만들기", exact: true }).click();
    await expect(detail).toBeHidden();
    await panel(page).getByRole("textbox", { name: "빌드 이름", exact: true }).fill(marker);
    await chooseWeapon(page, weapons[0].name);
    await panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true }).fill("도감에서 시작한 새 육성 계획");
    expect(writes).toBe(0);
    const created = await save(page, "POST");
    expect(writes).toBe(1);
    expect(created.fields).toMatchObject({ resonatorId: character.id, weaponId: weapons[0].id });
    expect(created.fields.clientId).toMatch(/^[\da-f-]{36}$/i);
    expect((await readRecords(request)).filter((record) => record.fields.clientId === created.fields.clientId)).toEqual([created]);
    await page.reload();
    await selectBuild(page, marker);
    await expect(panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true })).toHaveValue("도감에서 시작한 새 육성 계획");
  } finally { await cleanupRecords(request, marker); }
});

test("preserves legacy weapon and chain text when first linking a catalog character", async ({ page, browser, request }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Legacy behavior and explicit Galaxy Fold contexts run once");
  test.setTimeout(150_000);
  const marker = markerFor(info, "LEGACY");
  const legacyWeapon = "가을의 무늬 · Lv90 · 공명3";
  const linkedCharacter = catalog.characters.find((entry) => entry.name === "양양")!;
  const input = createWuwaBuild(undefined, catalog.version);
  input.title = `${marker} 기존 텍스트 빌드`;
  Object.assign(input.fields, { resonatorId: "", weaponId: "", resonator: "양양", weapon: legacyWeapon, chain: "2돌" });
  const assertLegacy = async (view: Page) => {
    await expect(panel(view).getByText(`기존 무기 기록: ${legacyWeapon}`, { exact: true })).toBeVisible();
    await expect(panel(view).getByRole("combobox", { name: "공명 체인", exact: true })).toHaveText("기존 기록 확인");
    await expect(panel(view).getByRole("combobox", { name: "공명 체인", exact: true })).not.toHaveText("0단계");
    await expect(panel(view).getByText("기존 공명 체인 기록: 2돌", { exact: true })).toBeVisible();
  };
  try {
    const created = await createRecord(request, input);
    await page.goto(workspaceUrl);
    await selectBuild(page, input.title);
    await assertLegacy(page);
    await panel(page).getByRole("combobox", { name: "공명자 선택", exact: true }).click();
    await page.getByPlaceholder("공명자 검색", { exact: true }).fill(linkedCharacter.name);
    await page.getByRole("option", { name: new RegExp(`^${escape(linkedCharacter.name)}(?: |$)`) }).first().click();
    await expect(panel(page).getByRole("combobox", { name: "공명자 선택", exact: true })).toContainText(linkedCharacter.name);
    await assertLegacy(page);
    const linked = await save(page, "PATCH");
    expect(linked.id).toBe(created.id);
    expect(linked.fields).toMatchObject({ resonatorId: linkedCharacter.id, resonator: linkedCharacter.name, weaponId: "", weapon: legacyWeapon, chain: "2돌" });
    expect((await readRecords(request)).find((record) => record.id === created.id)).toEqual(linked);
    await page.reload();
    await selectBuild(page, input.title);
    await assertLegacy(page);

    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: info.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        let writes = 0;
        view.on("request", (entry) => { if (new URL(entry.url()).pathname.startsWith(endpoint) && entry.method() !== "GET") writes++; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        if (profile.name.startsWith("fold-")) expect(await view.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
        await selectBuild(view, input.title);
        await assertLegacy(view);
        await assertLayout(view);
        const weaponField = panel(view).getByRole("combobox", { name: "무기 선택", exact: true }).locator("..");
        await capture(view, info, `${profile.name}-linked-before-chain-normalization`, weaponField);
        const textRows = [panel(view).getByText(`기존 무기 기록: ${legacyWeapon}`, { exact: true }), panel(view).getByText("기존 공명 체인 기록: 2돌", { exact: true })];
        for (const row of [...textRows, panel(view).getByText("무기 선택", { exact: true }), panel(view).getByText("공명 체인", { exact: true })]) {
          await expect(row).toBeInViewport();
          expect(await row.evaluate((element) => {
            const box = element.getBoundingClientRect(), parent = element.parentElement!.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1
              && box.left >= parent.left - 1 && box.right <= parent.right + 1 && box.top >= parent.top - 1 && box.bottom <= parent.bottom + 1
              && element.scrollWidth <= element.clientWidth;
          })).toBe(true);
        }
        const boxes = await Promise.all(textRows.map((row) => row.boundingBox()));
        expect(boxes.every(Boolean)).toBe(true);
        expect(boxes.some((a, index) => boxes.slice(index + 1).some((b) => a && b && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1))).toBe(false);
        expect(writes).toBe(0);
      } finally { await context.close(); }
    }

    await panel(page).getByRole("combobox", { name: "공명 체인", exact: true }).click();
    await page.getByRole("option", { name: "2단계", exact: true }).click();
    await expect(panel(page).getByRole("combobox", { name: "공명 체인", exact: true })).toHaveText("2단계");
    await expect(panel(page).getByText("기존 공명 체인 기록: 2돌", { exact: true })).toHaveCount(0);
    const normalized = await save(page, "PATCH");
    expect(normalized.fields).toMatchObject({ resonatorId: linkedCharacter.id, weaponId: "", weapon: legacyWeapon, chain: "2" });
    expect((await readRecords(request)).find((record) => record.id === created.id)).toEqual(normalized);
  } finally { await cleanupRecords(request, marker); }
});

test("keeps failed drafts through tab switches and explicit recovery without automatic records requests", async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const marker = markerFor(info, "RECOVERY");
  page.on("dialog", (dialog) => dialog.accept());
  try {
    const input = fixture(`${marker} 원본`);
    const record = await createRecord(request, input);
    await page.goto(workspaceUrl);
    await selectBuild(page, input.title);
    const title = `${marker} 저장 실패 후 보존한 초안`;
    await panel(page).getByRole("textbox", { name: "빌드 이름", exact: true }).fill(title);
    await panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true }).fill("복구할 로테이션 · 저장 실패해도 보존");
    const routePattern = `**${endpoint}/${record.id}`;
    await page.route(routePattern, (route) => route.request().method() === "PATCH" ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "TEMPORARY_UNAVAILABLE" }) }) : route.continue());
    const failed = page.waitForResponse((response) => new URL(response.url()).pathname === `${endpoint}/${record.id}` && response.request().method() === "PATCH");
    await hub(page).getByRole("button", { name: "변경사항 저장", exact: true }).click();
    expect((await failed).status()).toBe(503);
    await expect(hub(page).getByRole("alert")).toContainText("초안");
    await expect(panel(page).getByRole("textbox", { name: "빌드 이름", exact: true })).toHaveValue(title);
    let automaticRequests = 0;
    page.on("request", (entry) => { if (new URL(entry.url()).pathname.startsWith(endpoint)) automaticRequests++; });
    for (const name of tabNames) await openTab(page, name);
    await page.waitForTimeout(1_100);
    expect(automaticRequests).toBe(0);
    await page.reload();
    const recovery = page.getByRole("alertdialog", { name: "저장하지 않은 명조 초안을 복구할까요?", exact: true });
    await expect(recovery).toBeVisible();
    const path = info.outputPath("failed-draft-recovery.png");
    await page.screenshot({ path, fullPage: false });
    await info.attach("failed-draft-recovery", { path, contentType: "image/png" });
    await recovery.getByRole("button", { name: "초안 복구", exact: true }).click();
    await expect(panel(page).getByRole("textbox", { name: "빌드 이름", exact: true })).toHaveValue(title);
    await expect(panel(page).getByRole("textbox", { name: "빌드 공략 메모", exact: true })).toHaveValue("복구할 로테이션 · 저장 실패해도 보존");
    expect((await readRecords(request)).find((entry) => entry.id === record.id)?.title).toBe(input.title);
    await page.unroute(routePattern);
    const persisted = await save(page, "PATCH");
    expect(persisted.title).toBe(title);
  } finally { await cleanupRecords(request, marker); }
});

test("contains populated tabs, catalog images and character details at web and Galaxy Fold viewports", async ({ page, browser, request }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Explicit web and Galaxy Fold contexts run once");
  test.setTimeout(240_000);
  const marker = markerFor(info, "VISUAL");
  try {
    const input = fixture(`${marker} 긴 이름의 공명자 빌드 · 주력 팀 로테이션과 육성 재료 비교`);
    await createRecord(request, input);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop-1280", allTabs: true, options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-639", allTabs: false, options: { viewport: { width: 639, height: 900 }, deviceScaleFactor: 1 } },
      { name: "web-640", allTabs: false, options: { viewport: { width: 640, height: 900 }, deviceScaleFactor: 1 } },
      { name: "fold-cover-344", allTabs: true, options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 }, screen: { width: 344, height: 882 }, deviceScaleFactor: 1 } },
      { name: "fold-main-690", allTabs: true, options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 }, screen: { width: 690, height: 829 }, deviceScaleFactor: 1 } },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: info.project.use.baseURL, storageState });
      try {
        const view = await context.newPage();
        let recordsRequests = 0;
        view.on("request", (entry) => { if (new URL(entry.url()).pathname.startsWith(endpoint)) recordsRequests++; });
        await view.goto(workspaceUrl);
        expect(await view.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        await expect(topTabs(view).getByRole("tab")).toHaveText([...tabNames]);
        if (profile.name.startsWith("fold-")) expect(await view.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
        await selectBuild(view, input.title);
        if (profile.allTabs) {
          for (const name of tabNames) {
            await openTab(view, name);
            await assertLayout(view);
            if (name === "내 빌드") {
              // This short name and metadata must stay readable beside the portrait.
              // The original cover layout squeezed both into one-character columns.
              for (const selector of ["[data-wuwa-build-name]", "[data-wuwa-build-meta]"]) {
                expect(await panel(view).locator(selector).evaluate((element) => {
                  const range = document.createRange(); range.selectNodeContents(element);
                  return range.getBoundingClientRect().height <= Number.parseFloat(getComputedStyle(element).lineHeight) + 1;
                })).toBe(true);
              }
            }
            await capture(view, info, `${profile.name}-${name}-populated`);
            if (name === "육성·재료") {
              const goals = panel(view).locator("section").filter({ has: view.getByRole("heading", { name: "스킬 목표", exact: true }) });
              await capture(view, info, `${profile.name}-skill-targets-populated`, goals);
              await capture(view, info, `${profile.name}-materials-populated`, panel(view).locator("[data-wuwa-material]").first());
            }
          }
        }
        await openTab(view, "도감");
        const categories = hub(view).getByRole("tablist", { name: "명조 도감 분류", exact: true });
        const entries = profile.allTabs ? [
          { category: "공명자", entity: character }, { category: "무기", entity: weapons[0] },
          { category: "에코", entity: catalog.echoes[0] }, { category: "소나타", entity: catalog.sonatas[0] },
        ] : [{ category: "공명자", entity: character }];
        for (const { category, entity } of entries) {
          await categories.getByRole("tab", { name: category, exact: true }).click();
          await panel(view).getByRole("textbox", { name: `${category} 검색`, exact: true }).fill(entity.name);
          const card = panel(view).getByRole("button", { name: `${entity.name} 상세 보기`, exact: true });
          await expect(card).toBeVisible();
          await card.scrollIntoViewIfNeeded();
          await expect(card.getByRole("img", { name: entity.name, exact: true })).toBeVisible();
          await imagesReady(view, card);
          expect(await card.getByRole("img").evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
          await assertLayout(view);
          await capture(view, info, `${profile.name}-catalog-${category}-search`);
          if (category === "공명자" && profile.allTabs) {
            await card.click();
            const dialog = view.getByRole("dialog", { name: character.name, exact: true });
            await expect(dialog).toBeVisible();
            expect(await dialog.evaluate((element) => {
              const box = element.getBoundingClientRect();
              return box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth;
            })).toBe(true);
            await imagesReady(view, dialog);
            const path = info.outputPath(`${profile.name}-character-detail.png`);
            await view.screenshot({ path, fullPage: false, animations: "disabled" });
            await info.attach(`${profile.name}-character-detail`, { path, contentType: "image/png" });
            await dialog.getByRole("button", { name: "Close", exact: true }).click();
            await expect(dialog).toBeHidden();
          }
        }
        expect(recordsRequests).toBe(0);
      } finally { await context.close(); }
    }
  } finally { await cleanupRecords(request, marker); }
});
