import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { emptyFgoAccount, newOwnedServant, type FgoAccount, type FgoDetail, type FgoEntity } from "../../src/modules/fgo/types";
import { defaultFgoEquipTraining, defaultFgoServantTraining } from "../../src/modules/fgo/training-types";

const path = "/games/workspaces/fate-grand-order";
const raw = JSON.parse(readFileSync(new URL("../../src/modules/fgo/fixtures/training.json", import.meta.url), "utf8")) as typeof import("../../src/modules/fgo/fixtures/training.json");
// External data only is replaced. Account persistence uses the real authenticated API.
const entity = (value: typeof raw.servant | typeof raw.equip, kind: "servant" | "equip"): FgoEntity => ({ id: value.id, collectionNo: value.collectionNo, name: value.name, rarity: value.rarity, kind, className: "className" in value ? value.className : "", atkMax: value.atkMax, hpMax: value.hpMax, face: "ascension" in value.extraAssets.faces ? Object.values(value.extraAssets.faces.ascension)[0] : Object.values(value.extraAssets.faces.equip)[0] });
const servant = entity(raw.servant, "servant"), equip = entity(raw.equip, "equip");
const detail = (isEquip: boolean): FgoDetail => ({ ...(isEquip ? equip : servant), illustrations: [], skills: [], noblePhantasms: [], ascensionMaterials: {}, skillMaterials: {}, appendSkillMaterials: {}, ...(!isEquip ? { coin: raw.servant.coin.item } : {}), training: { expGrowth: isEquip ? raw.equip.expGrowth : raw.servant.expGrowth, maxLevel: isEquip ? raw.equip.lvMax : raw.servant.lvMax, ascensionMaxLevels: isEquip ? raw.equip.ascensionAdd.lvMax.ascension : raw.servant.ascensionAdd.lvMax.ascension, ...(!isEquip ? { grailCosts: raw.grailCosts["5"] } : {}) } });
async function getAccount(page: Page) { const response = await page.request.get("/api/v1/fgo/account?region=KR"); expect(response.ok()).toBe(true); return await response.json() as FgoAccount; }
async function replace(page: Page, data: FgoAccount["data"]) { const current = await getAccount(page); const response = await page.request.put("/api/v1/fgo/account?region=KR", { data: { data, expectedUpdatedAt: current.updatedAt } }); expect(response.ok()).toBe(true); }

test("FGO servant EXP, grail coins and CE EXP goals persist through the actual account API", async ({ page }) => {
  test.setTimeout(90000);
  const original = await getAccount(page);
  try {
    const data = emptyFgoAccount("KR").data;
    const owned = newOwnedServant(servant.id); owned.level = 100; owned.current.ascension = owned.target.ascension = 4; owned.training = { ...defaultFgoServantTraining(), grails: 5 };
    data.servants = [owned];
    data.equips = [{ id: equip.id, level: 1, copies: 1, limitBreak: true, training: defaultFgoEquipTraining(true) }];
    await replace(page, data);
    await page.route("**/api/v1/fgo/catalog?*", (route) => route.fulfill({ json: { region: "KR", fetchedAt: "2026-10-26T00:00:00Z", servants: [servant], equips: [equip], items: [] } }));
    await page.route("**/api/v1/fgo/detail?*", (route) => route.fulfill({ json: detail(new URL(route.request().url()).searchParams.get("kind") === "equip") }));
    await page.goto(path);
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click();
    await page.getByRole("button", { name: "육성 설정", exact: true }).click();
    await page.getByLabel("목표 서번트 레벨", { exact: true }).fill("102");
    await page.getByLabel("현재 레벨에서 얻은 EXP", { exact: true }).fill("0");
    await page.getByLabel("목표 예장 레벨", { exact: true }).fill("100");
    await page.getByRole("checkbox", { name: "직접 확인한 QP로 추정", exact: true }).check();
    await page.getByLabel("예장 재료 1장당 예상 QP", { exact: true }).fill("500");
    const savedResponse = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/v1/fgo/account"));
    await page.getByRole("button", { name: "변경 저장", exact: true }).click(); expect((await savedResponse).ok()).toBe(true);
    const saved = await getAccount(page);
    expect(saved.data.servants[0]).toMatchObject({ targetLevel: 102, training: { grails: 5, expProgress: 0 } });
    expect(saved.data.equips[0]).toMatchObject({ targetLevel: 100, training: { limitBreakCount: 4, qpPerFeed: 500 } });
    await page.evaluate(() => sessionStorage.clear()); await page.reload();
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click(); await page.getByRole("button", { name: "육성 설정", exact: true }).click();
    await expect(page.getByLabel("목표 서번트 레벨", { exact: true })).toHaveValue("102");
    await expect(page.getByLabel("현재 레벨에서 얻은 EXP", { exact: true })).toHaveValue("0");
    await expect(page.getByLabel("목표 예장 레벨", { exact: true })).toHaveValue("100");
    await expect(page.getByRole("combobox", { name: "예장 해방 횟수", exact: true })).toContainText("최대 해방");
    await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
    await page.getByRole("tab", { name: "육성 계획", exact: true }).click();
    const result = page.getByRole("region", { name: "레벨·예장 강화 결과", exact: true });
    const svt = result.locator("article").filter({ hasText: servant.name });
    const ce = result.locator("article").filter({ hasText: equip.name });
    await expect(svt).toContainText("40,623,000"); await expect(svt).toContainText("15,000,000"); await expect(svt).toContainText("30개");
    await expect(ce).toContainText("16,665,000"); await expect(ce).toContainText("926장"); await expect(ce).toContainText("463,000");
    await expect(page.getByText("별도 예장 QP 추정 463,000 · 위 합계에 미포함", { exact: true })).toBeVisible();
  } finally { await replace(page, original.data); }
});
