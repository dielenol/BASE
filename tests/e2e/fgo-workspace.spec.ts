import { expect, test, type Page } from "@playwright/test";

import { emptyFgoAccount, type FgoAccount, type FgoCatalog, type FgoDetail, type FgoEntity, type FgoRegion } from "../../src/modules/fgo/types";

const path = "/games/workspaces/fate-grand-order";
const servant: FgoEntity = { id: 100100, collectionNo: 2, name: "알트리아 펜드래곤", kind: "servant", rarity: 5, className: "saber", face: "https://static.atlasacademy.io/KR/Faces/f_1001000.png", atkMax: 11221, hpMax: 15150 };
const equip: FgoEntity = { id: 9400010, collectionNo: 1, name: "완강", kind: "equip", rarity: 1, className: "", face: "https://static.atlasacademy.io/KR/Faces/f_94000100.png", atkMax: 0, hpMax: 300 };
const piece = { id: 7001, name: "세이버 피스", icon: "https://static.atlasacademy.io/KR/Items/7001.png" };
const fetchedAt = "2026-10-23T00:00:00.000Z";

async function fixtureExternalData(page: Page) {
  await page.route("**/api/v1/fgo/catalog?*", async (route) => {
    const region = new URL(route.request().url()).searchParams.get("region") as FgoRegion;
    const catalog: FgoCatalog = { region, fetchedAt, servants: [{ ...servant, name: region === "JP" ? "アルトリア・ペンドラゴン" : servant.name }], equips: [equip], items: [piece] };
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/v1/fgo/detail?*", async (route) => {
    const isEquip = new URL(route.request().url()).searchParams.get("kind") === "equip";
    const detail: FgoDetail = {
      ...(isEquip ? equip : servant),
      illustrations: isEquip
        ? [{ label: "개념예장 일러스트", url: "https://static.atlasacademy.io/KR/CharaGraph/9400010/9400010a.png" }]
        : [1, 2].map((n) => ({ label: `영기재림 ${n}`, url: `https://static.atlasacademy.io/KR/CharaGraph/100100/100100a@${n}.png` })),
      skills: [{ name: "마력방출", detail: "자신의 버스터 카드 성능을 상승", icon: "" }], noblePhantasms: [],
      ascensionMaterials: { "0": { items: [{ item: piece, amount: 5 }], qp: 100000 } }, skillMaterials: {}, appendSkillMaterials: {},
    };
    await route.fulfill({ json: detail });
  });
  await page.route("**/api/v1/fgo/farming?*", (route) => route.fulfill({ json: {
    region: "KR", sourceRegion: "JP", fetchedAt, notice: "일본 집계 통계 · 한국 서버에 공개된 퀘스트",
    quests: [{ id: 93000001, name: "검의 수련장", location: "칼데아 게이트", ap: 20, runs: 200, drops: { "7001": 0.5 }, sourceUrl: "https://sites.google.com/view/fgo-domus-aurea" }],
  } }));
}

async function getAccount(page: Page, region: FgoRegion) {
  const response = await page.request.get(`/api/v1/fgo/account?region=${region}`);
  expect(response.ok()).toBe(true);
  return await response.json() as FgoAccount;
}

async function replaceAccount(page: Page, region: FgoRegion, data: FgoAccount["data"]) {
  const current = await getAccount(page, region);
  const response = await page.request.put(`/api/v1/fgo/account?region=${region}`, { data: { data, expectedUpdatedAt: current.updatedAt } });
  expect(response.ok()).toBe(true);
}

async function save(page: Page) {
  const response = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().includes("/api/v1/fgo/account"));
  await page.getByRole("button", { name: "변경 저장", exact: true }).click();
  expect((await response).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
}

async function expectContainedFields(page: Page) {
  const issues = await page.getByRole("tabpanel", { name: "내 칼데아", exact: true }).locator("label").evaluateAll((labels) => labels.flatMap((label) => {
    const caption = label.querySelector("span");
    const control = label.querySelector("input, [role=combobox]");
    if (!caption || !control) return [];
    const parent = label.getBoundingClientRect();
    const text = caption.getBoundingClientRect();
    const input = control.getBoundingClientRect();
    const contained = input.left >= parent.left - 1 && input.right <= parent.right + 1 && text.right <= parent.right + 1 && text.bottom <= input.top + 1;
    return contained && label.scrollWidth <= label.clientWidth + 1 ? [] : [caption.textContent];
  }));
  expect(issues).toEqual([]);
}

test("FGO images, ownership, growth goals, inventory and farming form a persisted flow", async ({ page }) => {
  test.setTimeout(90000);
  const original = await getAccount(page, "KR");
  try {
    await replaceAccount(page, "KR", emptyFgoAccount("KR").data);
    await fixtureExternalData(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "페이트 그랜드 오더", exact: true })).toBeVisible();
    const card = page.locator("article").filter({ has: page.getByRole("button", { name: `${servant.name} 상세 보기` }) });
    await expect(card.getByRole("img")).toHaveAttribute("src", servant.face);
    await card.getByRole("button", { name: `${servant.name} 상세 보기` }).click();
    const dialog = page.getByRole("dialog", { name: servant.name });
    await expect(dialog.getByRole("img", { name: `${servant.name} 영기재림 1` })).toHaveAttribute("src", /CharaGraph\/100100\//);
    await dialog.getByRole("combobox", { name: "일러스트 선택" }).click();
    await page.getByRole("option", { name: "영기재림 2", exact: true }).click();
    await expect(dialog.getByRole("img", { name: `${servant.name} 영기재림 2` })).toHaveAttribute("src", /@2\.png$/);
    await dialog.getByRole("button", { name: "내 칼데아에 등록", exact: true }).click();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("tab", { name: "개념예장", exact: true }).click();
    await page.getByRole("button", { name: `${equip.name} 상세 보기` }).click();
    const ceDialog = page.getByRole("dialog", { name: equip.name, exact: true });
    await expect(ceDialog.getByRole("img", { name: `${equip.name} 개념예장 일러스트` })).toHaveAttribute("src", /CharaGraph\/9400010\//);
    await ceDialog.getByRole("button", { name: "내 칼데아에 등록", exact: true }).click();
    await ceDialog.getByRole("button", { name: "Close", exact: true }).click();
    const homeLink = (page.viewportSize()?.width ?? 1280) < 1024 ? "BASE 홈" : "Today";
    await page.getByRole("link", { name: homeLink, exact: true }).click();
    await expect(page).toHaveURL(/\/today$/);
    await page.goBack();
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click();
    await expect(page.getByRole("heading", { name: servant.name, exact: true })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await expect(page.getByText(/이 탭에 남아 있던 미저장 변경을 복원했어요/)).toBeVisible();
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click();
    await page.getByRole("button", { name: "육성 설정", exact: true }).click();
    await expectContainedFields(page);
    await page.getByRole("combobox", { name: "목표 영기재림", exact: true }).click();
    await page.getByRole("option", { name: "1", exact: true }).click();
    await page.getByRole("combobox", { name: "예장 해방 횟수", exact: true }).click();
    await page.getByRole("option", { name: "4회 · 최대 해방 (MLB)", exact: true }).click();
    await save(page);
    await page.getByRole("tab", { name: "재료·주회", exact: true }).click();
    await page.getByLabel(piece.name, { exact: true }).fill("2");
    await page.getByLabel("보유 QP", { exact: true }).fill("40000");
    await save(page);
    await page.getByRole("tab", { name: "육성 계획", exact: true }).click();
    const material = page.locator("article").filter({ has: page.getByRole("heading", { name: piece.name, exact: true }) });
    await expect(material).toContainText("3개 부족");
    await expect(page.getByRole("tabpanel")).toContainText("60,000");
    await material.getByRole("button", { name: "주회 찾기" }).click();
    const quest = page.locator("article").filter({ has: page.getByRole("heading", { name: "검의 수련장", exact: true }) });
    await expect(quest).toContainText("120 AP");
    await expect(quest).toContainText("표본 200회");
    await page.reload();
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click();
    await expect(page.getByRole("heading", { name: servant.name, exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "예장 해방 횟수", exact: true })).toContainText("4회 · 최대 해방 (MLB)");
    const account = await getAccount(page, "KR");
    expect(account.data.servants[0].target.ascension).toBe(1);
    expect(account.data.inventory["7001"]).toBe(2);
    expect(account.data.qp).toBe(40000);
    await page.getByRole("link", { name: /이전 관리 기록/ }).click();
    await expect(page).toHaveURL(/view=records/);
    await expect(page.getByRole("button", { name: "새 파티", exact: true })).toBeVisible();
  } finally {
    await replaceAccount(page, "KR", original.data);
  }
});

test("FGO preserves unsaved changes on a save conflict and isolates server accounts", async ({ page }) => {
  test.setTimeout(90000);
  const originalKR = await getAccount(page, "KR");
  const originalJP = await getAccount(page, "JP");
  try {
    await replaceAccount(page, "KR", emptyFgoAccount("KR").data);
    await replaceAccount(page, "JP", emptyFgoAccount("JP").data);
    await fixtureExternalData(page);
    await page.goto(path);
    await page.getByRole("button", { name: "칼데아에 등록", exact: true }).click();
    await replaceAccount(page, "KR", { ...emptyFgoAccount("KR").data, qp: 123 });
    const response = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().includes("/api/v1/fgo/account"));
    await page.getByRole("button", { name: "변경 저장", exact: true }).click();
    expect((await response).status()).toBe(409);
    await expect(page.locator("[data-fgo-workspace]").getByRole("alert")).toContainText("다른 화면");
    await page.getByRole("tab", { name: "내 칼데아", exact: true }).click();
    await expect(page.getByRole("heading", { name: servant.name, exact: true })).toBeVisible();
    expect((await getAccount(page, "KR")).data.servants).toEqual([]);
    await page.getByRole("button", { name: "변경 버리기", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "계속", exact: true }).click();
    await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
    await expect(page.getByText("서버별 보유 정보가 따로 저장됩니다", { exact: true })).toBeVisible();
    await page.getByRole("combobox", { name: "게임 서버", exact: true }).click();
    await page.getByRole("option", { name: "일본 · JP", exact: true }).click();
    await page.getByRole("button", { name: "칼데아에 등록", exact: true }).click();
    await save(page);
    expect((await getAccount(page, "JP")).data.servants.map((entry) => entry.id)).toEqual([servant.id]);
    expect((await getAccount(page, "KR")).data.servants).toEqual([]);
  } finally {
    await replaceAccount(page, "KR", originalKR.data);
    await replaceAccount(page, "JP", originalJP.data);
  }
});
