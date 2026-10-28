import { devices, expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";

import { createEmptyGameRecord, GAME_PROFILES } from "../../src/modules/game-hub/catalog";
import { MONSTER_HUNTER_CONTROLS, MONSTER_HUNTER_REFERENCES } from "../../src/modules/game-hub/monster-hunter";
import type { GameKey, GameProfile, GameRecord, GameRecordInput } from "../../src/modules/game-hub/types";

test.use({ actionTimeout: 15_000 });

const profileFor = (key: GameKey) => GAME_PROFILES.find((profile) => profile.key === key)!;
const recordsUrl = (key: GameKey) => `/api/v1/game-workspaces/${key}/records`;
const detailsFor = (page: Page) => page.getByRole("region", { name: "선택한 기록", exact: true });
const listFor = (page: Page, profile: GameProfile) => page.getByRole("complementary", { name: `${profile.name} ${profile.key === "rimworld" ? profile.recordPlural : "기록 목록"}` });
const markerFor = (project: string, label: string) => `GAME E2E ${project} ${label} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`;

async function createRecord(request: APIRequestContext, profile: GameProfile, input: GameRecordInput) {
  const response = await request.post(recordsUrl(profile.key), { data: input });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { record: GameRecord }).record;
}

async function readRecords(request: APIRequestContext, key: GameKey) {
  const response = await request.get(recordsUrl(key));
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { records: GameRecord[] }).records;
}

async function cleanupRecords(request: APIRequestContext, key: GameKey, marker: string) {
  // Read the latest revision after goal updates, edits and duplication. Never delete another test's records.
  const owned = (await readRecords(request, key)).filter((record) => record.title.startsWith(marker));
  for (const record of owned) {
    const response = await request.delete(`${recordsUrl(key)}/${record.id}`, { data: { expectedUpdatedAt: record.updatedAt } });
    expect(response.ok()).toBe(true);
  }
}

async function selectRecord(page: Page, profile: GameProfile, title: string) {
  await listFor(page, profile).getByLabel("기록 검색").fill(title);
  const name = profile.key === "rimworld" ? title : new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (사용 중|준비 중|완성|보관)$`);
  await listFor(page, profile).getByRole("button", { name, exact: true }).click();
  await assertRecordCardsFit(listFor(page, profile));
  await expect(detailsFor(page).getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
}

async function saveEditor(page: Page, editor: Locator, key: GameKey, method: "POST" | "PATCH") {
  const saved = page.waitForResponse((response) => response.request().method() === method && new URL(response.url()).pathname.startsWith(recordsUrl(key)));
  await editor.getByRole("button", { name: "저장", exact: true }).click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  await expect(editor).toBeHidden();
  return ((await response.json()) as { record: GameRecord }).record;
}

function populatedFixture(profile: GameProfile, title: string): GameRecordInput {
  const input = createEmptyGameRecord(profile);
  input.title = title;
  input.status = "active";
  input.fields = Object.fromEntries(profile.fields.map((field) => [field.key, field.initialValue ?? (field.inputType === "number" ? String(field.min ?? 0) : field.options?.[0] ?? `${title} ${field.label}`)]));
  input.tables = Object.fromEntries(profile.tables.map((table) => [table.key, [Object.fromEntries(table.columns.map((column) => [column.key, column.initialValue ?? (column.inputType === "number" ? String(column.min ?? 0) : column.options?.[0] ?? `${title} ${table.key} ${column.label}`)]))]]));
  input.notes = `${title} 실전 확인 메모`;
  return input;
}

async function expectLogoLoaded(logo: Locator) {
  await expect(logo).toBeVisible();
  await logo.scrollIntoViewIfNeeded();
  await expect.poll(() => logo.evaluate((element) => {
    const image = element as HTMLImageElement;
    if (!image.complete || !image.naturalWidth || getComputedStyle(image).objectFit !== "contain") return false;
    // A decoded APNG can still display a completely blank initial frame.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 48, 48);
    return context.getImageData(0, 0, 48, 48).data.some((value, index) => index % 4 === 3 && value > 0);
  })).toBe(true);
}

test("loads original workspace logos and square navigation game icons in both themes", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("/games");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => localStorage.setItem("theme", value), theme);
    await page.goto("/games");
    await expect(page.locator("html")).toHaveClass(new RegExp(theme));
    for (const profile of GAME_PROFILES) {
      const card = page.locator("#app-main").getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true });
      await expectLogoLoaded(card.locator("img"));
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`game-logos-${theme}.png`), fullPage: !testInfo.project.use.isMobile });

    const mobile = testInfo.project.use.isMobile;
    if (mobile) await page.getByRole("navigation", { name: "모바일 주 내비게이션" }).getByRole("button", { name: "더보기" }).click();
    const navigation = mobile
      ? page.getByRole("dialog", { name: "BASE 메뉴" })
      : page.getByRole("navigation", { name: "주 내비게이션", exact: true });
    for (const profile of GAME_PROFILES) {
      const link = navigation.getByRole("link", { name: profile.name, exact: true });
      const icon = link.locator(`img[data-game-icon="${profile.key}"]`);
      await expect(icon).toHaveAttribute("src", `/images/games/icons/${profile.key}.png`);
      await expect(icon).toHaveAttribute("alt", "");
      await expectLogoLoaded(icon);
      expect(await link.evaluate((element) => {
        const image = element.querySelector("img")!.getBoundingClientRect();
        const label = element.lastElementChild!.getBoundingClientRect();
        return image.width === image.height && image.width > 0
          && image.right <= label.left && label.right <= element.getBoundingClientRect().right;
      })).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath(`game-logo-menu-${theme}.png`) });
    for (const profile of GAME_PROFILES) {
      await page.goto(`/games/workspaces/${profile.key}`);
      for (const logo of await page.locator("#app-main img[data-game-logo]").all()) await expectLogoLoaded(logo);
      await assertNoOverflow(page);
    }
  }
});

test("opens six specialized spaces and keeps game notebooks separate", async ({ page }) => {
  await page.goto("/games");
  const main = page.locator("#app-main");
  await expect(main.getByRole("heading", { level: 1, name: "게임 허브" })).toBeVisible();
  for (const profile of GAME_PROFILES) {
    const link = main.getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true });
    await expect(link).toHaveAttribute("href", `/games/workspaces/${profile.key}`);
    await expect(link).toBeVisible();
    await expectLogoLoaded(link.locator("img"));
  }
  await expect(main.getByRole("link", { name: /전용 페이지$/ })).toHaveCount(6);
  await main.getByRole("link", { name: "게임 노트북", exact: true }).click();
  await expect(page).toHaveURL(/\/games\/notebooks$/);
  await expect(main.getByRole("heading", { level: 1, name: "게임 노트북" })).toBeVisible();
  await main.getByRole("link", { name: "게임 허브", exact: true }).click();
  await expect(page).toHaveURL(/\/games$/);
});

test("renders all three Monster Hunter reference builds with equipment, combos and keyboard controls", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/games/workspaces/monster-hunter");
  const profile = profileFor("monster-hunter");
  const list = listFor(page, profile);
  const details = detailsFor(page);
  for (const reference of MONSTER_HUNTER_REFERENCES) {
    await list.getByRole("button").filter({ hasText: reference.label }).click();
    await expect(details.getByRole("heading", { name: reference.record.title, exact: true })).toBeVisible();
    await details.getByRole("tab", { name: "장비 · 장식주", exact: true }).click();
    const equipment = details.getByRole("tabpanel");
    for (const value of Object.values(reference.record.fields)) await expect(equipment).toContainText(value);
    const rows = equipment.getByRole("row");
    await expect(rows).toHaveCount(reference.record.tables.equipment.length + 1);
    for (const [index, row] of reference.record.tables.equipment.entries()) {
      for (const value of Object.values(row)) await expect(rows.nth(index + 1)).toContainText(value);
    }
    await details.getByRole("tab", { name: "상황별 콤보", exact: true }).click();
    const combos = details.getByRole("tabpanel").getByRole("listitem");
    await expect(combos).toHaveCount(reference.record.tables.combos.length);
    for (const [index, row] of reference.record.tables.combos.entries()) {
      for (const value of Object.values(row)) await expect(combos.nth(index)).toContainText(value);
      await expect(combos.nth(index).locator("kbd")).toHaveText(row.input);
    }
    await details.getByRole("tab", { name: "키마 조작", exact: true }).click();
    const controls = details.getByRole("tabpanel");
    for (const control of MONSTER_HUNTER_CONTROLS) {
      await expect(controls.locator("kbd", { hasText: control.input }).filter({ hasText: new RegExp(`^${control.input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })).toBeVisible();
      await expect(controls).toContainText(control.action);
    }
    await details.getByRole("tab", { name: "운용 메모", exact: true }).click();
    await expect(details.getByRole("tabpanel")).toContainText(reference.record.notes);
    await expect(details.getByRole("link", { name: reference.sourceLabel, exact: true })).toHaveAttribute("href", reference.sourceUrl);
    for (const source of reference.sources) await expect(details.getByRole("link", { name: source.label, exact: true })).toHaveAttribute("href", source.url);
  }
});

test("imports a Monster Hunter reference and persists goals, edits, duplication, deletion and archive filters", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const profile = profileFor("monster-hunter");
  const marker = markerFor(testInfo.project.name, "MH");
  try {
    await page.goto("/games");
    const hubCard = page.locator("#app-main").getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true });
    const hubCount = hubCard.locator("span.tabular-nums");
    const initialCount = Number(await hubCount.innerText());
    await hubCard.click();
    await listFor(page, profile).getByRole("button").filter({ hasText: MONSTER_HUNTER_REFERENCES[0].label }).click();
    await detailsFor(page).getByRole("button", { name: "내 세팅으로 저장" }).click();
    let editor = page.getByRole("dialog", { name: "세팅 만들기" });
    await editor.getByLabel("세팅 이름").fill(marker);
    await editor.getByRole("tab", { name: "준비 목표", exact: true }).click();
    await editor.getByRole("button", { name: "목표 추가" }).click();
    await editor.getByLabel("필요한 준비").fill(`${marker} 호석 확보`);
    const created = await saveEditor(page, editor, profile.key, "POST");
    await page.goBack();
    await expect(page).toHaveURL(/\/games$/);
    await expect(hubCount).toHaveText(String(initialCount + 1));
    await hubCard.click();
    await expect(page).toHaveURL(`/games/workspaces/${profile.key}`);
    await page.reload();
    await selectRecord(page, profile, marker);
    await expect(detailsFor(page)).toContainText("전조의 프로페네시스");
    await detailsFor(page).getByRole("tab", { name: "준비 목표", exact: true }).click();
    const goal = detailsFor(page).getByRole("checkbox", { name: `${marker} 호석 확보 완료`, exact: true });
    await expect(goal).not.toBeChecked();
    const changed = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === `${recordsUrl(profile.key)}/${created.id}`);
    await goal.click();
    expect((await changed).ok()).toBe(true);
    await expect(goal).toBeChecked();
    await page.reload();
    await selectRecord(page, profile, marker);
    await detailsFor(page).getByRole("tab", { name: "준비 목표", exact: true }).click();
    await expect(goal).toBeChecked();
    await expect(detailsFor(page).getByRole("progressbar", { name: "준비 목표 진행률" })).toHaveAttribute("aria-valuenow", "100");

    await detailsFor(page).getByRole("button", { name: "수정", exact: true }).click();
    editor = page.getByRole("dialog", { name: "세팅 수정" });
    await editor.getByLabel("세팅 이름").fill(`${marker} 보관본`);
    await editor.getByRole("combobox", { name: "진행 상태", exact: true }).click();
    await page.getByRole("option", { name: "보관", exact: true }).click();
    await saveEditor(page, editor, profile.key, "PATCH");
    await detailsFor(page).getByRole("button", { name: "기록 복제" }).click();
    editor = page.getByRole("dialog", { name: "세팅 만들기" });
    await expect(editor.getByLabel("세팅 이름")).toHaveValue(`${marker} 보관본 (복사)`);
    const copy = await saveEditor(page, editor, profile.key, "POST");
    expect(copy.id).not.toBe(created.id);
    await detailsFor(page).getByRole("button", { name: "기록 삭제" }).click();
    await page.getByRole("alertdialog", { name: "이 기록을 삭제할까요?" }).getByRole("button", { name: "삭제", exact: true }).click();
    await expect(listFor(page, profile).getByRole("button", { name: `${marker} 보관본 (복사) 보관`, exact: true })).toHaveCount(0);
    await listFor(page, profile).getByLabel("기록 검색").fill(marker);
    await listFor(page, profile).getByRole("combobox", { name: "진행 상태 필터" }).click();
    await page.getByRole("option", { name: "사용 중", exact: true }).click();
    await expect(listFor(page, profile).getByText("검색 조건에 맞는 기록이 없습니다.")).toBeVisible();
    await listFor(page, profile).getByRole("combobox", { name: "진행 상태 필터" }).click();
    await page.getByRole("option", { name: "보관", exact: true }).click();
    await expect(listFor(page, profile).getByRole("button", { name: `${marker} 보관본 보관`, exact: true })).toBeVisible();
    await page.reload();
    const persisted = (await readRecords(page.request, profile.key)).filter((record) => record.title.startsWith(marker));
    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({ id: created.id, status: "archived", title: `${marker} 보관본` });
    expect(persisted[0].tables.goals[0].state).toBe("완료");
    await selectRecord(page, profile, `${marker} 보관본`);
    await detailsFor(page).getByRole("button", { name: "기록 삭제" }).click();
    const deletion = page.waitForResponse((response) => response.request().method() === "DELETE" && new URL(response.url()).pathname === `${recordsUrl(profile.key)}/${created.id}`);
    await page.getByRole("alertdialog", { name: "이 기록을 삭제할까요?" }).getByRole("button", { name: "삭제", exact: true }).click();
    expect((await deletion).ok()).toBe(true);
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/games$/);
    await expect(hubCount).toHaveText(String(initialCount));
  } finally {
    await cleanupRecords(page.request, profile.key, marker);
  }
});

for (const profile of GAME_PROFILES.filter((profile) => profile.key !== "monster-hunter")) {
  test(`renders ${profile.name} fields and its specialized timeline from a saved record`, async ({ page }, testInfo) => {
    const marker = markerFor(testInfo.project.name, profile.key);
    const input = populatedFixture(profile, marker);
    try {
      await createRecord(page.request, profile, input);
      await page.goto(`/games/workspaces/${profile.key}${["fate-grand-order", "arknights", "limbus-company", "wuthering-waves"].includes(profile.key) ? "?view=records" : ""}`);
      await expect(page.getByRole("heading", { level: 1, name: profile.name, exact: true })).toBeVisible();
      await selectRecord(page, profile, marker);
      const details = detailsFor(page);
      const primary = profile.tables.find((table) => table.key === profile.primaryTable)!;
      const secondary = profile.tables.find((table) => table.key === profile.secondaryTable);
      await expect(details.getByRole("tab", { name: primary.label, exact: true })).toHaveAttribute("aria-selected", "true");
      for (const field of profile.fields) {
        await expect(details.getByRole("tabpanel")).toContainText(field.label);
        await expect(details.getByRole("tabpanel")).toContainText(input.fields[field.key]);
      }
      for (const value of Object.values(input.tables[primary.key][0])) await expect(details.getByRole("tabpanel")).toContainText(value);
      if (secondary) {
        await details.getByRole("tab", { name: secondary.label, exact: true }).click();
        await expect(details.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1);
        for (const value of Object.values(input.tables[secondary.key][0])) await expect(details.getByRole("tabpanel")).toContainText(value);
      }
      await page.reload();
      await selectRecord(page, profile, marker);
      await expect(details.getByRole("tab", { name: primary.label, exact: true })).toHaveAttribute("aria-selected", "true");
    } finally {
      await cleanupRecords(page.request, profile.key, marker);
    }
  });
}

test("RimWorld keeps only mod configuration controls and preserves retired gameplay data", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "General web viewports run once independently of device profiles");
  test.setTimeout(120_000);
  const profile = profileFor("rimworld");
  const marker = markerFor(testInfo.project.name, "RIMWORLD MODS");
  const legacyFields = { seed: "기존 월드 시드", difficulty: "철인 · 극한", storyteller: "카산드라 클래식" };
  const legacyTables = {
    journal: [{ day: "12일", event: "기존 습격 일지", action: "방어 성공" }],
    colonists: [{ name: "기존 정착민", role: "의사", skills: "의학 12", condition: "건강" }],
    goals: [{ target: "기존 방어 준비", state: "완료" }],
  };
  const legacyNotes = "기존 생존 메모와 출처는 숨겨도 보존";
  try {
    const originals: GameRecord[] = [];
    for (const status of ["complete", "archived"] as const) {
      originals.push(await createRecord(page.request, profile, {
        ...createEmptyGameRecord(profile), title: `${marker} ${status}`, status,
        fields: { version: "1.5", dlc: "Royalty", ...legacyFields },
        tables: { mods: [{ name: "편의성 모드 · 긴 이름과 의존성 확인", version: "1.5", order: "1", notes: "Harmony 다음에 로드 · 충돌 설정 확인", packageId: "author.legacy.mod" }], ...legacyTables },
        notes: legacyNotes,
      }));
    }
    for (const [index, viewport] of [{ width: 1280, height: 900 }, { width: 360, height: 800 }].entries()) {
      await page.setViewportSize(viewport);
      await page.goto("/games/workspaces/rimworld");
      const actualViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      expect(actualViewport).toEqual(viewport);
      await testInfo.attach(`rimworld-viewport-${viewport.width}.json`, { body: JSON.stringify({ requested: viewport, actual: actualViewport }), contentType: "application/json" });
      const workspace = page.locator('[data-game-workspace="rimworld"]');
      const list = listFor(page, profile);
      await list.getByLabel("기록 검색").fill(marker);
      for (const original of originals) await expect(list.getByRole("button", { name: original.title, exact: true })).toBeVisible();
      for (const label of ["진행 상태 필터", "현재 플레이", "준비 완료", "저장한 기록", "사용 중", "보관", "완성"]) {
        await expect(workspace.getByText(label, { exact: true })).toHaveCount(0);
      }
      await expect(workspace.getByRole("button", { name: "자유 페이지", exact: true })).toBeEnabled();
      await selectRecord(page, profile, originals[index].title);
      const details = detailsFor(page);
      await expect(details.getByRole("tab")).toHaveText(["모드 · 로드 순서"]);
      await expect(details).toContainText("author.legacy.mod");
      await expect(details).not.toContainText(legacyNotes);
      for (const field of Object.values(legacyFields)) await expect(details).not.toContainText(field);
      await assertNoOverflow(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath(`rimworld-overview-${viewport.width}.png`), fullPage: true });
      await details.screenshot({ path: testInfo.outputPath(`rimworld-populated-mods-${viewport.width}.png`) });
      if (viewport.width === 360) {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.screenshot({ path: testInfo.outputPath("rimworld-mod-details-bottom-360.png") });
      }

      await details.getByRole("button", { name: "수정", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "모드 구성 수정", exact: true });
      await expect(editor.getByRole("tab")).toHaveText(["기본 정보", "모드 · 로드 순서"]);
      for (const label of ["진행 상태", "월드 시드 · 정착지", "난이도 · 저장 방식", "이야기꾼 · 시나리오", "운용 메모와 출처"]) {
        await expect(editor.getByLabel(label, { exact: true })).toHaveCount(0);
      }
      await editor.getByLabel("게임 버전", { exact: true }).fill("1.6");
      await editor.getByLabel("사용 DLC", { exact: true }).fill("Royalty, Biotech");
      const saved = await saveEditor(page, editor, profile.key, "PATCH");
      expect(saved.fields).toEqual({ version: "1.6", dlc: "Royalty, Biotech", ...legacyFields });
      expect(saved.tables).toEqual(originals[index].tables);
      expect(saved.notes).toBe(legacyNotes);
      expect(saved.status).toBe(originals[index].status);
      const persisted = (await readRecords(page.request, profile.key)).find((record) => record.id === saved.id)!;
      expect(persisted).toEqual(saved);

      await page.getByRole("button", { name: "새 모드 구성", exact: true }).click();
      const newEditor = page.getByRole("dialog", { name: "모드 구성 만들기", exact: true });
      await expect(newEditor.getByRole("tab")).toHaveText(["기본 정보", "모드 · 로드 순서"]);
      await expect(newEditor.getByRole("button", { name: "저장", exact: true })).toBeDisabled();
      await page.screenshot({ path: testInfo.outputPath(`rimworld-new-editor-${viewport.width}.png`), animations: "disabled" });
      await newEditor.getByLabel("모드 구성 이름", { exact: true }).fill(`${marker} new ${viewport.width}`);
      await newEditor.getByLabel("게임 버전", { exact: true }).fill("1.6");
      await newEditor.getByLabel("사용 DLC", { exact: true }).fill("Biotech");
      await newEditor.getByRole("tab", { name: "모드 · 로드 순서", exact: true }).click();
      await newEditor.getByRole("button", { name: "모드 추가", exact: true }).click();
      const mod = newEditor.getByRole("group", { name: "모드 1", exact: true });
      for (const [label, value] of [["모드", "편의성 모드"], ["버전", "1.6"], ["로드 순서", "1"], ["의존성 · 설정", "Harmony 다음에 로드"], ["Package ID", "author.new.mod"]]) {
        await mod.getByLabel(label, { exact: true }).fill(value);
      }
      await expect(mod.getByRole("button", { name: "모드 1 위로", exact: true })).toBeDisabled();
      await expect(mod.getByRole("button", { name: "모드 1 아래로", exact: true })).toBeDisabled();
      expect(await newEditor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await assertNoOverflow(page);
      await mod.getByLabel("모드", { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`rimworld-new-mod-row-${viewport.width}.png`) });
      if (viewport.width === 360) {
        await mod.getByLabel("Package ID", { exact: true }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath("rimworld-new-mod-row-bottom-360.png") });
      }
      const created = await saveEditor(page, newEditor, profile.key, "POST");
      expect(created.fields).toEqual({ version: "1.6", dlc: "Biotech" });
      expect(created.tables).toEqual({ mods: [{ name: "편의성 모드", version: "1.6", order: "1", notes: "Harmony 다음에 로드", packageId: "author.new.mod" }] });
      expect(created.notes).toBe("");
      await page.reload();
      await selectRecord(page, profile, created.title);
      await expect(detailsFor(page)).toContainText("author.new.mod");
    }
  } finally {
    await cleanupRecords(page.request, profile.key, marker);
  }
});

test("creates an FGO party and adds servant and turn rows through the editor", async ({ page }, testInfo) => {
  const profile = profileFor("fate-grand-order");
  const marker = markerFor(testInfo.project.name, "FGO FORM");
  try {
    await page.goto(`/games/workspaces/${profile.key}?view=records`);
    await page.getByRole("button", { name: `새 ${profile.recordLabel}`, exact: true }).click();
    const editor = page.getByRole("dialog", { name: `${profile.recordLabel} 만들기` });
    await expect(editor.getByRole("button", { name: "저장", exact: true })).toBeDisabled();
    await editor.getByLabel(`${profile.recordLabel} 이름`).fill(marker);
    await editor.getByLabel("퀘스트 · 노드").fill("90++ 세 웨이브");
    await editor.getByRole("tab", { name: "서번트 · 예장 편성", exact: true }).click();
    await editor.getByRole("button", { name: "서번트 추가", exact: true }).click();
    const servant = editor.getByRole("group", { name: "서번트 7", exact: true });
    await servant.getByLabel("자리", { exact: true }).fill("교대 서포트");
    await servant.getByLabel("서번트", { exact: true }).fill("캐스터 알트리아");
    await servant.getByLabel("보구 레벨").fill("2");
    await servant.getByLabel("스킬 레벨").fill("10 / 10 / 10");
    await servant.getByLabel("개념예장").fill("풀돌 예장");
    await editor.getByRole("tab", { name: "턴별 행동", exact: true }).click();
    await editor.getByRole("button", { name: "턴 추가", exact: true }).click();
    const turn = editor.getByRole("group", { name: "턴 4", exact: true });
    await turn.getByLabel("턴 · 웨이브").fill("3턴 보충");
    await turn.getByLabel("행동 순서").fill("오더 체인지 → NP 공급 → 보구");
    await turn.getByLabel("성립 조건").fill("NP 100%, 교대 대상 생존");
    await saveEditor(page, editor, profile.key, "POST");
    await page.reload();
    await selectRecord(page, profile, marker);
    await expect(detailsFor(page).getByRole("tabpanel")).toContainText("캐스터 알트리아");
    await detailsFor(page).getByRole("tab", { name: "턴별 행동", exact: true }).click();
    await expect(detailsFor(page).getByRole("tabpanel")).toContainText("오더 체인지 → NP 공급 → 보구");
    await expect(detailsFor(page).getByRole("tabpanel")).toContainText("NP 100%, 교대 대상 생존");
    const record = (await readRecords(page.request, profile.key)).find((record) => record.title === marker)!;
    expect(record.tables.party.at(-1)).toMatchObject({ servant: "캐스터 알트리아", essence: "풀돌 예장" });
    expect(record.tables.turns.at(-1)).toMatchObject({ turn: "3턴 보충", conditions: "NP 100%, 교대 대상 생존" });
  } finally {
    await cleanupRecords(page.request, profile.key, marker);
  }
});

test("preserves a local draft after a concurrent edit conflict and refreshes the remote record", async ({ page }, testInfo) => {
  const profile = profileFor("arknights");
  const marker = markerFor(testInfo.project.name, "CONFLICT");
  const input = populatedFixture(profile, `${marker} 원본`);
  try {
    const created = await createRecord(page.request, profile, input);
    await page.goto(`/games/workspaces/${profile.key}?view=records`);
    await selectRecord(page, profile, input.title);
    await detailsFor(page).getByRole("button", { name: "수정", exact: true }).click();
    const editor = page.getByRole("dialog", { name: `${profile.recordLabel} 수정` });
    const localTitle = `${marker} 로컬 초안`;
    const remoteTitle = `${marker} 원격 수정`;
    await editor.getByLabel(`${profile.recordLabel} 이름`).fill(localTitle);

    const remote = await page.request.patch(`${recordsUrl(profile.key)}/${created.id}`, {
      data: { ...input, title: remoteTitle, expectedUpdatedAt: created.updatedAt },
    });
    expect(remote.ok()).toBe(true);
    const conflictingSave = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === `${recordsUrl(profile.key)}/${created.id}`);
    await editor.getByRole("button", { name: "저장", exact: true }).click();
    expect((await conflictingSave).status()).toBe(409);
    await expect(editor.getByRole("alert")).toBeVisible();
    await expect(editor.getByRole("alert")).toContainText("입력은 유지됩니다.");
    await expect(editor.getByLabel(`${profile.recordLabel} 이름`)).toHaveValue(localTitle);
    await expect(editor.getByRole("button", { name: "저장", exact: true })).toBeEnabled();

    await editor.getByRole("button", { name: "취소", exact: true }).click();
    const discard = page.getByRole("alertdialog", { name: "작성 중인 내용을 닫을까요?" });
    await discard.getByRole("button", { name: "계속 작성", exact: true }).click();
    await expect(discard).toBeHidden();
    await expect(editor.getByLabel(`${profile.recordLabel} 이름`)).toHaveValue(localTitle);
    await editor.getByRole("button", { name: "취소", exact: true }).click();
    await discard.getByRole("button", { name: "변경 버리기", exact: true }).click();
    await expect(editor).toBeHidden();
    await listFor(page, profile).getByLabel("기록 검색").fill(marker);
    await listFor(page, profile).getByRole("button", { name: "기록 새로고침", exact: true }).click();
    await expect(listFor(page, profile).getByRole("button", { name: `${remoteTitle} 사용 중`, exact: true })).toBeVisible();
    await expect(detailsFor(page).getByRole("heading", { level: 2, name: remoteTitle, exact: true })).toBeVisible();
    const latest = (await readRecords(page.request, profile.key)).find((record) => record.id === created.id)!;
    expect(latest.title).toBe(remoteTitle);
    expect(latest.title).not.toBe(localTitle);
  } finally {
    await cleanupRecords(page.request, profile.key, marker);
  }
});

test("rejects an unknown specialized game key", async ({ page }) => {
  await page.goto("/games/workspaces/unknown-e2e-game");
  // Next's streamed notFound response can use HTTP 200; verify the rendered boundary.
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다", exact: true })).toBeVisible();
  await expect(page.locator("[data-game-workspace]")).toHaveCount(0);
  const api = await page.request.get("/api/v1/game-workspaces/unknown-e2e-game/records");
  expect(api.status()).toBe(404);
});

async function assertRecordCardsFit(list: Locator) {
  await expect.poll(() => list.locator("button[aria-pressed]").evaluateAll((buttons) => buttons.every((button) => {
    const card = button.getBoundingClientRect();
    return Array.from(button.children).every((child) => {
      const content = child.getBoundingClientRect();
      return content.top >= card.top - 1 && content.bottom <= card.bottom + 1
        && content.left >= card.left - 1 && content.right <= card.right + 1;
    });
  }))).toBe(true);
}

async function assertNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function assertTabsFit(tabs: Locator, narrow: boolean) {
  await expect(tabs).toBeVisible();
  await tabs.scrollIntoViewIfNeeded();
  await expect.poll(async () => {
    const geometry = await tabs.getByRole("tab").evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const parent = element.parentElement!.getBoundingClientRect();
      return { top: Math.round(rect.top), width: rect.width, parentWidth: parent.width, fits: rect.left >= parent.left - 1 && rect.right <= parent.right + 1 };
    }));
    return { fits: geometry.every((tab) => tab.fits), wraps: !narrow || new Set(geometry.map((tab) => tab.top)).size > 1, geometry };
  }).toMatchObject({ fits: true, wraps: true });
}

async function verifyResponsiveWorkspace(page: Page, screenshotPath: (name: string) => string, label: string, touch: boolean) {
  await page.goto("/games");
  await expect(page.locator("#app-main").getByRole("link", { name: /전용 페이지$/ })).toHaveCount(6);
  await assertNoOverflow(page);
  // Oversized captures reset Chromium touch emulation; keep device captures within the viewport.
  await page.screenshot({ path: screenshotPath(`game-hub-${label}.png`), fullPage: !touch });
  await page.goto("/games/workspaces/monster-hunter");
  await assertRecordCardsFit(listFor(page, profileFor("monster-hunter")));
  await listFor(page, profileFor("monster-hunter")).getByRole("button").filter({ hasText: MONSTER_HUNTER_REFERENCES[0].label }).click();
  const details = detailsFor(page);
  const tabs = details.getByRole("tablist", { name: "기록 상세 항목" });
  await assertTabsFit(tabs, page.viewportSize()!.width <= 400);
  const equipment = tabs.getByRole("tab", { name: "장비 · 장식주", exact: true });
  await equipment.focus();
  await equipment.press("ArrowRight");
  const combo = tabs.getByRole("tab", { name: "상황별 콤보", exact: true });
  await expect(combo).toBeFocused();
  await expect(combo).toHaveAttribute("aria-selected", "true");
  await assertNoOverflow(page);
  if (touch) {
    await details.scrollIntoViewIfNeeded();
    await page.screenshot({ path: screenshotPath(`game-details-${label}.png`) });
  } else await details.screenshot({ path: screenshotPath(`game-details-${label}.png`) });

  await page.getByRole("button", { name: "새 세팅", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "세팅 만들기" });
  await expect(editor.getByLabel("세팅 이름")).toBeVisible();
  await expect(editor.getByRole("button", { name: "저장", exact: true })).toBeDisabled();
  const editorTabs = editor.getByRole("tablist", { name: "기록 편집 항목" });
  await assertTabsFit(editorTabs, page.viewportSize()!.width <= 400);
  await editor.getByRole("tab", { name: "상황별 콤보", exact: true }).click();
  await editor.getByRole("button", { name: "콤보 추가", exact: true }).click();
  await expect(editor.getByLabel("시작 상태 · 상황")).toBeVisible();
  await expect(editor.getByLabel("입력 순서")).toBeVisible();
  await expect(editor.getByRole("button", { name: "콤보 1 위로", exact: true })).toBeDisabled();
  await expect(editor.getByRole("button", { name: "콤보 1 아래로", exact: true })).toBeDisabled();
  if (touch) {
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    for (const target of [editor.getByRole("button", { name: "취소", exact: true }), editor.getByRole("button", { name: "콤보 1 위로", exact: true }), editor.getByLabel("입력 순서")]) {
      await expect.poll(() => target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return { touchTarget: box.height >= 44 && box.width >= 44, height: box.height, width: box.width, minHeight: style.minHeight, minWidth: style.minWidth };
      })).toMatchObject({ touchTarget: true });
    }
  }
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await assertNoOverflow(page);
  if (touch) await page.screenshot({ path: screenshotPath(`game-editor-${label}.png`) });
  else await editor.screenshot({ path: screenshotPath(`game-editor-${label}.png`) });
  await editor.getByRole("button", { name: "취소", exact: true }).click();
  await page.getByRole("alertdialog", { name: "작성 중인 내용을 닫을까요?" }).getByRole("button", { name: "변경 버리기", exact: true }).click();
  await expect(editor).toBeHidden();
}

test("fits the game hub, record tabs and editor at general web widths", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "General web widths run once independently of device profiles");
  test.setTimeout(90_000);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await verifyResponsiveWorkspace(page, (name) => testInfo.outputPath(name), `web-${width}`, false);
  }
});

test("supports Fold cover and main screens with touch controls", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Galaxy Fold profiles run once");
  test.setTimeout(90_000);
  const storageState = await page.context().storageState();
  for (const [label, device] of [["fold-cover", devices["Galaxy Z Fold 7 Cover"]], ["fold-main", devices["Galaxy Z Fold 7"]]] as const) {
    const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
    try {
      await verifyResponsiveWorkspace(await context.newPage(), (name) => testInfo.outputPath(name), label, true);
    } finally {
      await context.close();
    }
  }
});
