import { devices, expect, test, type Page } from "@playwright/test";

test("reorganizes notebook pages with accessible tree controls", async ({ page }, testInfo) => {
  const name = `TREE ${testInfo.project.name} ${Date.now()}`;
  const creation = await page.request.post("/api/v1/knowledge/games", { data: { name } });
  expect(creation.status()).toBe(201);
  const { game } = await creation.json() as { game: { id: string; homeDocumentId: string } };

  try {
    const first = await createPage(page, game, "첫 번째 페이지");
    const second = await createPage(page, game, "두 번째 페이지");
    await page.goto(`/games/${game.id}/pages/${game.homeDocumentId}`);
    const openTree = async () => {
      if (testInfo.project.name === "mobile-chromium") {
        const sheet = page.getByRole("dialog", { name });
        if (!await sheet.isVisible()) await page.getByRole("button", { name: "페이지 목록" }).click();
        return sheet.getByRole("navigation", { name: `${name} 페이지` });
      }
      return page.getByRole("navigation", { name: `${name} 페이지` });
    };

    let tree = await openTree();
    await expect(tree.getByRole("button", { name: `${name} 순서 변경` })).toBeDisabled();
    await tree.getByRole("button", { name: "두 번째 페이지 메뉴" }).click();
    const indentResponse = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/knowledge/documents/reorder") && response.request().method() === "POST",
    );
    await page.getByRole("menuitem", { name: "들여쓰기" }).click();
    expect((await indentResponse).ok()).toBe(true);
    await expect.poll(async () => {
      const response = await page.request.get(`/api/v1/knowledge/documents/${second.id}`);
      return (await response.json()).document.parentId;
    }).toBe(first.id);

    tree = await openTree();
    const collapse = tree.getByRole("button", { name: "첫 번째 페이지 접기" });
    await expect(collapse).toHaveAttribute("data-slot", "button");
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await collapse.focus();
    await expect(collapse).toBeFocused();
    await collapse.press("Enter");
    await expect(tree.getByRole("link", { name: "두 번째 페이지", exact: true })).toBeHidden();
    const expand = tree.getByRole("button", { name: "첫 번째 페이지 펼치기" });
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expand.press("Enter");
    await expect(tree.getByRole("link", { name: "두 번째 페이지", exact: true })).toBeVisible();

    await tree.getByRole("button", { name: "두 번째 페이지 메뉴" }).click();
    const outdentResponse = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/knowledge/documents/reorder") && response.request().method() === "POST",
    );
    await page.getByRole("menuitem", { name: "내어쓰기" }).click();
    expect((await outdentResponse).ok()).toBe(true);
    await expect.poll(async () => {
      const response = await page.request.get(`/api/v1/knowledge/documents/${second.id}`);
      return (await response.json()).document.parentId;
    }).toBe(game.homeDocumentId);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await page.request.delete(`/api/v1/knowledge/games/${game.id}`);
  }
});

test("keeps notebook tree controls aligned on Galaxy Fold cover and main screens", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Uses its own Fold device contexts");
  const name = `FOLD TREE ${Date.now()}`;
  const creation = await page.request.post("/api/v1/knowledge/games", { data: { name } });
  expect(creation.status()).toBe(201);
  const { game } = await creation.json() as { game: { id: string; homeDocumentId: string } };
  try {
    await createPage(page, game, "길이가 긴 페이지 제목도 버튼과 겹치지 않습니다");
    for (const [profile, device] of [
      ["cover", devices["Galaxy Z Fold 7 Cover"]],
      ["main", devices["Galaxy Z Fold 7"]],
    ] as const) {
      const context = await browser.newContext({ ...device, baseURL: testInfo.project.use.baseURL });
      try {
        const devicePage = await context.newPage();
        await devicePage.goto(`/games/${game.id}/pages/${game.homeDocumentId}`);
        await devicePage.getByRole("button", { name: "페이지 목록" }).click();
        const tree = devicePage.getByRole("dialog", { name }).getByRole("navigation");
        const collapse = tree.getByRole("button", { name: `${name} 접기` });
        await expect(collapse).toBeVisible();
        const row = tree.getByRole("link", { name, exact: true });
        await expect(row).toBeVisible();
        const bounds = await collapse.evaluate((element, rowElement) => {
          if (!rowElement) throw new Error("The visible notebook title must have a layout element.");
          // The opening sheet translates both elements. Read in one frame.
          const control = element.getBoundingClientRect();
          const label = rowElement.getBoundingClientRect();
          return {
            width: control.width,
            height: control.height,
            centerDistance: Math.abs(control.y + control.height / 2 - label.y - label.height / 2),
          };
        }, await row.elementHandle());
        // A translated 44px box can report slightly less on the Fold profile.
        // Allow only 0.001px numerical noise, not a smaller touch target.
        const geometryEpsilon = 0.001;
        expect(bounds.width + geometryEpsilon).toBeGreaterThanOrEqual(44);
        expect(bounds.height + geometryEpsilon).toBeGreaterThanOrEqual(44);
        expect(bounds.centerDistance).toBeLessThan(1);
        expect(await tree.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        expect(await devicePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        for (const menu of await tree.getByRole("button", { name: / 메뉴$/ }).all()) {
          // Read both rectangles in one frame: the opening sheet translates them together.
          const bounds = await menu.evaluate((element) => {
            const menuBounds = element.getBoundingClientRect();
            const treeBounds = element.closest("nav")!.getBoundingClientRect();
            return { width: menuBounds.width, right: menuBounds.right, treeRight: treeBounds.right };
          });
          expect(bounds.width + geometryEpsilon).toBeGreaterThanOrEqual(44);
          expect(bounds.right).toBeLessThanOrEqual(bounds.treeRight + geometryEpsilon);
        }
        await devicePage.screenshot({ path: testInfo.outputPath(`knowledge-tree-${profile}.png`) });
        await tree.getByRole("button", { name: `${name} 메뉴` }).click();
        await devicePage.getByRole("menuitem", { name: "이름 변경" }).click();
        await expect(devicePage.getByRole("dialog", { name })).toBeHidden();
        await expect(devicePage.getByLabel("문서 제목")).toBeFocused();
      } finally {
        await context.close();
      }
    }
  } finally {
    await page.request.delete(`/api/v1/knowledge/games/${game.id}`);
  }
});

async function createPage(page: Page, game: { id: string; homeDocumentId: string }, title: string) {
  const response = await page.request.post("/api/v1/knowledge/documents", {
    data: { gameId: game.id, parentId: game.homeDocumentId, title },
  });
  expect(response.status()).toBe(201);
  return (await response.json() as { document: { id: string } }).document;
}
