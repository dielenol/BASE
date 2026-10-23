import { expect, test, type Page } from "@playwright/test";
import type { FgoBattleData } from "../../src/modules/fgo/battle-types";
import type { FgoEventData, FgoQuestData } from "../../src/modules/fgo/event-types";
import type { FgoCatalog } from "../../src/modules/fgo/types";

const path = "/games/workspaces/fate-grand-order";
const catalog: FgoCatalog = { region: "KR", fetchedAt: "2026-10-24", servants: [{ id: 100100, collectionNo: 2, kind: "servant", name: "알트리아 펜드래곤", rarity: 5, className: "saber", face: "https://static.atlasacademy.io/KR/Faces/f_1001000.png", atkMax: 11221, hpMax: 15150 }], equips: [{ id: 9400010, collectionNo: 1, kind: "equip", name: "완강", rarity: 1, className: "", face: "https://static.atlasacademy.io/KR/Faces/f_94000100.png", atkMax: 100, hpMax: 300 }], items: [] };
const battle: FgoBattleData = { region: "KR", servant: { id: 100100, name: "알트리아 펜드래곤", className: "saber", attribute: "earth", atkGrowth: Array(120).fill(10000), noblePhantasms: [{ id: 1, name: "시험용 일반 보구", card: "buster", target: "all", multipliers: Array.from({ length: 5 }, () => [3, 4, 4.5, 4.75, 5]), distribution: [100], npGain: [86, 86, 86, 86, 86], supported: true, warnings: [] }] }, equip: null, sourceUrl: "https://api.atlasacademy.io/nice/KR/servant/100100" };
const event: FgoEventData = { region: "KR", id: 80520, name: "검증용 이벤트", startAt: "2026-10-01T00:00:00Z", endAt: "2026-10-31T00:00:00Z", currencies: [{ id: 1, name: "이벤트 화폐", icon: "https://static.atlasacademy.io/KR/Items/6501.png", traits: [11016] }], shop: [{ id: 1, name: "교환 보상", detail: "", currencyId: 1, unitCost: 100, quantity: 1, limit: 10, rewardType: "item", rewardIds: [6501], rewardIcon: "https://static.atlasacademy.io/KR/Items/6501.png", conditions: [] }], quests: [{ id: 94141608, name: "검증용 주회", location: "테스트", ap: 40, recommendLevel: "90", phases: [1], openedAt: "2026-10-01T00:00:00Z", closedAt: "2026-10-31T00:00:00Z" }], sourceUrl: "https://api.atlasacademy.io/nice/KR/event/80520", notice: "공개 데이터" };
const quest: FgoQuestData = { region: "KR", sourceRegion: "JP", id: 94141608, phase: 1, name: "검증용 주회", ap: 40, recommendLevel: "90", waves: [1, 2, 3].map((wave) => ({ wave, enemies: [{ id: wave, name: "검증용 적", className: "saber", hp: 100, atk: 1, level: 1, face: "", traits: [], attribute: "earth", npRate: 100 }] })), drops: [{ type: "item", itemId: 1, quantity: 3, expectedStacks: 2, samples: 100 }], sourceUrl: "https://api.atlasacademy.io/nice/JP/quest/94141608/1", notice: "한국 통계 미제공 · 일본 자료 참고" };

async function fixtures(page: Page) {
  await page.route("**/api/v1/fgo/catalog?*", (route) => route.fulfill({ json: catalog }));
  await page.route("**/api/v1/fgo/battle?*", (route) => route.fulfill({ json: new URL(route.request().url()).searchParams.has("craftEssenceId") ? { ...battle, equip: { id: 9400010, name: "완강", atkGrowth: Array(100).fill(100) } } : battle }));
  await page.route("**/api/v1/fgo/calendar?*", (route) => route.fulfill({ json: { region: "KR", month: "2026-10", fetchedAt: "2026-10-24", notice: "", entries: [{ id: "event:80520", kind: "event", title: event.name, startAt: event.startAt, endAt: event.endAt, confidence: "confirmed", source: "atlas", sourceUrl: event.sourceUrl, image: null, servantIds: [], summonType: null }] } }));
  await page.route("**/api/v1/fgo/event?*", (route) => route.fulfill({ json: event }));
  await page.route("**/api/v1/fgo/quest?*", (route) => route.fulfill({ json: quest }));
  await page.route("**/api/v1/fgo/advanced?*", (route) => route.fulfill({ json: { region: "KR", notice: "강화 변형 포함", entries: [{ id: 100100, kind: "servant", attribute: "earth", traits: [{ id: 2002, name: "dragon" }], npCards: ["Buster"], effects: ["upAtk"], normalEffect: "", mlbEffect: "" }, { id: 9400010, kind: "equip", attribute: "", traits: [], npCards: [], effects: ["upDefence"], normalEffect: "방어 3%", mlbEffect: "방어 5%" }] } }));
}
async function select(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("FGO advanced filters distinguish NP cards and normal/MLB craft essence effects", async ({ page }) => {
  await fixtures(page); await page.goto(path);
  await page.getByRole("button", { name: "보구·특성·스킬 효과 고급 검색" }).click();
  await select(page, "보구 카드", "Arts");
  await expect(page.getByText("검색 결과가 없어요", { exact: true })).toBeVisible();
  await select(page, "보구 카드", "Buster");
  await expect(page.getByRole("button", { name: "알트리아 펜드래곤 상세 보기" })).toBeVisible();
  await page.getByRole("tab", { name: "개념예장", exact: true }).click();
  await expect(page.getByText("일반: 방어 3%")).toBeVisible(); await expect(page.getByText("최대해방: 방어 5%")).toBeVisible();
});

test("FGO real-stat battle flow imports waves, rejects NP shortage and preserves inputs across tabs", async ({ page }) => {
  test.setTimeout(60000); await fixtures(page); await page.goto(path);
  await page.getByRole("tab", { name: "전투·3턴", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "전투·3턴", exact: true });
  await expect(panel.getByRole("img", { name: "알트리아 펜드래곤", exact: true })).toHaveAttribute("src", catalog.servants[0].face);
  await select(page, "장착 개념예장", "완강 · ★1 · No.1");
  await expect(panel.getByRole("img", { name: "완강", exact: true })).toBeVisible();
  await panel.getByLabel("퀘스트 ID", { exact: true }).fill("94141608");
  await panel.getByRole("button", { name: "적 편성 가져오기" }).click();
  await expect(panel.getByLabel("3턴 시뮬레이션 결과")).toContainText("현재 편성으로 3턴 불가");
  await panel.getByLabel("1턴 보구 후 고정 충전 (%)", { exact: true }).fill("100");
  await panel.getByLabel("2턴 보구 후 고정 충전 (%)", { exact: true }).fill("100");
  await expect(panel.getByLabel("3턴 시뮬레이션 결과")).toContainText("입력한 조건에서 3턴 가능");
  await page.getByRole("tab", { name: "도감", exact: true }).click();
  await page.getByRole("tab", { name: "전투·3턴", exact: true }).click();
  await expect(panel.getByLabel("2턴 보구 후 고정 충전 (%)", { exact: true })).toHaveValue("100");
  await panel.getByLabel("시작 NP (%) · 예장·어펜드 포함", { exact: true }).fill("");
  await expect(panel.getByLabel("3턴 시뮬레이션 결과")).not.toBeVisible();
  await panel.getByRole("button", { name: "보구 피해", exact: true }).click();
  await expect(panel.getByLabel("보구 피해 결과")).toBeVisible();
  await panel.getByRole("button", { name: "3턴 시뮬레이터" }).click();
  await expect(panel.getByLabel("3턴 시뮬레이션 결과")).toContainText("입력한 조건에서 3턴 가능");
});

test("FGO event shop converts stack bonuses into runs, AP and apples", async ({ page }) => {
  await fixtures(page); await page.goto(path);
  await page.getByRole("tab", { name: "이벤트 파밍", exact: true }).click();
  await select(page, "파밍 이벤트 선택", "검증용 이벤트");
  await page.getByLabel("교환 보상 교환 횟수 (1)", { exact: true }).fill("2");
  await page.getByLabel("이벤트 화폐 보유량", { exact: true }).fill("20");
  await page.getByLabel("이벤트 화폐 묶음당 추가 개수", { exact: true }).fill("2");
  await page.getByLabel("앞으로 자연 회복할 시간", { exact: true }).fill("0");
  await select(page, "이벤트 주회 퀘스트", "검증용 주회 · Lv.90 · 40AP");
  const result = page.getByRole("region", { name: "이벤트 파밍 계산 결과" });
  await expect(result).toContainText("필요 18회 · 720AP");
  await expect(result).toContainText("금사과만 사용하면 6개");
  await expect(page.getByText(/통계 출처: JP/)).toBeVisible();
});

test("FGO copy probability separates ordinary, paid daily and guaranteed pools", async ({ page }) => {
  await fixtures(page); await page.goto(path);
  await page.getByRole("tab", { name: "소환 확률", exact: true }).click();
  const result = page.getByLabel("복수 획득 확률 결과", { exact: true });
  await expect(result).toContainText("110회 · 기본 100 + 보너스 10");
  await page.getByLabel("대상 개별 확률 (%)", { exact: true }).fill("0");
  await page.getByRole("checkbox", { name: "반복 330회 확정 소환 적용" }).check();
  await page.getByLabel("현재 픽업 미획득 천장 진행 (0~329)", { exact: true }).fill("329");
  await expect(result).toContainText("100%");
  await select(page, "소환 방식", "유료 일일 1회 (유료 1개/일)");
  await page.getByLabel("유료 성정석 예산", { exact: true }).fill("5");
  await page.getByLabel("같은 배너의 이용 가능 일수", { exact: true }).fill("10");
  await expect(result).toContainText("5회 · 유료 성정석 5개 사용 · 보너스 없음");
  await select(page, "소환 방식", "복주머니·확정 풀 (확정 슬롯 1개)");
  await expect(page.getByRole("alert").filter({ hasText: "예산이 확정 소환 비용보다 부족" })).toBeVisible();
  await page.getByLabel("유료 성정석 예산", { exact: true }).fill("15");
  await expect(result).toContainText("확정 슬롯 1회 (1/5)");
  await expect(result).toContainText("20%");
  await page.getByLabel("확정 풀 전체 대상 수", { exact: true }).fill("-");
  await expect(result).not.toBeVisible();
  await select(page, "소환 방식", "일반 성정석·호부 (10+1)");
  await expect(result).toBeVisible();
  await select(page, "소환 방식", "복주머니·확정 풀 (확정 슬롯 1개)");
  await expect(page.getByLabel("확정 풀 전체 대상 수", { exact: true })).toHaveValue("5");
  await expect(result).toContainText("20%");
});
