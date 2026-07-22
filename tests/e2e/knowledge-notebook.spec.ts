import { expect, test, type Locator, type Page } from "@playwright/test";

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
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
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
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByLabel("문서 제목")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator(".bn-editor")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator(".bn-editor")).toHaveCSS("cursor", "text");
    await editor.click();
    expect(await editor.evaluate((element) => getComputedStyle(element).caretColor)).not.toBe("rgba(0, 0, 0, 0)");
    await page.keyboard.type(`${searchTerm} 서버 스냅샷`);
    await page.keyboard.press("Enter");
    await openSlashMenuFromComposition(page, editor);
    for (const label of [
      "제목1",
      "제목2",
      "제목3",
      "인용",
      "접을 수 있는 목록",
      "번호 매기기 목록",
      "글머리 기호 목록",
      "체크리스트",
      "본문",
      "코드 블록",
      "구분선",
      "표",
      "이미지",
      "파일",
    ]) {
      await expect(page.getByText(label, { exact: true }).last()).toBeAttached();
    }
    await page.getByText("체크리스트", { exact: true }).last().click();
    await page.keyboard.type("원유 거점 점검");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(75);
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
    const childUrl = page.url();

    let treeNavigation = await openPageTree(page, gameName, testInfo.project.name === "mobile-chromium");
    await treeNavigation.getByRole("link", { name: gameName, exact: true }).click();
    await expect(page).toHaveURL(homeUrl);
    treeNavigation = await openPageTree(page, gameName, testInfo.project.name === "mobile-chromium");
    await expect(treeNavigation.getByRole("link", { name: gameName, exact: true }))
      .toHaveAttribute("aria-current", "page");

    await treeNavigation.getByRole("link", { name: "서버 명령어", exact: true }).click();
    await expect(page).toHaveURL(childUrl);
    treeNavigation = await openPageTree(page, gameName, testInfo.project.name === "mobile-chromium");
    await expect(treeNavigation.getByRole("link", { name: "서버 명령어", exact: true }))
      .toHaveAttribute("aria-current", "page");

    await page.goto(`/knowledge?q=${encodeURIComponent(searchTerm)}`);
    await expect(page.getByRole("heading", { level: 3, name: gameName, exact: true }).first()).toBeVisible();
    await expect(page.getByText(searchTerm, { exact: false })).toBeVisible();
    expect(browserErrors).toEqual([]);
  } finally {
    if (gameId) {
      await page.request.delete(`/api/v1/knowledge/games/${gameId}`, { timeout: 5_000 }).catch(() => undefined);
    }
  }
});

test("adds, repositions, replaces, and removes a document cover", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const gameName = `COVER ${stamp}`;
  const fakeAssetId = "11111111-1111-4111-8111-111111111111";
  const savedPayloads: Array<Record<string, unknown>> = [];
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
    await dialog.getByLabel("이름").fill(gameName);
    await dialog.getByRole("button", { name: "노트북 만들기" }).click();
    await expect(page).toHaveURL(/\/games\/[^/]+\/pages\/[^/]+/);
    gameId = page.url().match(/\/games\/([^/]+)/)?.[1];

    await page.route("**/api/v1/knowledge/assets", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ asset: { id: fakeAssetId, url: `/api/v1/knowledge/assets/${fakeAssetId}` } }),
      });
    });
    await page.route(`**/api/v1/knowledge/assets/${fakeAssetId}`, (route) => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="300" fill="#f59e0b"/><rect y="300" width="1200" height="300" fill="#6366f1"/><rect y="600" width="1200" height="300" fill="#10b981"/></svg>',
    }));
    await page.route("**/api/v1/knowledge/documents/*", async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      savedPayloads.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ document: { updatedAt: new Date().toISOString() } }),
      });
    });

    await page.getByLabel("커버 이미지 선택").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from("cover fixture"),
    });
    const cover = page.getByTestId("document-cover");
    await expect(cover).toBeVisible();
    await expect(cover.locator("img")).toHaveCSS("object-position", "50% 50%");

    await page.getByRole("button", { name: "위치 조정" }).click();
    const position = page.getByRole("slider", { name: "커버 세로 위치" });
    await position.fill("80");
    await expect(cover.locator("img")).toHaveCSS("object-position", "50% 80%");
    await page.getByRole("button", { name: "완료" }).click();
    await expect.poll(() => savedPayloads.at(-1)?.coverPosition).toBe(80);

    const replacementChooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "교체" }).click();
    await (await replacementChooser).setFiles({
      name: "replacement.png",
      mimeType: "image/png",
      buffer: Buffer.from("replacement cover fixture"),
    });
    await expect(cover.locator("img")).toHaveCSS("object-position", "50% 50%");
    await expect.poll(() => savedPayloads.at(-1)?.coverPosition).toBe(50);

    await page.getByRole("button", { name: "커버 제거" }).click();
    await expect(cover).toBeHidden();
    await expect.poll(() => savedPayloads.at(-1)?.coverAssetId).toBeNull();
    expect(browserErrors).toEqual([]);
  } finally {
    if (gameId) {
      await page.request.delete(`/api/v1/knowledge/games/${gameId}`, { timeout: 5_000 }).catch(() => undefined);
    }
  }
});

async function openSlashMenuFromComposition(page: Page, editor: Locator) {
  await editor.evaluate((element) => {
    element.dispatchEvent(new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      data: "/",
      inputType: "insertCompositionText",
    }));
  });
  await expect(page.getByText("체크리스트", { exact: true }).last()).toBeVisible();
}

async function openPageTree(page: Page, gameName: string, mobile: boolean) {
  const navigation = page.getByRole("navigation", { name: `${gameName} 페이지` });
  if (mobile && !(await navigation.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "페이지 목록" }).click();
  }
  await expect(navigation).toBeVisible();
  return navigation;
}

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
