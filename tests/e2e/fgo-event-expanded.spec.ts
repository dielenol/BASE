import { expect, test, type Page } from "@playwright/test";
import type { FgoEventData, FgoQuestData } from "../../src/modules/fgo/event-types";
import { emptyFgoAccount, type FgoAccount, type FgoCatalog } from "../../src/modules/fgo/types";

const path = "/games/workspaces/fate-grand-order";
const icon = "https://static.atlasacademy.io/KR/Items/6501.png";
const catalog: FgoCatalog = { region: "KR", fetchedAt: "2026-10-26", servants: [], equips: [{ id: 9403180, collectionNo: 795, name: "포인트 보너스 예장", kind: "equip", rarity: 5, className: "", face: "https://static.atlasacademy.io/JP/Faces/f_94031800.png", atkMax: 0, hpMax: 3000 }], items: [{ id: 6501, name: "교환 재료", icon }] };
const event: FgoEventData = {
  region: "KR", id: 80102, name: "복합 화폐와 포인트 검증 이벤트", startAt: "2026-10-01T00:00:00Z", endAt: "2026-10-31T00:00:00Z", sourceUrl: "https://api.atlasacademy.io/nice/KR/event/80102", notice: "외부 공개 자료 시험용 응답",
  currencies: [{ id: 100, name: "금 화폐", icon, traits: [] }, { id: 101, name: "은 화폐", icon, traits: [] }, { id: 102, name: "명성 포인트", icon, traits: [10289], kind: "point" }],
  shop: [{ id: 11, name: "교환 재료", detail: "", currencyId: 100, unitCost: 44, costs: [{ currencyId: 100, unitCost: 44 }, { currencyId: 101, unitCost: 5 }], quantity: 2, limit: 10, rewardType: "item", rewardIds: [6501], rewardIcon: icon, conditions: [] }],
  quests: [{ id: 20, name: "동시 획득 노드", location: "검증", ap: 40, recommendLevel: "90", phases: [1], openedAt: "2026-10-01", closedAt: "2026-10-31" }],
};
const quest: FgoQuestData = { region: "KR", sourceRegion: "JP", id: 20, phase: 1, name: "동시 획득 노드", ap: 40, recommendLevel: "90", waves: [], drops: [{ type: "item", itemId: 100, quantity: 3, expectedStacks: 11, samples: 100 }, { type: "item", itemId: 101, quantity: 1, expectedStacks: 5, samples: 100 }], sourceUrl: "https://api.atlasacademy.io/nice/JP/quest/20/1", notice: "일본 서버 공개 표본" };

async function externalFixtures(page: Page) {
  await page.route("**/api/v1/fgo/catalog?*", (route) => route.fulfill({ json: catalog }));
  await page.route("**/api/v1/fgo/calendar?*", (route) => route.fulfill({ json: { region: "KR", month: "2026-10", fetchedAt: "2026-10-26", notice: "", entries: [{ id: `event:${event.id}`, kind: "event", title: event.name, startAt: event.startAt, endAt: event.endAt, confidence: "confirmed", source: "atlas", sourceUrl: event.sourceUrl, image: null, servantIds: [], summonType: null }] } }));
  await page.route("**/api/v1/fgo/event?*", (route) => route.fulfill({ json: new URL(route.request().url()).searchParams.has("equipId") ? { bonuses: [{ equipId: 9403180, itemId: 102, name: "포인트 보너스 예장", face: catalog.equips[0].face, kind: "percent", normal: 30, maxLimitBreak: 60 }], notice: "RateCount 기준 포인트 증가율" } : event }));
  await page.route("**/api/v1/fgo/quest?*", (route) => route.fulfill({ json: quest }));
  await page.route("**/api/v1/fgo/summon-banners?*", (route) => route.fulfill({ json: { sourceRegion: "JP", fetchedAt: "2026-10-26", banners: [], sourceUrl: "https://raw.githubusercontent.com/chaldea-center/chaldea-data/main/wiki/summons.json" } }));
}
async function select(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
async function getAccount(page: Page) {
  const response = await page.request.get("/api/v1/fgo/account?region=KR");
  expect(response.ok()).toBe(true);
  return await response.json() as FgoAccount;
}
async function replaceAccount(page: Page, data: FgoAccount["data"]) {
  const current = await getAccount(page);
  const response = await page.request.put("/api/v1/fgo/account?region=KR", { data: { data, expectedUpdatedAt: current.updatedAt } });
  expect(response.ok()).toBe(true);
}

test.describe("FGO expanded event plans", () => {
  let original: FgoAccount | undefined;
  test.beforeEach(async ({ page }) => {
    original = await getAccount(page);
    await replaceAccount(page, emptyFgoAccount("KR").data);
  });
  test.afterEach(async ({ page }) => {
    if (original) await replaceAccount(page, original.data);
    original = undefined;
  });

  test("combines shop currencies and point CE percentages, saves confirmed AP and restores persisted plans", async ({ page }) => {
    test.setTimeout(90_000);
    await externalFixtures(page); await page.goto(path);
    await page.getByRole("tab", { name: "이벤트 파밍", exact: true }).click();
    await select(page, "파밍 이벤트 선택", event.name);
    await expect(page.getByText("1회: 금 화폐 44개 + 은 화폐 5개 · 한도 10회", { exact: true })).toBeVisible();
    await page.getByLabel("교환 재료 교환 횟수 (11)", { exact: true }).fill("3");
    await select(page, "이벤트 주회 퀘스트", "동시 획득 노드 · Lv.90 · 40AP");
    await page.getByLabel("명성 포인트 목표 누적량", { exact: true }).fill("1000");
    const result = page.getByRole("region", { name: "이벤트 파밍 계산 결과" });
    await expect(result).toContainText("필요 자료 부족회 · 자료 부족AP");
    await page.getByLabel("명성 포인트 주회당 기본 기대량 (직접 확인)", { exact: true }).fill("100");
    await page.getByLabel("확인한 AP 할인율 (%)", { exact: true }).fill("50");
    await page.getByLabel("앞으로 자연 회복할 시간", { exact: true }).fill("0");
    await page.getByLabel("보너스 예장 이름 또는 도감번호", { exact: true }).fill("795");
    await page.getByRole("button", { name: /포인트 보너스 예장/ }).click();
    await expect(page.getByText(/일반 \+30% \/ 최대해방 \+60%/)).toBeVisible();
    await select(page, "보너스 예장 해방 상태", "최대해방");
    await page.getByRole("button", { name: "이 예장 구성으로 보너스 설정", exact: true }).click();
    await expect(page.getByLabel("명성 포인트 획득량 증가 (%)", { exact: true })).toHaveValue("60");
    await expect(result).toContainText("금 화폐 · 부족 132개");
    await expect(result).toContainText("은 화폐 · 부족 15개");
    await expect(result).toContainText("필요 7회 · 140AP");
    await expect(result).toContainText("금사과만 사용하면 1개");
    await select(page, "AP 비용 적용 방식", "게임에서 확인한 AP 직접 입력");
    await expect(result).not.toBeVisible();
    await page.getByLabel("게임에서 확인한 주회당 AP", { exact: true }).fill("13");
    await expect(result).toContainText("필요 7회 · 91AP");

    const pending = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/v1/fgo/account"));
    await page.getByRole("button", { name: "변경 저장", exact: true }).click();
    expect((await pending).ok()).toBe(true);
    await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
    expect((await getAccount(page)).data.calculators.event?.plans["80102"]).toMatchObject({ purchases: { "11": 3 }, pointTargets: { "102": 1000 }, pointBase: { "102": 100 }, percentageBonuses: { "102": 60 }, apDiscount: 50, effectiveAp: 13 });
    await page.evaluate(() => sessionStorage.clear()); await page.reload();
    await page.getByRole("tab", { name: "이벤트 파밍", exact: true }).click();
    await expect(result).toContainText("필요 7회 · 91AP");
    await expect(page.getByLabel("게임에서 확인한 주회당 AP", { exact: true })).toHaveValue("13");
    await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
    await page.getByLabel("게임에서 확인한 주회당 AP", { exact: true }).fill("-1");
    await expect(result).not.toBeVisible();
    await page.getByLabel("게임에서 확인한 주회당 AP", { exact: true }).fill("0");
    await expect(result).toContainText("필요 7회 · 0AP");
  });
});
