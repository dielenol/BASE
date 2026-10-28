import { devices, expect, test, type APIRequestContext, type Download, type Locator, type Page } from "@playwright/test";

import { createEmptyGameRecord, GAME_PROFILES } from "../../src/modules/game-hub/catalog";
import type { GameKey, GameRecord, GameRecordInput } from "../../src/modules/game-hub/types";

test.use({ actionTimeout: 15_000 });

const profileFor = (key: GameKey) => GAME_PROFILES.find((profile) => profile.key === key)!;
const recordsUrl = (key: GameKey) => `/api/v1/game-workspaces/${key}/records`;
const markerFor = (project: string, label: string) => `UTILITY ${project} ${label} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`;
const editorFor = (dialog: Locator) => dialog.getByRole("region", { name: "유틸 편집", exact: true });
const sectionFor = (dialog: Locator, title: string) => dialog.locator("section").filter({ has: dialog.page().getByRole("heading", { name: title, exact: true }) }).last();

function inputFor(key: GameKey, title: string, patch: { fields?: Record<string, string>; tables?: GameRecordInput["tables"]; notes?: string } = {}): GameRecordInput {
  const empty = createEmptyGameRecord(profileFor(key));
  return { ...empty, title, fields: { ...empty.fields, ...patch.fields }, tables: { ...empty.tables, ...patch.tables }, notes: patch.notes ?? "" };
}

async function createRecord(request: APIRequestContext, key: GameKey, input: GameRecordInput) {
  const response = await request.post(recordsUrl(key), { data: input });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { record: GameRecord }).record;
}

async function readRecords(request: APIRequestContext, key: GameKey) {
  const response = await request.get(recordsUrl(key));
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { records: GameRecord[] }).records;
}

async function cleanupRecords(request: APIRequestContext, key: GameKey, marker: string) {
  for (const record of (await readRecords(request, key)).filter((entry) => entry.title.startsWith(marker))) {
    const response = await request.delete(`${recordsUrl(key)}/${record.id}`, { data: { expectedUpdatedAt: record.updatedAt } });
    expect(response.ok()).toBe(true);
  }
}

async function openUtility(page: Page, key: GameKey, title: string) {
  await page.goto(`/games/workspaces/${key}${["fate-grand-order", "arknights", "limbus-company", "wuthering-waves"].includes(key) ? "?view=records" : ""}`);
  await page.getByRole("button", { name: "전용 유틸", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${profileFor(key).name} 전용 유틸`, exact: true });
  await dialog.getByRole("button", { name: `${title} 유틸 열기`, exact: true }).click();
  await expect(editorFor(dialog).getByLabel("기록 이름", { exact: true })).toHaveValue(title);
  return dialog;
}

async function choose(page: Page, root: Locator, label: string, option: string) {
  await root.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function saveUtility(page: Page, dialog: Locator, key: GameKey) {
  const saved = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.startsWith(`${recordsUrl(key)}/`));
  await dialog.getByRole("button", { name: "유틸 저장", exact: true }).click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  const record = ((await response.json()) as { record: GameRecord }).record;
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "유틸 저장", exact: true })).toBeDisabled();
  return record;
}

async function downloadText(download: Download) {
  const stream = await download.createReadStream();
  if (!stream) throw new Error("Expected a readable downloaded artifact");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

test("Monster Hunter compares explicit skill levels, updates shortages and persists the full record", async ({ page }, testInfo) => {
  const key = "monster-hunter";
  const marker = markerFor(testInfo.project.name, "MH");
  try {
    const input = inputFor(key, `${marker} A`, { fields: { skills: "기존 자유 서술은 그대로 보존" }, tables: {
      skillLevels: [{ name: "공격", level: "2", target: "5" }, { name: "공격", level: "1", target: "5" }],
      decorations: [{ name: "공격주", required: "4", owned: "1" }], materials: [{ name: "광석", required: "2", owned: "5" }],
    } });
    await createRecord(page.request, key, input);
    const otherTitle = `${marker} B`;
    await createRecord(page.request, key, inputFor(key, otherTitle, { tables: { skillLevels: [{ name: "공격", level: "1", target: "5" }] } }));
    let dialog = await openUtility(page, key, input.title);
    await choose(page, dialog, "비교할 저장 세팅 B", otherTitle);
    const summary = sectionFor(dialog, "스킬 A/B 비교");
    await expect(summary.getByRole("row").filter({ hasText: "공격" }).getByRole("cell")).toHaveText(["공격", "3", "1", "+2", "5", "2"]);
    await expect(sectionFor(dialog, "장식주 부족량").getByRole("row").filter({ hasText: "공격주" }).getByRole("cell")).toHaveText(["공격주", "4", "1", "3"]);
    await expect(sectionFor(dialog, "제작 재료 부족량").getByRole("row").filter({ hasText: "광석" }).getByRole("cell")).toHaveText(["광석", "2", "5", "0"]);
    const firstSkill = dialog.getByRole("group", { name: "스킬 1", exact: true });
    await firstSkill.getByLabel("현재 레벨", { exact: true }).fill("");
    await expect(summary.getByRole("row").filter({ hasText: "공격" }).getByRole("cell")).toHaveText(["공격", "미입력", "1", "계산 불가", "5", "계산 불가"]);
    await firstSkill.getByLabel("현재 레벨", { exact: true }).fill("3");
    const saved = await saveUtility(page, dialog, key);
    expect(saved.fields.skills).toBe(input.fields.skills);
    expect(saved.tables.skillLevels[0].level).toBe("3");
    await page.reload();
    dialog = await openUtility(page, key, input.title);
    await expect(dialog.getByRole("group", { name: "스킬 1", exact: true }).getByLabel("현재 레벨", { exact: true })).toHaveValue("3");
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("Arknights checks owned operator training requirements and saves the corrected roster", async ({ page }, testInfo) => {
  const key = "arknights";
  const marker = markerFor(testInfo.project.name, "AK");
  try {
    await createRecord(page.request, key, inputFor(key, marker, { tables: {
      squad: [{ operator: "테스트 오퍼레이터", requiredElite: "2", requiredLevel: "90", requiredMastery: "3", requiredModule: "3" }],
      roster: [{ operator: "테스트 오퍼레이터", owned: "보유", elite: "2", level: "80", mastery: "2", module: "0" }],
    } }));
    let dialog = await openUtility(page, key, marker);
    const result = sectionFor(dialog, "공략 요구와 내 육성 비교");
    await expect(result).toContainText("육성 부족");
    await expect(result).toContainText("레벨: 현재 80 / 필요 90 · 부족 (10 부족)");
    const roster = dialog.getByRole("group", { name: "보유 현황 1", exact: true });
    await roster.getByLabel("현재 레벨", { exact: true }).fill("90");
    await roster.getByLabel("특화 (0~3)", { exact: true }).fill("3");
    await roster.getByLabel("모듈 단계 (0~3)", { exact: true }).fill("3");
    await expect(result).toContainText("1 / 1명 보유·수치 요구 충족");
    const saved = await saveUtility(page, dialog, key);
    expect(saved.tables.roster[0]).toMatchObject({ level: "90", mastery: "3", module: "3" });
    await page.reload();
    dialog = await openUtility(page, key, marker);
    await expect(sectionFor(dialog, "공략 요구와 내 육성 비교")).toContainText("1 / 1명 보유·수치 요구 충족");
    await expect(dialog.getByRole("group", { name: "보유 현황 1", exact: true }).getByLabel("현재 레벨", { exact: true })).toHaveValue("90");
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("FGO carries NP between actions, refuses a short NP and saves a sufficient charge", async ({ page }, testInfo) => {
  const key = "fate-grand-order";
  const marker = markerFor(testInfo.project.name, "FGO");
  try {
    await createRecord(page.request, key, inputFor(key, marker, { tables: {
      npActors: [{ actor: "서번트 A", startNp: "50", npCap: "100" }],
      npActions: [
        { actor: "서번트 A", turn: "1", wave: "1", chargeBefore: "50", useNp: "사용", requiredNp: "100", refundAfter: "20", gainAfter: "0" },
        { actor: "서번트 A", turn: "2", wave: "2", chargeBefore: "70", useNp: "사용", requiredNp: "100", refundAfter: "30", gainAfter: "0" },
      ], npConditions: [{ name: "추가 조건 없음", type: "기타", required: "없음", actual: "없음", status: "충족" }],
    } }));
    let dialog = await openUtility(page, key, marker);
    const result = sectionFor(dialog, "NP 원장 계산 결과");
    await expect(result).toContainText("보구 성공 1 / 2회");
    await expect(result).toContainText("NP 10% 부족 · 보구 실패, 환급 적용 안 함");
    await expect(result.getByRole("row").nth(2).getByRole("cell").nth(5)).toHaveText("90%");
    await dialog.getByRole("group", { name: "NP 행동 2", exact: true }).getByLabel("보구 전 충전 (%)", { exact: true }).fill("80");
    await expect(result).toContainText("보구 성공 2 / 2회");
    await expect(result.getByRole("row").nth(2).getByRole("cell").nth(5)).toHaveText("30%");
    const saved = await saveUtility(page, dialog, key);
    expect(saved.tables.npActions[1].chargeBefore).toBe("80");
    await page.reload();
    dialog = await openUtility(page, key, marker);
    await expect(sectionFor(dialog, "NP 원장 계산 결과")).toContainText("보구 성공 2 / 2회");
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("Limbus creates a preset, filters favorites and copies and persists opaque code unchanged", async ({ page }, testInfo) => {
  const key = "limbus-company";
  const marker = markerFor(testInfo.project.name, "LIMBUS");
  const code = "  FutureVersion:+/aB==\n원문 코드  ";
  try {
    const ordinaryTitle = `${marker} 일반`;
    await createRecord(page.request, key, inputFor(key, ordinaryTitle, { fields: { keyword: "침잠", version: "테스트 시즌 B", favorite: "일반" } }));
    await page.goto(`/games/workspaces/${key}?view=records`);
    await page.getByRole("button", { name: "전용 유틸", exact: true }).click();
    let dialog = page.getByRole("dialog", { name: "림버스 컴퍼니 전용 유틸", exact: true });
    await expect(dialog.getByRole("button", { name: "만들기", exact: true })).toBeDisabled();
    await dialog.getByLabel("새 기록 이름", { exact: true }).fill(marker);
    const created = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === recordsUrl(key));
    await dialog.getByRole("button", { name: "만들기", exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(editorFor(dialog).getByLabel("기록 이름", { exact: true })).toHaveValue(marker);
    const copy = dialog.getByRole("button", { name: "공유 코드 복사", exact: true });
    await expect(copy).toBeDisabled();
    await dialog.getByLabel("핵심 키워드", { exact: true }).fill("출혈");
    await dialog.getByLabel("시즌 · 버전", { exact: true }).fill("테스트 시즌 A");
    await choose(page, dialog, "즐겨찾기", "즐겨찾기");
    await dialog.getByLabel("덱 공유 코드", { exact: true }).fill(code);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await copy.click();
    await expect(dialog.getByRole("status")).toContainText("공유 코드를 복사했습니다.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
    const saved = await saveUtility(page, dialog, key);
    expect(saved.fields).toMatchObject({ shareCode: code, keyword: "출혈", version: "테스트 시즌 A", favorite: "즐겨찾기" });
    await dialog.getByLabel("즐겨찾기만", { exact: true }).check();
    await expect(dialog.getByRole("button", { name: `${ordinaryTitle} 유틸 열기`, exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: `${marker} 유틸 열기`, exact: true })).toBeVisible();
    await dialog.getByLabel("즐겨찾기만", { exact: true }).uncheck();
    await dialog.getByLabel("기록 검색", { exact: true }).fill(marker);
    await choose(page, dialog, "키워드 필터", "침잠");
    await expect(dialog.getByRole("button", { name: `${marker} 유틸 열기`, exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: `${ordinaryTitle} 유틸 열기`, exact: true })).toBeVisible();
    await choose(page, dialog, "키워드 필터", "전체");
    await choose(page, dialog, "시즌 필터", "테스트 시즌 A");
    await expect(dialog.getByRole("button", { name: `${ordinaryTitle} 유틸 열기`, exact: true })).toHaveCount(0);
    await page.reload();
    dialog = await openUtility(page, key, marker);
    await expect(dialog.getByLabel("덱 공유 코드", { exact: true })).toHaveValue(code);
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("Wuthering Waves recalculates weighted echo scores and stat targets then persists them", async ({ page }, testInfo) => {
  const key = "wuthering-waves";
  const marker = markerFor(testInfo.project.name, "WUWA");
  try {
    await createRecord(page.request, key, inputFor(key, marker, { tables: {
      echoCandidates: [
        { name: "에코 A", slot: "3", set: "테스트 세트", main: "공격력 30%", role: "딜러", critRate: "5", critDamage: "10" },
        { name: "에코 B", slot: "3", set: "테스트 세트", main: "공격력 30%", role: "딜러", critRate: "10", critDamage: "10" },
      ], statTargets: [{ stat: "공명 효율 (%)", current: "10", target: "20" }],
    } }));
    let dialog = await openUtility(page, key, marker);
    await choose(page, dialog, "후보 A", "1. 에코 A");
    await choose(page, dialog, "후보 B", "2. 에코 B");
    const result = sectionFor(dialog, "에코 A / B 비교");
    await expect(result).toContainText("A 20 / B 30 / B − A 10");
    await dialog.getByLabel("치명타 확률 (%) 가중치", { exact: true }).fill("3");
    await expect(result).toContainText("A 25 / B 40 / B − A 15");
    await dialog.getByRole("group", { name: "능력치 1", exact: true }).getByLabel("현재", { exact: true }).fill("15");
    await expect(sectionFor(dialog, "목표까지 남은 수치").getByRole("row").nth(1).getByRole("cell")).toHaveText(["공명 효율 (%)", "15", "20", "5", "미달"]);
    const saved = await saveUtility(page, dialog, key);
    expect(saved.fields.weight_critRate).toBe("3");
    expect(saved.tables.statTargets[0].current).toBe("15");
    await page.reload();
    dialog = await openUtility(page, key, marker);
    await expect(dialog.getByLabel("치명타 확률 (%) 가중치", { exact: true })).toHaveValue("3");
    await expect(dialog.getByRole("group", { name: "능력치 1", exact: true }).getByLabel("현재", { exact: true })).toHaveValue("15");
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("RimWorld imports and compares mods, preserves retired fields and exports only version and DLC", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const key = "rimworld";
  const marker = markerFor(testInfo.project.name, "RIMWORLD");
  const xml = '<?xml version="1.0"?><ModsConfigData><activeMods><li>ludeon.rimworld</li><li>author.testmod</li></activeMods></ModsConfigData>';
  try {
    const legacyFields = { seed: "보존 시드", difficulty: "보존 난이도", storyteller: "보존 이야기꾼" };
    const original = await createRecord(page.request, key, inputFor(key, marker, { fields: { version: "1.6", dlc: "Royalty", ...legacyFields }, tables: {
      journal: [{ day: "10일", event: "보존 사건", action: "보존 대응" }],
      colonists: [{ name: "보존 정착민", role: "연구", skills: "지능 10", condition: "건강" }],
      goals: [{ target: "보존 목표", state: "완료" }],
    }, notes: "보존 생존 메모" }));
    const comparisonTitle = `${marker} 비교`;
    await createRecord(page.request, key, inputFor(key, comparisonTitle, { tables: {
      mods: [{ packageId: "ludeon.rimworld", name: "Core", version: "1.6", order: "1" }, { packageId: "author.removed", name: "제거된 모드", version: "1.6", order: "2" }],
    } }));
    let dialog = await openUtility(page, key, marker);
    const settings = sectionFor(dialog, "환경 설정");
    await expect(settings.getByRole("textbox")).toHaveCount(2);
    await expect(settings.getByLabel("게임 버전", { exact: true })).toHaveValue("1.6");
    await expect(settings.getByLabel("사용 DLC", { exact: true })).toHaveValue("Royalty");
    for (const label of ["월드 시드 · 정착지", "난이도 · 저장 방식", "이야기꾼 · 시나리오"]) await expect(dialog.getByLabel(label, { exact: true })).toHaveCount(0);
    await dialog.getByLabel("모드 또는 환경 파일", { exact: true }).setInputFiles({ name: "ModsConfig.xml", mimeType: "application/xml", buffer: Buffer.from(xml) });
    await expect(dialog).toContainText("미리보기: 모드 2개 · 표시 순서대로 적용");
    expect((await readRecords(page.request, key)).find((record) => record.id === original.id)?.tables.mods).toEqual(original.tables.mods);
    await dialog.getByRole("button", { name: "현재 모드 목록 교체 (초안)", exact: true }).click();
    const saved = await saveUtility(page, dialog, key);
    expect(saved.tables.mods.map((row) => row.packageId)).toEqual(["ludeon.rimworld", "author.testmod"]);
    expect(saved.tables.mods.map((row) => row.order)).toEqual(["1", "2"]);
    expect(saved.notes).toBe("보존 생존 메모");
    expect(saved.fields).toMatchObject(legacyFields);
    for (const table of ["journal", "colonists", "goals"]) expect(saved.tables[table]).toEqual(original.tables[table]);
    await choose(page, dialog, "비교할 저장 환경", comparisonTitle);
    await expect(sectionFor(dialog, "저장한 환경과 모드 비교")).toContainText("추가 1 · 제거 1 · 이동 0 · 버전 변경 0");
    const oldEnvironment = {
      format: "life-os-rimworld-environment", version: 1,
      settings: { version: "1.7", dlc: "Biotech", seed: "덮어쓰면 안 되는 시드", difficulty: "덮어쓰면 안 되는 난이도", storyteller: "덮어쓰면 안 되는 이야기꾼" },
      mods: saved.tables.mods,
    };
    await dialog.getByLabel("모드 또는 환경 파일", { exact: true }).setInputFiles({ name: "legacy-environment.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(oldEnvironment)) });
    const preview = dialog.getByText("미리보기: 모드 2개 · 표시 순서대로 적용", { exact: true }).locator("..");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("게임 버전: 1.7");
    await expect(preview).toContainText("DLC: Biotech");
    await expect(preview).not.toContainText("덮어쓰면 안 되는");
    await dialog.getByRole("button", { name: "현재 모드 목록 교체 (초안)", exact: true }).click();
    const imported = await saveUtility(page, dialog, key);
    expect(imported.fields).toEqual({ version: "1.7", dlc: "Biotech", ...legacyFields });
    expect(imported.notes).toBe(original.notes);
    expect(imported.status).toBe(original.status);
    for (const table of ["journal", "colonists", "goals"]) expect(imported.tables[table]).toEqual(original.tables[table]);
    expect((await readRecords(page.request, key)).find((record) => record.id === original.id)).toEqual(imported);
    const xmlDownload = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "ModsConfig.xml 다운로드", exact: true }).click();
    const downloadedXml = await xmlDownload;
    expect(downloadedXml.suggestedFilename()).toBe("ModsConfig.xml");
    const exportedXml = await downloadText(downloadedXml);
    expect(exportedXml).toContain("<li>ludeon.rimworld</li>");
    expect(exportedXml.indexOf("ludeon.rimworld")).toBeLessThan(exportedXml.indexOf("author.testmod"));
    const environmentDownload = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "환경 JSON 다운로드", exact: true }).click();
    const environment = JSON.parse(await downloadText(await environmentDownload));
    expect(environment).toMatchObject({ format: "life-os-rimworld-environment", version: 1 });
    expect(environment.settings).toEqual({ version: "1.7", dlc: "Biotech" });
    expect(environment.mods.map((row: { packageId: string }) => row.packageId)).toEqual(["ludeon.rimworld", "author.testmod"]);
    await page.reload();
    dialog = await openUtility(page, key, marker);
    if (testInfo.project.name === "desktop-chromium") {
      const priorViewport = page.viewportSize()!;
      try {
        for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 800 }]) {
          await page.setViewportSize(viewport);
          const actualViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          expect(actualViewport).toEqual(viewport);
          await testInfo.attach(`rimworld-utility-viewport-${viewport.width}.json`, { body: JSON.stringify({ requested: viewport, actual: actualViewport }), contentType: "application/json" });
          await sectionFor(dialog, "모드 목록 · 환경 가져오기").getByRole("heading").evaluate((element) => element.scrollIntoView({ block: "start" }));
          await expect(dialog.getByLabel("모드 또는 환경 파일", { exact: true })).toBeVisible();
          await page.screenshot({ path: testInfo.outputPath(`rimworld-utility-import-${viewport.width}.png`) });
          const savedSettings = sectionFor(dialog, "환경 설정");
          await savedSettings.evaluate((element) => element.scrollIntoView({ block: "start" }));
          await expect(savedSettings.getByLabel("게임 버전", { exact: true })).toHaveValue("1.7");
          await expect(savedSettings.getByLabel("사용 DLC", { exact: true })).toHaveValue("Biotech");
          expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
          await page.screenshot({ path: testInfo.outputPath(`rimworld-utility-settings-${viewport.width}.png`) });
        }
      } finally {
        await page.setViewportSize(priorViewport);
      }
    }
    const nextDownload = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "환경 JSON 다운로드", exact: true }).click();
    expect(JSON.parse(await downloadText(await nextDownload))).toEqual(environment);
  } finally { await cleanupRecords(page.request, key, marker); }
});

test("utility dirty close and real CAS conflict preserve the draft and allow a separate saved copy", async ({ page }, testInfo) => {
  const key = "limbus-company";
  const marker = markerFor(testInfo.project.name, "CAS");
  const input = inputFor(key, marker, { fields: { shareCode: "original-code" } });
  try {
    const created = await createRecord(page.request, key, input);
    const dialog = await openUtility(page, key, marker);
    await dialog.getByLabel("덱 공유 코드", { exact: true }).fill("local-draft-code");
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    const discard = page.getByRole("alertdialog", { name: "변경 내용을 버릴까요?", exact: true });
    await discard.getByRole("button", { name: "계속 편집", exact: true }).click();
    await expect(dialog.getByLabel("덱 공유 코드", { exact: true })).toHaveValue("local-draft-code");
    const remote = await page.request.patch(`${recordsUrl(key)}/${created.id}`, { data: { ...input, fields: { ...input.fields, shareCode: "remote-code" }, expectedUpdatedAt: created.updatedAt } });
    expect(remote.ok()).toBe(true);
    const conflicted = page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === `${recordsUrl(key)}/${created.id}`);
    await dialog.getByRole("button", { name: "유틸 저장", exact: true }).click();
    expect((await conflicted).status()).toBe(409);
    await expect(dialog.getByLabel("덱 공유 코드", { exact: true })).toHaveValue("local-draft-code");
    await expect(dialog.getByRole("button", { name: "최신 기록 불러오기", exact: true })).toBeVisible();
    const copied = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === recordsUrl(key));
    await dialog.getByRole("button", { name: "새 기록으로 보관", exact: true }).click();
    const copyResponse = await copied;
    expect(copyResponse.status()).toBe(201);
    const copy = ((await copyResponse.json()) as { record: GameRecord }).record;
    expect(copy.id).not.toBe(created.id);
    expect(copy.fields.shareCode).toBe("local-draft-code");
    const persisted = await readRecords(page.request, key);
    expect(persisted.find((record) => record.id === created.id)?.fields.shareCode).toBe("remote-code");
    expect(persisted.find((record) => record.id === copy.id)?.fields.shareCode).toBe("local-draft-code");
    await editorFor(dialog).getByLabel("기록 이름", { exact: true }).fill(`${marker} 버릴 변경`);
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await discard.getByRole("button", { name: "변경 버리기", exact: true }).click();
    await expect(dialog).toBeHidden();
    expect((await readRecords(page.request, key)).some((record) => record.title === `${marker} 버릴 변경`)).toBe(false);
  } finally { await cleanupRecords(page.request, key, marker); }
});

async function verifyDialogGeometry(page: Page, key: GameKey, title: string, touch: boolean, screenshotPath: string) {
  const dialog = await openUtility(page, key, title);
  await expect(dialog.getByRole("button", { name: "유틸 저장", exact: true })).toBeDisabled();
  await expect.poll(() => dialog.getByRole("button", { name: `${title} 유틸 열기`, exact: true }).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    return text.top >= rect.top - 1 && text.bottom <= rect.bottom + 1 && text.left >= rect.left - 1 && text.right <= rect.right + 1;
  })).toBe(true);
  const field = dialog.getByRole("group", { name: "스킬 1", exact: true }).getByLabel("현재 레벨", { exact: true });
  await field.focus();
  await expect(field).toBeFocused();
  // Focusing a deep field must scroll only the editor, leaving the title and
  // footer visible. Checking just the outer dialog misses clipped grid rows.
  for (const control of [dialog.getByRole("heading", { name: `${profileFor(key).name} 전용 유틸`, exact: true }), dialog.getByRole("button", { name: "닫기", exact: true }), dialog.getByRole("button", { name: "유틸 저장", exact: true })]) {
    await expect.poll(() => control.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const dialogRect = element.closest('[role="dialog"]')!.getBoundingClientRect();
      return rect.top >= dialogRect.top && rect.bottom <= dialogRect.bottom && rect.top >= 0 && rect.bottom <= window.innerHeight;
    })).toBe(true);
  }
  await expect.poll(() => dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { contained: rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.top >= 0 && rect.bottom <= window.innerHeight + 1, noOverflow: element.scrollWidth <= element.clientWidth + 1 };
  })).toEqual({ contained: true, noOverflow: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect.poll(() => dialog.getByRole("combobox").evaluateAll((elements) => elements.every((element) => {
    const rect = element.getBoundingClientRect();
    const parent = element.parentElement!.getBoundingClientRect();
    return rect.width > 0 && rect.left >= parent.left - 1 && rect.right <= parent.right + 1;
  }))).toBe(true);
  if (touch) {
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    for (const control of [field, dialog.getByRole("button", { name: "닫기", exact: true })]) {
      expect(await control.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
  }
  await page.screenshot({ path: screenshotPath });
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("utility dialog fits 360/768/1440 web widths and Galaxy Fold cover and main screens", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "General widths and dedicated Fold profiles run once");
  test.setTimeout(150_000);
  const key = "monster-hunter";
  const marker = markerFor(testInfo.project.name, "RESPONSIVE");
  try {
    await createRecord(page.request, key, inputFor(key, marker, { tables: { skillLevels: [{ name: "긴 이름의 스킬과 표시 영역 확인", level: "1", target: "5" }] } }));
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await verifyDialogGeometry(page, key, marker, false, testInfo.outputPath(`utility-web-${width}.png`));
    }
    const storageState = await page.context().storageState();
    for (const [label, device] of [["cover", devices["Galaxy Z Fold 7 Cover"]], ["main", devices["Galaxy Z Fold 7"]]] as const) {
      const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
      try {
        const foldedPage = await context.newPage();
        await verifyDialogGeometry(foldedPage, key, marker, true, testInfo.outputPath(`utility-fold-${label}.png`));
      } finally { await context.close(); }
    }
  } finally { await cleanupRecords(page.request, key, marker); }
});
