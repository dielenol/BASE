import { devices, expect, test, type Page } from "@playwright/test";

import { GAME_PROFILES } from "../../src/modules/game-hub/catalog";
import type { GameProfile } from "../../src/modules/game-hub/types";

async function openNotebook(page: Page, profile: GameProfile) {
  await page.goto(`/games/workspaces/${profile.key}`);
  if (profile.key === "arknights") {
    await page.getByRole("tablist", { name: "명일방주 작업 공간" }).getByRole("tab", { name: "공략노트", exact: true }).click();
  }
  const entry = page.getByRole("button", { name: "자유 페이지", exact: true });
  await expect(entry).toBeEnabled();
  const opened = page.waitForResponse((response) => response.request().method() === "POST"
    && new URL(response.url()).pathname === `/api/v1/game-workspaces/${profile.key}/notebook`);
  await entry.click();
  const response = await opened;
  expect(response.ok()).toBe(true);
  const { notebook } = await response.json() as { notebook: { gameId: string; homeDocumentId: string } };
  await expect(page).toHaveURL(`/games/${notebook.gameId}/pages/${notebook.homeDocumentId}`);
  await expect(page.getByLabel("문서 본문", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true })).toBeVisible();
  return notebook;
}

test("opens reusable freeform notebooks from games with a notebook entry", async ({ page }) => {
  test.setTimeout(120_000);
  const ids = new Set<string>();
  const notebookProfiles = GAME_PROFILES.filter((profile) => profile.key !== "rimworld");
  for (const profile of notebookProfiles) {
    const notebook = await openNotebook(page, profile);
    ids.add(notebook.gameId);
    await page.getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true }).click();
    await expect(page).toHaveURL(`/games/workspaces/${profile.key}`);
    const again = await openNotebook(page, profile);
    expect(again).toEqual(notebook);
  }
  expect(ids.size).toBe(notebookProfiles.length);
  await page.goto("/games/workspaces/rimworld");
  await expect(page.getByRole("button", { name: "자유 페이지", exact: true })).toHaveCount(0);
});

test("writes a child page, autosaves, reopens it and keeps it out of another game", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const profile = GAME_PROFILES.find((item) => item.key === "limbus-company")!;
  const marker = `거던 자유 페이지 ${testInfo.project.name} ${Date.now()}`;
  let childId: string | undefined;
  try {
    const notebook = await openNotebook(page, profile);
    const mobileTree = page.getByRole("button", { name: "페이지 목록", exact: true });
    if (await mobileTree.isVisible()) await mobileTree.click();
    const created = page.waitForResponse((response) => response.request().method() === "POST"
      && new URL(response.url()).pathname === "/api/v1/knowledge/documents");
    await page.getByRole("button", { name: "새 페이지", exact: true }).click();
    const createdResponse = await created;
    expect(createdResponse.ok()).toBe(true);
    const { document } = await createdResponse.json() as { document: { id: string; gameId: string; parentId: string } };
    childId = document.id;
    expect(document.gameId).toBe(notebook.gameId);
    expect(document.parentId).toBe(notebook.homeDocumentId);
    const childPath = `/games/${notebook.gameId}/pages/${childId}`;
    await expect(page).toHaveURL(childPath);
    await page.getByLabel("문서 제목", { exact: true }).fill(marker);
    const editor = page.getByLabel("문서 본문", { exact: true });
    await expect(editor).toBeVisible();
    await editor.fill(`${marker} 출혈 조합과 기프트 메모`);
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByLabel("문서 제목", { exact: true })).toHaveValue(marker);
    await expect(editor).toContainText(`${marker} 출혈 조합과 기프트 메모`);
    await page.getByRole("link", { name: `${profile.name} 전용 페이지`, exact: true }).click();
    const reopened = await openNotebook(page, profile);
    expect(reopened).toEqual(notebook);
    if (await mobileTree.isVisible()) await mobileTree.click();
    await page.getByRole("navigation", { name: / 페이지$/ }).getByRole("link", { name: marker, exact: true }).click();
    await expect(page).toHaveURL(childPath);
    await expect(editor).toContainText("출혈 조합과 기프트 메모");

    if (await mobileTree.isVisible()) await mobileTree.click();
    const menuTrigger = page.getByRole("navigation", { name: / 페이지$/ }).getByRole("button", { name: `${marker} 메뉴`, exact: true });
    await menuTrigger.click();
    await page.keyboard.press("Escape");
    await expect(menuTrigger).toBeFocused();
    await menuTrigger.click();
    await page.getByRole("menuitem", { name: "이름 변경", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "이름 변경", exact: true })).toBeHidden();
    const titleInput = page.getByRole("textbox", { name: "문서 제목", exact: true });
    await expect(titleInput).toBeFocused();
    await expect.poll(() => titleInput.evaluate((element) => {
      const input = element as HTMLInputElement;
      return { start: input.selectionStart, end: input.selectionEnd };
    })).toEqual({ start: 0, end: marker.length });

    await openNotebook(page, GAME_PROFILES.find((item) => item.key === "arknights")!);
    if (await mobileTree.isVisible()) await mobileTree.click();
    await expect(page.getByRole("navigation", { name: / 페이지$/ }).getByRole("link", { name: marker, exact: true })).toHaveCount(0);
  } finally {
    if (childId) expect((await page.request.delete(`/api/v1/knowledge/documents/${childId}`)).ok()).toBe(true);
  }
});

async function verifyEntryLayout(page: Page, screenshotPath: (name: string) => string, label: string) {
  const profile = GAME_PROFILES.find((item) => item.key === "limbus-company")!;
  await page.goto(`/games/workspaces/${profile.key}?view=records`);
  const entry = page.getByRole("button", { name: "자유 페이지", exact: true });
  await expect(entry).toBeEnabled();
  await entry.focus();
  await expect(entry).toBeFocused();
  const create = page.getByRole("button", { name: "새 덱", exact: true });
  const boxes = await Promise.all([entry.boundingBox(), create.boundingBox()]);
  expect(boxes.every((box) => box && box.x >= 0 && box.x + box.width <= page.viewportSize()!.width)).toBe(true);
  expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: screenshotPath(`game-freeform-entry-${label}.png`) });
  await openNotebook(page, profile);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: screenshotPath(`game-freeform-editor-${label}.png`) });
}

test("fits the legacy record entry and freeform editor at general web widths and Galaxy Fold screens", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "General widths and Fold profiles run once");
  test.setTimeout(120_000);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await verifyEntryLayout(page, (name) => testInfo.outputPath(name), `web-${width}`);
  }
  const storageState = await page.context().storageState();
  for (const [label, device] of [["fold-cover", devices["Galaxy Z Fold 7 Cover"]], ["fold-main", devices["Galaxy Z Fold 7"]]] as const) {
    const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL, storageState });
    try {
      await verifyEntryLayout(await context.newPage(), (name) => testInfo.outputPath(name), label);
    } finally {
      await context.close();
    }
  }
});
