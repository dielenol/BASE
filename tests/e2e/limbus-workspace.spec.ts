import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

import { sinnerName, type LimbusCatalog } from "../../src/modules/limbus/types";
import { createLunacyPlan } from "../../src/modules/limbus/lunacy";
import { createEmptyLimbusWorkspace, type LimbusDeck, type LimbusWorkspace, type LimbusWorkspaceSnapshot } from "../../src/modules/limbus/workspace";

const path = "/games/workspaces/limbus-company";
const api = "/api/v1/limbus/workspace";
const catalog = JSON.parse(readFileSync(new URL("../../src/modules/limbus/data/catalog.json", import.meta.url), "utf8")) as LimbusCatalog;
const identity = catalog.identities.find((entry) => entry.rarity === 3)!;
const ego = catalog.egos.find((entry) => entry.sinnerId === identity.sinnerId && entry.rank === "ZAYIN")!;
const gift = catalog.gifts.find((entry) => entry.recipes.length > 0)!;
const manager = (page: Page) => page.getByTestId("limbus-workspace");

async function read(request: APIRequestContext): Promise<LimbusWorkspaceSnapshot> {
  const response = await request.get(api);
  expect(response.ok(), "authenticated workspace GET").toBe(true);
  return await response.json() as LimbusWorkspaceSnapshot;
}

async function replace(request: APIRequestContext, state: LimbusWorkspace, expectedUpdatedAt: string | null) {
  const response = await request.put(api, { data: { state, expectedUpdatedAt } });
  expect(response.ok(), `workspace PUT returned ${response.status()}`).toBe(true);
  return await response.json() as LimbusWorkspaceSnapshot;
}

const test = base.extend<{ limbus: { id: string; name: string; seed: (state: LimbusWorkspace) => Promise<LimbusWorkspaceSnapshot> } }>({
  limbus: async ({ page }, runCase, testInfo) => {
    // Each case owns a temporary draft. Both projects use the existing authenticated
    // synthetic account and the repository's single worker, so replacement is serial.
    const original = await read(page.request);
    const id = randomUUID();
    try {
      await runCase({ id, name: `LIMBUS E2E ${testInfo.project.name} ${id}`, seed: async (state) => {
        const current = await read(page.request);
        return replace(page.request, state, current.updatedAt);
      } });
    } finally {
      // UI edits and conflict tests advance the token. Restore the original state
      // using the latest revision; never retry a conflict as an unconditional write.
      const current = await read(page.request);
      await replace(page.request, original.state, current.updatedAt);
    }
  },
});

test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });
test.beforeEach(async () => { test.setTimeout(90_000); });

async function tab(page: Page, name: string) {
  await manager(page).getByRole("tablist", { name: "림버스 관리실 메뉴" }).getByRole("tab", { name, exact: true }).click();
}

async function save(page: Page) {
  const button = manager(page).getByRole("button", { name: "관리실 저장", exact: true });
  await expect(button).toBeEnabled();
  const response = page.waitForResponse((result) => result.request().method() === "PUT" && new URL(result.url()).pathname === api);
  await button.click();
  const result = await response;
  expect(result.ok(), `UI save returned ${result.status()}`).toBe(true);
  await expect(button).toBeDisabled();
  await expect(manager(page).getByRole("status").filter({ hasText: "모든 변경이 저장되었습니다." })).toBeVisible();
  return await result.json() as LimbusWorkspaceSnapshot;
}

function planningFixture(id: string, name: string): LimbusWorkspace {
  const state = createEmptyLimbusWorkspace();
  const deck: LimbusDeck = { id, name, keyword: "Bleed", notes: "E2E 전용 초안", members: [{ sinnerId: identity.sinnerId, identityId: identity.id, egoIds: [ego.id], active: true }] };
  state.decks = [deck]; state.selectedDeckId = id;
  state.ownedIdentities[identity.id] = { level: 60, uptie: 3 };
  state.ownedEgos[ego.id] = { threadspin: 1 };
  return state;
}

test("records identity and EGO ownership and growth stages across save and reload", async ({ page, limbus }) => {
  await limbus.seed(createEmptyLimbusWorkspace());
  const legacyBefore = await page.request.get("/api/v1/game-workspaces/limbus-company/records");
  expect(legacyBefore.ok()).toBe(true);
  const legacy = await legacyBefore.json();
  await page.goto(path);
  await tab(page, "도감·보유");
  await manager(page).getByRole("combobox", { name: "수감자", exact: true }).click();
  await page.getByRole("option", { name: sinnerName(identity.sinnerId), exact: true }).click();
  await manager(page).getByLabel("이름 검색", { exact: true }).fill(identity.name);
  const card = manager(page).locator("article").filter({ has: page.getByRole("heading", { name: identity.name, exact: true }) });
  const image = card.getByRole("img");
  await expect(image).toHaveAttribute("alt", `${sinnerName(identity.sinnerId)} ${identity.name} 인격 일러스트`);
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element) => { const img = element as HTMLImageElement; return img.complete && img.naturalWidth > 0; })).toBe(true);
  await card.getByRole("button", { name: "상세 보기", exact: true }).click();
  const detail = page.getByRole("dialog", { name: identity.name, exact: true });
  await expect(detail.getByText("전투 패시브", { exact: true })).toBeVisible();
  await expect(detail).toContainText(identity.skills[0].name);
  await detail.getByRole("button", { name: "Close", exact: true }).click();
  await card.getByRole("checkbox", { name: "보유", exact: true }).check();
  await card.getByLabel("레벨", { exact: true }).fill("60");
  await card.getByRole("combobox", { name: `${identity.name} 동기화`, exact: true }).click();
  await page.getByRole("option", { name: "3단계", exact: true }).click();
  await manager(page).getByRole("tab", { name: /^E\.G\.O \d+$/ }).click();
  await manager(page).getByLabel("이름 검색", { exact: true }).fill(ego.name);
  const egoCard = manager(page).locator("article").filter({ has: page.getByRole("heading", { name: ego.name, exact: true }) });
  await egoCard.getByRole("checkbox", { name: "보유", exact: true }).check();
  await egoCard.getByRole("combobox", { name: `${ego.name} 해석`, exact: true }).click();
  await page.getByRole("option", { name: "4단계", exact: true }).click();
  const saved = await save(page);
  expect(saved.state.ownedIdentities[identity.id]).toEqual({ level: 60, uptie: 3 });
  expect(saved.state.ownedEgos[ego.id]).toEqual({ threadspin: 4 });
  await page.reload();
  await manager(page).getByRole("combobox", { name: "수감자", exact: true }).click();
  await page.getByRole("option", { name: sinnerName(identity.sinnerId), exact: true }).click();
  await manager(page).getByLabel("이름 검색", { exact: true }).fill(identity.name);
  const reloaded = manager(page).locator("article").filter({ has: page.getByRole("heading", { name: identity.name, exact: true }) });
  await expect(reloaded.getByRole("checkbox", { name: "보유", exact: true })).toBeChecked();
  await expect(reloaded.getByLabel("레벨", { exact: true })).toHaveValue("60");
  expect(await read(page.request)).toEqual(saved);
  const legacyAfter = await page.request.get("/api/v1/game-workspaces/limbus-company/records");
  expect(await legacyAfter.json()).toEqual(legacy);
});

test("creates a twelve-sinner deck and round trips an actual game team code", async ({ page, limbus }) => {
  await limbus.seed(createEmptyLimbusWorkspace());
  await page.goto(`${path}?tab=decks`);
  await manager(page).getByRole("button", { name: "덱 만들기", exact: true }).click();
  await manager(page).getByLabel("덱 이름", { exact: true }).fill(limbus.name);
  await manager(page).getByLabel("운용 메모", { exact: true }).fill(`코드 왕복 ${limbus.id}`);
  await manager(page).getByRole("combobox", { name: `${sinnerName(identity.sinnerId)} 인격`, exact: true }).click();
  await page.getByRole("option", { name: new RegExp(identity.name) }).click();
  await manager(page).getByRole("button", { name: "현재 덱 게임 코드 복사", exact: true }).click();
  const output = manager(page).getByLabel("생성된 코드", { exact: true });
  await expect(output).toBeVisible();
  const code = await output.inputValue();
  expect(code).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  const first = await save(page);
  expect(first.state.decks).toHaveLength(1);
  expect(first.state.decks[0].members).toHaveLength(12);
  expect(first.state.decks[0].members.find((member) => member.sinnerId === identity.sinnerId)?.identityId).toBe(identity.id);
  await manager(page).getByLabel("가져올 코드", { exact: true }).fill(code);
  await manager(page).getByRole("button", { name: "새 덱으로 가져오기", exact: true }).click();
  await expect(manager(page).getByText("게임 코드를 새 덱으로 가져왔습니다. 보유 상태는 컬렉션에서 확인하세요.", { exact: true })).toBeVisible();
  await manager(page).getByLabel("덱 이름", { exact: true }).fill(`${limbus.name} 복원`);
  const imported = await save(page);
  expect(imported.state.decks).toHaveLength(2);
  const restored = imported.state.decks.find((deck) => deck.id === imported.state.selectedDeckId)!;
  expect(restored.id).not.toBe(first.state.decks[0].id);
  expect(restored.sourceCode).toBe(code);
  expect(restored.members).toEqual(first.state.decks[0].members);
  expect(imported.state.ownedIdentities).toEqual({});
  await page.reload();
  await expect(manager(page).getByLabel("덱 이름", { exact: true })).toHaveValue(`${limbus.name} 복원`);
});

test("opens real gift recipes and persists targets, acquired gifts and a dungeon run", async ({ page, limbus }) => {
  await limbus.seed(planningFixture(limbus.id, limbus.name));
  await page.goto(`${path}?tab=dungeon`);
  await manager(page).getByRole("button", { name: "탐색 시작", exact: true }).click();
  await manager(page).getByLabel("현재 층", { exact: true }).fill("2");
  await manager(page).getByLabel("탐색 메모", { exact: true }).fill(`층별 진행 ${limbus.id}`);
  await manager(page).getByLabel("기프트 검색", { exact: true }).fill(gift.name);
  await manager(page).getByRole("button", { name: `${gift.name} 기프트 상세`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: gift.name, exact: true });
  await expect(dialog.getByRole("heading", { name: "합성 재료", exact: true })).toBeVisible();
  await expect(dialog.getByText("조합 1", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("img", { name: gift.name, exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "목표에 추가", exact: true }).click();
  await dialog.getByRole("checkbox", { name: "획득 완료", exact: true }).check();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  const saved = await save(page);
  expect(saved.state.run).toMatchObject({ deckId: limbus.id, floor: 2, difficulty: "normal", targetGiftIds: [gift.id], ownedGiftIds: [gift.id], notes: `층별 진행 ${limbus.id}` });
  await page.reload();
  await expect(manager(page).getByLabel("현재 층", { exact: true })).toHaveValue("2");
  await expect(manager(page).getByLabel("탐색 메모", { exact: true })).toHaveValue(`층별 진행 ${limbus.id}`);
  await manager(page).getByLabel("기프트 검색", { exact: true }).fill(gift.name);
  const card = manager(page).locator("article").filter({ has: page.getByRole("button", { name: `${gift.name} 기프트 상세`, exact: true }) });
  await expect(card.getByRole("button", { name: "목표", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("button", { name: "획득", exact: true })).toHaveAttribute("aria-pressed", "true");
  for (const label of ["목표", "획득"]) {
    const button = card.getByRole("button", { name: label, exact: true });
    await expect(button).toBeVisible();
    expect(await button.evaluate((element) => {
      const text = Array.from(element.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      if (!text) return false;
      const range = document.createRange(); range.selectNodeContents(text);
      const bounds = range.getBoundingClientRect();
      const control = element.getBoundingClientRect();
      return bounds.height <= Number.parseFloat(getComputedStyle(element).lineHeight) + 1 && bounds.left >= control.left && bounds.right <= control.right;
    }), `${label} label fits on one line`).toBe(true);
  }
});

test("plans deck growth, subtracts shared resources once and persists the personal plan", async ({ page, limbus }) => {
  await limbus.seed(planningFixture(limbus.id, limbus.name));
  await page.goto(`${path}?tab=growth`);
  await manager(page).getByRole("button", { name: "현재 덱 육성 계획", exact: true }).click();
  await manager(page).getByLabel("경험치 총량", { exact: true }).fill("100");
  await manager(page).getByLabel("끈", { exact: true }).fill("10");
  await manager(page).getByLabel("자아 파편 선택 상자", { exact: true }).fill("10");
  await manager(page).getByLabel(`${sinnerName(identity.sinnerId)} 파편`, { exact: true }).fill("5");
  const total = manager(page).getByRole("region", { name: "육성 비용 합계", exact: true });
  await expect(total).toContainText("48,960");
  await expect(total).toContainText("부족 48,860");
  await expect(total).toContainText("부족 330");
  await expect(total).toContainText("파편 부족 125 → 상자 추정 반영 후 125");
  await total.getByLabel(`${sinnerName(identity.sinnerId)} 상자 배분`, { exact: true }).fill("5");
  await expect(total).toContainText("파편 부족 125 → 상자 추정 반영 후 115");
  const saved = await save(page);
  expect(saved.state.goals).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "identity", targetId: identity.id, level: 65, uptie: 4 }), expect.objectContaining({ kind: "ego", targetId: ego.id, uptie: 4 })]));
  expect(saved.state.resources).toMatchObject({ exp: 100, thread: 10, crates: 10, shards: { [identity.sinnerId]: 5 } });
  await page.reload();
  await expect(manager(page).getByLabel("경험치 총량", { exact: true })).toHaveValue("100");
  await expect(manager(page).getByRole("heading", { name: identity.name, exact: true })).toBeVisible();
  await manager(page).getByRole("tab", { name: "합 계산", exact: true }).click();
  await manager(page).getByLabel("아군 코인 위력", { exact: true }).fill("-3");
  await expect(manager(page).getByLabel("아군 코인 위력", { exact: true })).toHaveValue("-3");
  await expect(manager(page).getByText("99회 무효", { exact: true })).toBeVisible();
  await manager(page).getByRole("tab", { name: "추출 계획", exact: true }).click();
  await manager(page).getByLabel("추출 횟수", { exact: true }).fill("0");
  await expect(manager(page).getByRole("region", { name: "배너 추출 결과" })).toContainText("0.00%");
});

test("saves dated recurring lunacy plans and retains them through reload", async ({ page, limbus }) => {
  const state = createEmptyLimbusWorkspace();
  state.resources.lunacy = 1300;
  state.lunacyPlan = { ...createLunacyPlan("2026-10-23", 1300), targetDate: "2026-11-05", targetDraws: 20 };
  await limbus.seed(state);
  await page.goto(`${path}?tab=growth`);
  await manager(page).getByRole("tab", { name: "광기 계획", exact: true }).click();
  await manager(page).getByRole("button", { name: "주간 보너스 예시", exact: true }).click();
  await manager(page).getByRole("button", { name: "최초 수령·지출일", exact: true }).click();
  await page.getByRole("button", { name: "2026년 10월 29일 선택", exact: true }).click();
  await manager(page).getByRole("button", { name: "일정 추가", exact: true }).click();
  const forecast = manager(page).getByRole("region", { name: "광기 예상 잔액" });
  await expect(forecast).toContainText("2,800");
  await expect(forecast).toContainText("21회");
  const saved = await save(page);
  expect(saved.state.lunacyPlan).toMatchObject({ startingBalance: 1300, targetDraws: 20, entries: [expect.objectContaining({ amount: 750, frequency: "weekly", startDate: "2026-10-29" })] });
  expect(saved.state.resources.lunacy).toBe(1300);
  await page.reload();
  await manager(page).getByRole("tab", { name: "광기 계획", exact: true }).click();
  await manager(page).getByRole("button", { name: /날짜별 잔액 보기/ }).click();
  await expect(manager(page).getByRole("region", { name: "날짜별 광기 잔액" })).toContainText("잔액 2,800");
  await manager(page).getByRole("button", { name: "주간 보너스 (750 가정) 수정", exact: true }).click();
  await manager(page).getByLabel("일정 광기 금액", { exact: true }).fill("600");
  await manager(page).getByRole("button", { name: "일정 수정 적용", exact: true }).click();
  const edited = await save(page);
  expect(edited.state.lunacyPlan?.entries[0].amount).toBe(600);
  await expect(forecast).toContainText("2,500");
});

test("compares actual identity and fifth-stage EGO skills without changing ownership", async ({ page, limbus }) => {
  await limbus.seed(createEmptyLimbusWorkspace());
  await page.goto(`${path}?tab=collection`);
  await manager(page).getByLabel("이름 검색", { exact: true }).fill(identity.name);
  const card = manager(page).locator("article").filter({ has: page.getByRole("heading", { name: identity.name, exact: true }) }).first();
  await card.getByRole("button", { name: "상세 보기", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await expect.poll(() => dialog.evaluate((element) => {
    const image = element.querySelector("img")?.getBoundingClientRect();
    const controls = element.querySelector('[data-testid="limbus-stage-comparison"]')?.getBoundingClientRect();
    return Boolean(image && controls && image.bottom <= controls.top);
  }), { message: "detail image must not overlap stage selectors" }).toBe(true);
  await dialog.getByRole("combobox", { name: "비교 전 단계", exact: true }).click();
  await page.getByRole("option", { name: "1단계", exact: true }).click();
  await expect(dialog).toContainText("동기화 1단계 → 4단계");
  await expect(dialog.getByTestId("limbus-stage-comparison")).toContainText(identity.skills[0].name);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  const fifth = catalog.egos.find((entry) => entry.maxThreadspin === 5)!;
  await manager(page).getByRole("tab", { name: /^E\.G\.O \d+$/ }).click();
  await manager(page).getByLabel("이름 검색", { exact: true }).fill(fifth.name);
  await manager(page).getByRole("combobox", { name: "수감자", exact: true }).click();
  await page.getByRole("option", { name: sinnerName(fifth.sinnerId), exact: true }).click();
  await manager(page).getByRole("button", { name: "상세 보기", exact: true }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "비교 전 단계", exact: true }).click();
  await page.getByRole("option", { name: "3단계", exact: true }).click();
  await dialog.getByRole("combobox", { name: "비교 후 단계", exact: true }).click();
  await page.getByRole("option", { name: "5단계", exact: true }).click();
  await expect(dialog).toContainText("해석 3단계 → 5단계");
  expect((await read(page.request)).state.ownedEgos).toEqual({});
  expect((await read(page.request)).state.ownedIdentities).toEqual({});
});

test("uses real skill stages, paralysis and explicit banner exchange in the detailed calculators", async ({ page, limbus }) => {
  await limbus.seed(createEmptyLimbusWorkspace());
  await page.goto(`${path}?tab=growth`);
  await manager(page).getByRole("tab", { name: "합 계산", exact: true }).click();
  await manager(page).getByRole("combobox", { name: "아군 가져올 스킬", exact: true }).click();
  await page.getByPlaceholder("수감자 · 인격 · 스킬 · 단계 검색", { exact: true }).fill(identity.name);
  const option = page.getByRole("option").filter({ hasText: "동기화 4단계" }).first();
  await option.click();
  await manager(page).getByRole("button", { name: "아군 스킬 불러오기", exact: true }).click();
  await expect(manager(page).getByText(/불러온 기본값:/)).toContainText("4단계");
  await manager(page).getByLabel("아군 공격 레벨", { exact: true }).fill("68");
  await manager(page).getByLabel("상대 공격 레벨", { exact: true }).fill("65");
  await manager(page).getByLabel("아군 마비 횟수", { exact: true }).fill("2");
  await expect(manager(page).getByText(/첫 합 위력:/)).toContainText("공격 레벨 보정: 아군 +1 · 상대 +0");
  await manager(page).getByRole("button", { name: "아군 보정 · 코인별 설정", exact: true }).click();
  await manager(page).getByRole("combobox", { name: "아군 코인 1 종류", exact: true }).click();
  await page.getByRole("option", { name: "파괴 불가 (붉은) 코인", exact: true }).click();
  await expect(manager(page).getByTestId("limbus-clash-model-comparison")).toBeVisible();
  await manager(page).getByRole("tab", { name: "추출 계획", exact: true }).click();
  await manager(page).getByLabel("추출 횟수", { exact: true }).fill("0");
  await manager(page).getByLabel("이 배너의 기존 이상", { exact: true }).fill("200");
  await manager(page).getByRole("switch", { name: /목표가 이 배너의 이상 교환 목록에 있음/ }).check();
  const result = manager(page).getByRole("region", { name: "배너 추출 결과", exact: true });
  await expect(result.getByText("교환 포함 획득", { exact: true }).locator("..")).toContainText("100.00%");
  await expect(result.getByText("추출로 직접 획득", { exact: true }).locator("..")).toContainText("0.00%");
  await manager(page).getByRole("button", { name: "배너 확률표·보장 규칙 편집", exact: true }).click();
  await manager(page).getByLabel("일반 E.G.O (%)", { exact: true }).fill("2");
  await expect(result.getByRole("alert")).toContainText("확률 합계는 100%");
});

test("rejects real stale API saves and preserves the local draft until explicit reload", async ({ page, limbus }) => {
  const seeded = await limbus.seed(createEmptyLimbusWorkspace());
  await page.goto(`${path}?tab=growth`);
  await manager(page).getByLabel("경험치 총량", { exact: true }).fill("111");
  const remote = { ...seeded.state, resources: { ...seeded.state.resources, exp: 222 } };
  const remoteSaved = await replace(page.request, remote, seeded.updatedAt);
  const rejected = await page.request.put(api, { data: { state: seeded.state, expectedUpdatedAt: seeded.updatedAt } });
  expect(rejected.status()).toBe(409);
  expect(await rejected.json()).toMatchObject({ error: "LIMBUS_WORKSPACE_CONFLICT" });
  const conflict = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname === api);
  await manager(page).getByRole("button", { name: "관리실 저장", exact: true }).click();
  expect((await conflict).status()).toBe(409);
  await expect(manager(page).getByRole("alert")).toContainText("다른 화면에서 저장한 변경이 있습니다.");
  await expect(manager(page).getByLabel("경험치 총량", { exact: true })).toHaveValue("111");
  await expect(manager(page).getByRole("button", { name: "관리실 저장", exact: true })).toBeDisabled();
  expect(await read(page.request)).toEqual(remoteSaved);
  await manager(page).getByRole("button", { name: "최신 기록 불러오기", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: "최신 기록을 불러올까요?", exact: true });
  await confirm.getByRole("button", { name: "최신 기록 불러오기", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(manager(page).getByLabel("경험치 총량", { exact: true })).toHaveValue("222");
  expect(await read(page.request)).toEqual(remoteSaved);
});

test("validates imported JSON, previews replacement and downloads a recoverable workspace backup", async ({ page, limbus }) => {
  const seeded = await limbus.seed(planningFixture(limbus.id, limbus.name));
  await page.goto(path);
  await manager(page).getByRole("button", { name: "백업", exact: true }).click();
  const backup = page.getByRole("dialog", { name: "관리실 백업", exact: true });
  const file = backup.getByLabel("백업 파일 가져오기", { exact: true });
  await file.setInputFiles({ name: `invalid-${limbus.id}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ kind: "life-os-limbus", state: { ...seeded.state, version: 2 } })) });
  await expect(backup.getByRole("alert")).toContainText("백업 데이터의 형식이 올바르지 않습니다.");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await read(page.request)).toEqual(seeded);
  const restored = structuredClone(seeded.state);
  restored.resources.lunacy = 777;
  restored.decks[0].notes = `백업 복원 ${limbus.id}`;
  await file.setInputFiles({ name: `valid-${limbus.id}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ kind: "life-os-limbus", catalogVersion: catalog.metadata.version, state: restored })) });
  const confirm = page.getByRole("alertdialog", { name: "백업으로 현재 초안을 교체할까요?", exact: true });
  await expect(confirm).toContainText("아직 서버에는 저장되지 않습니다.");
  expect(await read(page.request)).toEqual(seeded);
  await confirm.getByRole("button", { name: "백업 불러오기", exact: true }).click();
  await expect(backup).toBeHidden();
  const saved = await save(page);
  expect(saved.state).toEqual(restored);
  await manager(page).getByRole("button", { name: "백업", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("dialog", { name: "관리실 백업", exact: true }).getByRole("button", { name: "현재 기록 내려받기", exact: true }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toMatch(/^limbus-\d{4}-\d{2}-\d{2}\.json$/);
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const envelope = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  expect(envelope).toMatchObject({ kind: "life-os-limbus", catalogVersion: catalog.metadata.version, state: restored });
  await page.getByRole("dialog", { name: "관리실 백업", exact: true }).getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  expect((await read(page.request)).state).toEqual(restored);
});

test("recovers the unsaved draft after browser back navigation", async ({ page, limbus }) => {
  await limbus.seed(createEmptyLimbusWorkspace());
  await page.goto("/games");
  const openLimbus = () => page.locator("#app-main").getByRole("link", { name: "림버스 컴퍼니 전용 페이지", exact: true }).click();
  await openLimbus();
  await tab(page, "육성·계산");
  await manager(page).getByLabel("경험치 총량", { exact: true }).fill("333");
  await page.goBack();
  await expect(page).toHaveURL(/\/games$/);
  await openLimbus();
  const recovery = page.getByRole("alertdialog", { name: "저장하지 않은 임시 초안을 복구할까요?", exact: true });
  await expect(recovery).toBeVisible();
  await recovery.getByRole("button", { name: "임시 초안 복구", exact: true }).click();
  await tab(page, "육성·계산");
  await expect(manager(page).getByLabel("경험치 총량", { exact: true })).toHaveValue("333");
  expect((await read(page.request)).state.resources.exp).toBe(0);
  const saved = await save(page);
  expect(saved.state.resources.exp).toBe(333);
});
