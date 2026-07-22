import { expect, test, type Page } from "@playwright/test";

test("creates and edits a PALWORLD notebook, adds a child page, and finds it in knowledge", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const gameName = `PALWORLD ${stamp}`;
  const searchTerm = `팔월드백업-${stamp}`;
  const browserErrors: string[] = [];
  let gameId: string | undefined;
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));

  try {
    await page.goto("/games");
    await page.getByRole("button", { name: "게임 추가" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("아이콘").fill("🏝️");
    await dialog.getByLabel("이름").fill(gameName);
    await dialog.getByLabel("설명").fill("서버 운영과 공략을 기록하는 테스트 노트북");
    await dialog.getByRole("button", { name: "노트북 만들기" }).click();
    await expect(page).toHaveURL(/\/games\/[^/]+\/pages\/[^/]+/);
    gameId = page.url().match(/\/games\/([^/]+)/)?.[1];

    const editor = page.locator('[data-testid="knowledge-block-editor"] [contenteditable="true"]');
    await expect(editor).toBeVisible();
    await editor.click();
    await page.keyboard.type(`${searchTerm} 서버 스냅샷`);
    await page.keyboard.press("Enter");
    await insertBlock(page, "체크리스트", "원유 거점 점검");
    await insertBlock(page, "코드 블록", "find /srv -name Level.sav", []);
    await insertTable(page);

    await expect(page.getByText("변경 사항 있음", { exact: true })).toBeVisible();
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByText(searchTerm, { exact: false })).toBeVisible();
    await expect(page.getByText("원유 거점 점검", { exact: true })).toBeVisible();
    await expect(page.getByText("find /srv -name Level.sav", { exact: false })).toBeVisible();
    await expect(page.getByText("서버", { exact: true })).toBeVisible();

    if (testInfo.project.name === "mobile-chromium") {
      await page.getByRole("button", { name: "페이지 목록" }).click();
    }
    const homeUrl = page.url();
    await page.getByRole("button", { name: `${gameName} 메뉴` }).click();
    await page.getByRole("menuitem", { name: "하위 페이지 추가" }).click();
    await expect(page).not.toHaveURL(homeUrl);
    const title = page.getByLabel("문서 제목");
    await title.fill("서버 명령어");
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible({ timeout: 15_000 });

    await page.goto(`/knowledge?q=${encodeURIComponent(searchTerm)}`);
    await expect(page.getByText(gameName, { exact: true })).toBeVisible();
    await expect(page.getByText(searchTerm, { exact: false })).toBeVisible();
    expect(browserErrors).toEqual([]);
  } finally {
    if (gameId) {
      await page.request.delete(`/api/v1/knowledge/games/${gameId}`, { timeout: 5_000 }).catch(() => undefined);
    }
  }
});

async function insertBlock(page: Page, label: string, text: string, exitKeys = ["Enter"]) {
  await page.keyboard.type("/");
  await page.getByText(label, { exact: true }).last().click();
  await page.keyboard.type(text);
  for (const key of exitKeys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(75);
  }
}

async function insertTable(page: Page) {
  const codeBlock = page.locator('[data-content-type="codeBlock"]').last();
  await codeBlock.hover();
  await page.getByRole("button", { name: "블록 추가" }).click();
  await page.getByText("표", { exact: true }).last().click();
  await page.keyboard.type("서버");
  await page.keyboard.press("Tab");
  await page.keyboard.type("상태");
  await page.keyboard.press("Tab");
  await page.keyboard.type("메모");
}
