import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("removes deleted documents and restores them across cached hub visits", async ({ page }) => {
  const document = await createDocument(page, `REFRESH DELETE ${Date.now()}`);
  const href = `/knowledge/pages/${document.id}`;
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));

  try {
    await page.goto("/knowledge");
    await page.evaluate(() => Reflect.set(window, "knowledgeRefreshMarker", true));
    await page.locator("main").getByRole("link", { name: "휴지통", exact: true }).click();
    await page.getByRole("link", { name: "문서로 돌아가기" }).click();
    await page.locator(`[data-slot="card"] a[href="${href}"]`).click();
    await expect(page.getByLabel("문서 제목")).toHaveValue(document.title);

    // A failed delete must leave the editor usable and allow a successful retry.
    await page.route(`**/api/v1/knowledge/documents/${document.id}`, async (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      await route.fulfill({ status: 503, json: { error: "TEMPORARY_FAILURE" } });
    });
    await page.getByRole("button", { name: "문서를 휴지통으로 이동", exact: true }).click();
    await expect(page.getByText("문서를 휴지통으로 옮기지 못했습니다.", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await page.unroute(`**/api/v1/knowledge/documents/${document.id}`);

    await page.getByRole("button", { name: "문서를 휴지통으로 이동", exact: true }).click();
    await expect(page).toHaveURL(/\/knowledge$/);
    await expect(page.locator(`[data-slot="card"] a[href="${href}"]`)).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "지식", exact: true })).toBeVisible();
    await expect(page.locator(`[data-slot="card"] a[href="${href}"]`)).toHaveCount(0);
    await page.goForward();

    await page.locator("main").getByRole("link", { name: "휴지통", exact: true }).click();
    const trashCard = page.locator('[data-slot="card"]').filter({ hasText: document.title });
    await expect(trashCard).toBeVisible();
    await trashCard.getByRole("button", { name: "복원", exact: true }).click();
    await expect(trashCard).toHaveCount(0);
    await page.goBack();
    await expect(page.locator(`[data-slot="card"] a[href="${href}"]`)).toBeVisible();
    await page.goForward();
    await expect(trashCard).toHaveCount(0);
    expect(await page.evaluate(() => Reflect.get(window, "knowledgeRefreshMarker"))).toBe(true);
    expect(browserErrors).toEqual([]);
  } finally {
    await page.request.delete(`/api/v1/knowledge/documents/${document.id}`);
  }
});

test("shows a newly created document when returning to the cached hub", async ({ page }) => {
  let documentId: string | undefined;
  try {
    await page.goto("/knowledge");
    await page.getByRole("button", { name: "새 페이지", exact: true }).click();
    await expect(page).toHaveURL(/\/knowledge\/pages\/[^/]+$/);
    documentId = new URL(page.url()).pathname.split("/").at(-1);
    await expect(page.getByLabel("문서 제목")).toHaveValue("제목 없음");
    await page.goBack();
    await expect(page.locator(`[data-slot="card"] a[href="/knowledge/pages/${documentId}"]`)).toBeVisible();
  } finally {
    if (documentId) await page.request.delete(`/api/v1/knowledge/documents/${documentId}`);
  }
});

test("refreshes body previews after autosave, including a save finishing after navigation", async ({ page }, testInfo) => {
  const document = await createDocument(page, `REFRESH BODY ${Date.now()}`);
  const href = `/knowledge/pages/${document.id}`;
  const savedText = `본문-${Date.now()}`;
  let releaseSave = () => {};

  try {
    await page.goto(`/knowledge?q=${encodeURIComponent(document.title)}`);
    const hubUrl = page.url();
    const card = page.locator(`[data-slot="card"] a[href="${href}"]`);
    await card.click();
    const editor = page.getByRole("textbox", { name: "문서 본문" });
    await editor.fill(savedText);
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.goBack();
    await expect(page).toHaveURL(hubUrl);
    await expect(card).toContainText(savedText);

    await card.click();
    const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
    await page.route(`**/api/v1/knowledge/documents/${document.id}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await saveGate;
      await route.continue();
    });
    const saveStarted = page.waitForRequest((request) =>
      request.method() === "PATCH" && request.url().endsWith(`/documents/${document.id}`),
    );
    await editor.fill(`${savedText} 이동 후 저장`);
    await saveStarted;
    await page.goBack();
    await expect(page).toHaveURL(hubUrl);
    releaseSave();
    await expect(card).toContainText(`${savedText} 이동 후 저장`);
    await page.screenshot({ path: testInfo.outputPath("updated-knowledge-hub.png") });
  } finally {
    releaseSave();
    await page.unrouteAll({ behavior: "wait" });
    await page.request.delete(`/api/v1/knowledge/documents/${document.id}`);
  }
});

test("refreshes game creation and tree creation, duplication and active-page deletion", async ({ page }, testInfo) => {
  test.slow();
  const name = `REFRESH TREE ${testInfo.project.name} ${Date.now()}`;
  let gameId: string | undefined;
  try {
    await page.goto("/games/notebooks");
    await page.getByRole("button", { name: "게임 추가" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("이름").fill(name);
    const creation = page.waitForResponse((response) =>
      response.request().method() === "POST" && response.url().endsWith("/knowledge/games"),
    );
    await dialog.getByRole("button", { name: "노트북 만들기" }).click();
    gameId = ((await (await creation).json()) as { game: { id: string } }).game.id;
    await expect(page).toHaveURL(/\/games\/[^/]+\/pages\/[^/]+$/, { timeout: 15_000 });
    const homeUrl = page.url();
    await expect(page.getByLabel("문서 제목")).toHaveValue(name, { timeout: 15_000 });
    await page.goBack();
    await expect(page).toHaveURL(/\/games\/notebooks$/);
    await expect(page.locator(`[data-slot="card"] a[href="/games/${gameId}"]`)).toContainText(name);
    await page.locator(`[data-slot="card"] a[href="/games/${gameId}"]`).click();
    await expect(page.getByLabel("문서 제목")).toHaveValue(name);

    const openTree = async () => {
      const tree = page.getByRole("navigation", { name: `${name} 페이지` });
      if (testInfo.project.name === "mobile-chromium" && !await tree.isVisible()) {
        await page.getByRole("button", { name: "페이지 목록" }).click();
      }
      await expect(tree).toBeVisible();
      return tree;
    };
    let tree = await openTree();
    await tree.getByRole("button", { name: `${name} 메뉴` }).click();
    await page.getByRole("menuitem", { name: "하위 페이지 추가" }).click();
    await expect(page).not.toHaveURL(homeUrl);
    const childPath = new URL(page.url()).pathname;
    await expect(page.getByLabel("문서 제목")).toHaveValue("제목 없음");
    await page.goBack();
    await expect(page.getByLabel("문서 제목")).toHaveValue(name);
    tree = await openTree();
    await expect(tree.locator(`a[href="${childPath}"]`)).toBeVisible();

    await tree.getByRole("button", { name: "제목 없음 메뉴", exact: true }).click();
    await page.getByRole("menuitem", { name: "복제", exact: true }).click();
    await expect(page.getByLabel("문서 제목")).toHaveValue("제목 없음 복사본");
    const copyPath = new URL(page.url()).pathname;
    await page.goBack();
    await expect(page.getByLabel("문서 제목")).toHaveValue(name);
    tree = await openTree();
    await expect(tree.locator(`a[href="${copyPath}"]`)).toBeVisible();
    await tree.locator(`a[href="${copyPath}"]`).click();
    await expect(page.getByLabel("문서 제목")).toHaveValue("제목 없음 복사본");
    if (testInfo.project.name === "mobile-chromium") {
      await expect(page.getByRole("dialog", { name, exact: true })).toBeHidden();
    }
    tree = await openTree();
    await tree.getByRole("button", { name: "제목 없음 복사본 메뉴", exact: true }).click();
    await page.getByRole("menuitem", { name: "휴지통으로 이동" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "휴지통으로 이동", exact: true }).click();
    await expect(page).toHaveURL(homeUrl);
    tree = await openTree();
    await expect(tree.locator(`a[href="${copyPath}"]`)).toHaveCount(0);
    await expect(tree.locator(`a[href="${childPath}"]`)).toBeVisible();
  } finally {
    if (gameId) await page.request.delete(`/api/v1/knowledge/games/${gameId}`);
  }
});

async function createDocument(page: Page, title: string) {
  const response = await page.request.post("/api/v1/knowledge/documents", { data: { title } });
  expect(response.status()).toBe(201);
  return (await response.json() as { document: { id: string; title: string } }).document;
}
