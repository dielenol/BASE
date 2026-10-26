import { expect, test, type Page } from "@playwright/test";
import { emptyFgoAccount, type FgoAccount, type FgoCatalog } from "../../src/modules/fgo/types";
import type { FgoBattleData } from "../../src/modules/fgo/battle-types";

const path = "/games/workspaces/fate-grand-order";
const catalog: FgoCatalog = {
  region: "KR", fetchedAt: "2026-10-26", items: [], equips: [],
  servants: [
    { id: 100100, collectionNo: 2, kind: "servant", name: "알트리아 펜드래곤", rarity: 5, className: "saber", face: "https://static.atlasacademy.io/KR/Faces/f_1001000.png", atkMax: 11221, hpMax: 15150 },
    { id: 200100, collectionNo: 11, kind: "servant", name: "에미야", rarity: 4, className: "archer", face: "https://static.atlasacademy.io/KR/Faces/f_2001000.png", atkMax: 9398, hpMax: 11521 },
  ],
};
function battle(id: number): FgoBattleData {
  const entity = catalog.servants.find((entry) => entry.id === id)!;
  const card = { distribution: [100], npGain: [100, 100, 100, 100, 100] };
  return { region: "KR", sourceUrl: `https://api.atlasacademy.io/nice/KR/servant/${id}`, equip: null, servant: {
    id, name: entity.name, className: entity.className, attribute: "earth", atkGrowth: Array(120).fill(10000),
    cards: ["arts", "arts", "buster", "buster", "quick"], commandCards: { arts: card, buster: card, quick: card, extra: card },
    noblePhantasms: [{ id: 1, name: "검증용 Arts 보구", card: "arts", target: "all", multipliers: Array.from({ length: 5 }, () => [3, 4, 4.5, 4.75, 5]), distribution: [100], npGain: [100, 100, 100, 100, 100], supported: true, warnings: [] }],
    skills: [
      { id: 10, name: "검증용 확정 충전", slot: 1, source: "skill", levels: 1, cooldown: [7], effects: [{ id: "charge", label: "NP 충전", kind: "charge", target: "self", values: [[100]], turns: [[-1]] }], warnings: [] },
      { id: 11, name: "검증용 패시브", slot: 0, source: "passive", levels: 1, cooldown: [], effects: [{ id: "attack", label: "공격력 증가", kind: "attack", target: "self", values: [[20]], turns: [[-1]] }], warnings: [] },
    ],
  } };
}
async function select(page: Page, label: string, name: string | RegExp) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name, exact: true }).click();
}
async function account(page: Page) {
  const response = await page.request.get("/api/v1/fgo/account?region=KR");
  expect(response.ok()).toBe(true); return await response.json() as FgoAccount;
}
async function replace(page: Page, data: FgoAccount["data"]) {
  const current = await account(page);
  const response = await page.request.put("/api/v1/fgo/account?region=KR", { data: { data, expectedUpdatedAt: current.updatedAt } });
  expect(response.ok()).toBe(true);
}

test("FGO automatic skills, guts, command cards and replacement retain their own gauges", async ({ page }) => {
  test.setTimeout(90_000);
  const original = await account(page);
  try {
    await replace(page, emptyFgoAccount("KR").data);
    await page.route("**/api/v1/fgo/catalog?*", (route) => route.fulfill({ json: catalog }));
    await page.route("**/api/v1/fgo/battle?*", (route) => route.fulfill({ json: battle(Number(new URL(route.request().url()).searchParams.get("servantId"))) }));
    await page.goto(path);
    await page.getByRole("tab", { name: "전투·3턴", exact: true }).click();
    await page.getByRole("button", { name: "3턴 시뮬레이터", exact: true }).click();
    await expect(page.getByRole("region", { name: "자동 효과 설정", exact: true })).toContainText("검증용 패시브");
    await select(page, "스킬 1 버전", "검증용 확정 충전 · #10");
    await page.getByLabel("시작 NP (%) · 자동 효과 제외", { exact: true }).fill("0");
    for (const turn of [1, 2, 3]) {
      await select(page, `${turn}웨이브 적 수`, "적 1명");
      await page.getByLabel(`${turn}웨이브 적 1 HP`, { exact: true }).fill("100");
    }
    await select(page, "1웨이브 적 1 거츠 수", "1회 · 확정 부활 HP 입력");
    await page.getByLabel("1웨이브 적 1 거츠 1 후 HP", { exact: true }).fill("100");
    await select(page, "1턴 선택 카드 수", "3장");
    await select(page, "1턴 카드 3", "Buster 일반 카드");
    await page.getByLabel("1턴 보구 후 고정 충전 (%)", { exact: true }).fill("100");
    await select(page, "교체 공격자 사용", "추가 공격자 1명 설정");
    await select(page, "교체 서번트", "에미야 · archer");
    await expect(page.getByRole("img", { name: "교체 에미야", exact: true })).toHaveAttribute("src", catalog.servants[1].face);
    await page.getByLabel("교체 시작 NP (%) · 자동 효과 제외", { exact: true }).fill("100");
    await select(page, "2턴 공격자", "교체 · 에미야");
    const result = page.getByLabel("3턴 시뮬레이션 결과", { exact: true });
    await expect(result).toContainText("입력한 조건에서 3턴 가능");
    await expect(result).toContainText("거츠 발동");
    await expect(result).toContainText("2턴 · 에미야");
    await expect(result).toContainText("3턴 · 알트리아 펜드래곤");
    const save = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/v1/fgo/account"));
    await page.getByRole("button", { name: "변경 저장", exact: true }).click();
    expect((await save).ok()).toBe(true);
    await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
    await page.evaluate(() => sessionStorage.clear()); await page.reload();
    await page.getByRole("tab", { name: "전투·3턴", exact: true }).click();
    await expect(result).toContainText("입력한 조건에서 3턴 가능");
    await expect(page.getByLabel("1웨이브 적 1 거츠 1 후 HP", { exact: true })).toHaveValue("100");
    await expect(page.getByRole("combobox", { name: "2턴 공격자", exact: true })).toContainText("교체 · 에미야");
    await select(page, "1웨이브 적 1 브레이크 후 게이지 수", "1개 추가");
    await expect(result).toContainText("현재 편성으로 3턴 불가");
    await expect(result).toContainText("브레이크");
  } finally { await replace(page, original.data); }
});
