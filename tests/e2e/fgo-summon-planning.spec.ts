import { expect, test, type Page } from "@playwright/test";

import type { FgoCalendarData, FgoScheduleEntry } from "../../src/modules/fgo/calendar-types";
import { fgoDateKey, newFgoSummonTarget } from "../../src/modules/fgo/summon-types";
import { emptyFgoAccount, type FgoAccount, type FgoCatalog, type FgoEntity, type FgoRegion } from "../../src/modules/fgo/types";

const workspacePath = "/games/workspaces/fate-grand-order";
const servantId = 501900;
const pickupId = "pickup:50030851";
const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const shiftDate = (date: string, days: number) => {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
};

async function fixtureExternalData(page: Page, today: string, calendarUnavailable = false) {
  await page.route("**/api/v1/fgo/catalog?*", async (route) => {
    const region = new URL(route.request().url()).searchParams.get("region") as FgoRegion;
    const servant: FgoEntity = {
      id: servantId, collectionNo: 37, name: region === "KR" ? "제갈공명(엘멜로이 2세)" : "諸葛孔明〔エルメロイⅡ世〕",
      kind: "servant", rarity: 5, className: "caster", face: `https://static.atlasacademy.io/${region}/Faces/f_5019000.png`, atkMax: 10598, hpMax: 14259,
    };
    const catalog: FgoCatalog = { region, fetchedAt: `${today}T00:00:00Z`, servants: [servant], equips: [], items: [] };
    await route.fulfill({ json: catalog });
  });
  await page.route("**/api/v1/fgo/calendar?*", async (route) => {
    if (calendarUnavailable) {
      await route.fulfill({ status: 503, json: { error: "FGO_DATA_UNAVAILABLE", message: "일정 연결 오류" } });
      return;
    }
    const params = new URL(route.request().url()).searchParams;
    const region = params.get("region") as FgoRegion;
    const entries: FgoScheduleEntry[] = [
      { id: "event:80520", kind: "event", title: `${region} 이벤트 일정`, startAt: `${today}T00:00:00+09:00`, endAt: `${today}T23:59:59+09:00`, confidence: "confirmed", source: "atlas", sourceUrl: `https://api.atlasacademy.io/nice/${region}/event/80520`, image: `https://static.atlasacademy.io/${region}/Banner/event_war_80501.png`, servantIds: [], summonType: null },
      { id: pickupId, kind: "pickup", title: `${region} 제갈공명 픽업`, startAt: `${today}T00:00:00+09:00`, endAt: `${shiftDate(today, 1)}T23:59:59+09:00`, confidence: "confirmed", source: "atlas", sourceUrl: `https://api.atlasacademy.io/nice/${region}/gacha/50030851`, image: `https://static.atlasacademy.io/${region}/SummonBanners/img_summon_83407.png`, servantIds: [servantId], summonType: "stone" },
      { id: "pickup:50030852", kind: "pickup", title: `${region} 유료 특수 소환`, startAt: `${today}T00:00:00+09:00`, endAt: null, confidence: "confirmed", source: "atlas", sourceUrl: `https://api.atlasacademy.io/nice/${region}/gacha/50030852`, image: null, servantIds: [], summonType: "chargeStone" },
    ];
    const calendar: FgoCalendarData = { region, month: params.get("month")!, fetchedAt: `${today}T00:00:00Z`, entries, notice: "선택한 서버의 게임 데이터에서 확인된 일정이며 공식 공지 확인을 뜻하지 않습니다." };
    await route.fulfill({ json: calendar });
  });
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

async function originals(page: Page) {
  return await Promise.all([getAccount(page, "KR"), getAccount(page, "JP")]);
}

async function restoreAccounts(page: Page, accounts: FgoAccount[]) {
  // Both independent regions are restored even if one restoration fails.
  await Promise.all(accounts.map((account) => replaceAccount(page, account.region, account.data)));
}

async function save(page: Page) {
  const pending = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/v1/fgo/account"));
  await page.getByRole("button", { name: "변경 저장", exact: true }).click();
  expect((await pending).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "변경 저장", exact: true })).toBeDisabled();
}

async function switchRegion(page: Page, region: FgoRegion) {
  await page.getByRole("combobox", { name: "게임 서버", exact: true }).click();
  await page.getByRole("option", { name: region === "KR" ? "한국 · KR" : "일본 · JP", exact: true }).click();
}

async function selectDate(page: Page, label: string, date: string) {
  const [year, month] = date.split("-").map(Number);
  await page.getByRole("button", { name: label, exact: true }).click();
  const calendar = page.locator('[data-date-picker-calendar][data-state="open"]');
  await calendar.getByRole("combobox", { name: "연도 선택", exact: true }).click();
  await page.getByRole("option", { name: `${year}년`, exact: true }).click();
  await calendar.getByRole("combobox", { name: "월 선택", exact: true }).click();
  await page.getByRole("option", { name: `${month}월`, exact: true }).click();
  await calendar.locator(`[data-calendar-date="${date}"]`).click();
}

test("FGO calendar banners become persisted summon goals with income, predictions and isolated regional wallets", async ({ page }) => {
  test.setTimeout(90000);
  const before = await originals(page);
  const today = fgoDateKey();
  const seed = emptyFgoAccount("KR").data;
  seed.summonPlanning.wallet = { asOfDate: shiftDate(today, -1), quartz: 870, tickets: 0, fragments: 6 };
  seed.summonPlanning.income = [{ id: uuid(1), title: "목표일 수급", date: today, frequency: "once", until: null, quartz: 3, tickets: 2, fragments: 1 }];
  seed.summonPlanning.schedules = [{ id: uuid(2), title: "개인 예상 일정", kind: "event", startDate: today, endDate: today, confidence: "estimated", sourceUrl: "", note: "직접 예상한 일정" }];
  try {
    await replaceAccount(page, "KR", seed);
    await replaceAccount(page, "JP", emptyFgoAccount("JP").data);
    await fixtureExternalData(page, today);
    await page.goto(workspacePath);
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    const pickup = page.locator("article").filter({ has: page.getByRole("heading", { name: "KR 제갈공명 픽업", exact: true }) });
    await expect(pickup.getByText("픽업", { exact: true })).toBeVisible();
    await expect(pickup.getByText("서버 데이터에서 확인", { exact: true })).toBeVisible();
    await expect(pickup.getByRole("img", { name: "KR 제갈공명 픽업 배너", exact: true })).toHaveAttribute("src", "https://static.atlasacademy.io/KR/SummonBanners/img_summon_83407.png");
    await expect(pickup.getByRole("img", { name: "제갈공명(엘멜로이 2세)", exact: true })).toHaveAttribute("src", "https://static.atlasacademy.io/KR/Faces/f_5019000.png");
    await expect(pickup.getByRole("link", { name: "서버 데이터 출처 보기" })).toHaveAttribute("href", "https://api.atlasacademy.io/nice/KR/gacha/50030851");
    const event = page.locator("article").filter({ has: page.getByRole("heading", { name: "KR 이벤트 일정", exact: true }) });
    await expect(event.getByText("이벤트", { exact: true })).toBeVisible();
    await expect(event.getByRole("button", { name: "소환 목표로 추가", exact: true })).toHaveCount(0);
    const manual = page.locator("article").filter({ has: page.getByRole("heading", { name: "개인 예상 일정", exact: true }) });
    await expect(manual.getByText("직접 등록 · 예상", { exact: true })).toBeVisible();
    const paid = page.locator("article").filter({ has: page.getByRole("heading", { name: "KR 유료 특수 소환", exact: true }) });
    await expect(paid.getByText(/유료 성정석 전용·특수 소환/)).toBeVisible();
    await expect(paid.getByRole("button", { name: "소환 목표로 추가", exact: true })).toHaveCount(0);

    await pickup.getByRole("button", { name: "소환 목표로 추가", exact: true }).click();
    await expect(page.getByRole("tab", { name: "소환 계획", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("목표 1 이름", { exact: true })).toHaveValue("KR 제갈공명 픽업");
    await page.getByLabel("현재 성정석", { exact: true }).fill("897");
    await page.getByLabel("목표 1 성정석 예산", { exact: true }).fill("900");
    await page.getByLabel("목표 1 보너스 진행 (0~9)", { exact: true }).fill("9");
    await page.getByLabel("목표 1 천장 진행 (0~329)", { exact: true }).fill("17");
    await page.getByLabel("목표 1 픽업 확률 (%)", { exact: true }).fill("0.8");
    await page.getByRole("checkbox", { name: "목표 1 확정 보장 적용", exact: true }).check();
    const result = page.getByLabel("KR 제갈공명 픽업 예상 결과", { exact: true });
    await expect(result).toContainText("330회 (기본 300 + 보너스 30)");
    await expect(result).toContainText("100%");
    await expect(result).toContainText("계획 내 도달 · 313회 필요");
    await expect(result).toContainText("성정석 901 · 호부 2 · 성정편 0");
    await expect(result).toContainText("성정석 1 · 호부 2 · 성정편 0");
    await save(page);
    const saved = await getAccount(page, "KR");
    expect(saved.data.summonPlanning.wallet).toEqual({ asOfDate: shiftDate(today, -1), quartz: 897, tickets: 0, fragments: 6 });
    expect(saved.data.summonPlanning.income).toEqual(seed.summonPlanning.income);
    expect(saved.data.summonPlanning.targets[0]).toMatchObject({ sourceId: pickupId, date: today, quartz: 900, tickets: 0, bonusProgress: 9, pityProgress: 17, ratePercent: 0.8, guarantee: true });

    await page.reload();
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(page.getByLabel("현재 성정석", { exact: true })).toHaveValue("897");
    await expect(page.getByLabel("KR 제갈공명 픽업 예상 결과", { exact: true })).toContainText("330회");
    await switchRegion(page, "JP");
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(page.getByLabel("현재 성정석", { exact: true })).toHaveValue("0");
    await expect(page.getByLabel("목표 1 이름", { exact: true })).toHaveCount(0);
    await page.getByLabel("현재 성정석", { exact: true }).fill("12");
    await selectDate(page, "재화 기준일", today);
    await save(page);
    expect((await getAccount(page, "JP")).data.summonPlanning.wallet.quartz).toBe(12);
    expect((await getAccount(page, "KR")).data.summonPlanning).toEqual(saved.data.summonPlanning);
    await switchRegion(page, "KR");
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(page.getByLabel("현재 성정석", { exact: true })).toHaveValue("897");
    await expect(page.getByLabel("목표 1 이름", { exact: true })).toHaveValue("KR 제갈공명 픽업");
  } finally {
    await restoreAccounts(page, before);
  }
});

test("FGO manual estimated schedules remain editable during calendar failure and validate their sources", async ({ page }) => {
  test.setTimeout(90000);
  const before = await originals(page);
  const today = fgoDateKey();
  try {
    await replaceAccount(page, "KR", emptyFgoAccount("KR").data);
    await fixtureExternalData(page, today, true);
    await page.goto(workspacePath);
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    await expect(page.getByRole("tabpanel", { name: "일정", exact: true })).toContainText("서버 일정을 불러오지 못했어요");
    await page.getByRole("button", { name: "일정 직접 등록", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "일정 직접 등록·편집", exact: true });
    await dialog.getByLabel("일정 제목", { exact: true }).fill("수동 예상 픽업");
    await dialog.getByRole("combobox", { name: "직접 일정 종류", exact: true }).click();
    await page.getByRole("option", { name: "일반 성정석 픽업", exact: true }).click();
    await dialog.getByLabel("일정 출처 URL", { exact: true }).fill("http://unsafe.example/source");
    await dialog.getByRole("button", { name: "일정 반영", exact: true }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("출처는 사용자 정보가 없는 HTTPS 링크를 입력하세요.");
    expect((await getAccount(page, "KR")).data.summonPlanning.schedules).toEqual([]);
    await dialog.getByLabel("일정 출처 URL", { exact: true }).fill("https://news.fate-go.jp/2019/4th_fgofes2019/");
    await dialog.getByLabel("일정 메모", { exact: true }).fill("개인 예상이며 한국 서버 공식 확정이 아닙니다.");
    await selectDate(page, "일정 시작일", today);
    await selectDate(page, "일정 종료일", today);
    await dialog.getByRole("button", { name: "일정 반영", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const schedule = page.locator("article").filter({ has: page.getByRole("heading", { name: "수동 예상 픽업", exact: true }) });
    await expect(schedule.getByText("직접 등록 · 예상", { exact: true })).toBeVisible();
    await expect(schedule.getByRole("link", { name: "등록한 출처 보기", exact: true })).toHaveAttribute("href", "https://news.fate-go.jp/2019/4th_fgofes2019/");
    await expect(schedule.getByRole("button", { name: "소환 목표로 추가", exact: true })).toBeEnabled();
    await save(page);
    const created = (await getAccount(page, "KR")).data.summonPlanning.schedules[0];
    expect(created).toMatchObject({ title: "수동 예상 픽업", kind: "pickup", confidence: "estimated", startDate: today, endDate: today });

    await page.reload();
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    await schedule.getByRole("button", { name: "일정 편집", exact: true }).click();
    await dialog.getByLabel("일정 제목", { exact: true }).fill("수정한 예상 픽업");
    await dialog.getByLabel("일정 메모", { exact: true }).fill("날짜와 출처를 재확인할 예정");
    await dialog.getByRole("button", { name: "일정 반영", exact: true }).click();
    await save(page);
    expect((await getAccount(page, "KR")).data.summonPlanning.schedules).toEqual([{ ...created, title: "수정한 예상 픽업", note: "날짜와 출처를 재확인할 예정" }]);
    const edited = page.locator("article").filter({ has: page.getByRole("heading", { name: "수정한 예상 픽업", exact: true }) });
    await edited.getByRole("button", { name: "일정 삭제", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "계속", exact: true }).click();
    await expect(edited).toHaveCount(0);
    await save(page);
    expect((await getAccount(page, "KR")).data.summonPlanning.schedules).toEqual([]);
  } finally {
    await restoreAccounts(page, before);
  }
});

test("FGO invalid numeric drafts block saves across tabs and a real 409 preserves the local plan", async ({ page }) => {
  test.setTimeout(90000);
  const before = await originals(page);
  const today = fgoDateKey();
  const seed = emptyFgoAccount("KR").data;
  seed.summonPlanning.wallet = { asOfDate: today, quartz: 30, tickets: 0, fragments: 0 };
  seed.summonPlanning.targets = [{ ...newFgoSummonTarget(uuid(1), today, "충돌 검증 목표"), quartz: 3 }];
  try {
    await replaceAccount(page, "KR", seed);
    await fixtureExternalData(page, today);
    await page.goto(workspacePath);
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    const saveButton = page.getByRole("button", { name: "변경 저장", exact: true });
    const quartz = page.getByLabel("현재 성정석", { exact: true });
    await quartz.fill("32");
    await quartz.fill("-1");
    await expect(quartz).toHaveAttribute("aria-invalid", "true");
    await expect(saveButton).toBeDisabled();
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    await expect(saveButton).toBeDisabled();
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(quartz).toHaveValue("-1");
    await quartz.fill("32");
    await expect(saveButton).toBeEnabled();
    const rate = page.getByLabel("목표 1 픽업 확률 (%)", { exact: true });
    await rate.fill("0.12345");
    await expect(rate).toHaveAttribute("aria-invalid", "true");
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    await expect(saveButton).toBeDisabled();
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(rate).toHaveValue("0.12345");
    await rate.fill("0.8");
    await expect(saveButton).toBeEnabled();
    expect((await getAccount(page, "KR")).data.summonPlanning.wallet.quartz).toBe(30);

    await replaceAccount(page, "KR", { ...seed, qp: 123 });
    const conflict = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/v1/fgo/account"));
    await saveButton.click();
    expect((await conflict).status()).toBe(409);
    await expect(page.locator("[data-fgo-workspace]").getByRole("alert").filter({ hasText: "다른 화면" })).toBeVisible();
    await expect(quartz).toHaveValue("32");
    await expect(page.getByLabel("목표 1 성정석 예산", { exact: true })).toHaveValue("3");
    const remote = await getAccount(page, "KR");
    expect(remote.data.qp).toBe(123);
    expect(remote.data.summonPlanning.wallet.quartz).toBe(30);
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await expect(page.getByText(/이 탭에 남아 있던 미저장 변경을 복원했어요/)).toBeVisible();
    await page.getByRole("tab", { name: "소환 계획", exact: true }).click();
    await expect(quartz).toHaveValue("32");
    await expect(page.getByLabel("충돌 검증 목표 예상 결과", { exact: true })).toBeVisible();
    expect((await getAccount(page, "KR")).data.summonPlanning.wallet.quartz).toBe(30);
  } finally {
    await restoreAccounts(page, before);
  }
});
