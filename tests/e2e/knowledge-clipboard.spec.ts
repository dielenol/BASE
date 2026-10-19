import { expect, test, type Locator, type Page } from "@playwright/test";

import type { KnowledgePageBodyV1 } from "../../src/modules/knowledge/domain";

test.use({ serviceWorkers: "block" });

const assetId = "33333333-3333-4333-8333-333333333333";
const assetUrl = `/api/v1/knowledge/assets/${assetId}`;

test("preserves rich clipboard structure and custom emoji through autosave and reload", async ({ page }, testInfo) => {
  const document = await createDocument(page, `CLIPBOARD ${testInfo.project.name} ${Date.now()}`);
  await serveFixtureImage(page);

  try {
    await page.goto(`/knowledge/pages/${document.id}`);
    const editor = page.getByRole("textbox", { name: "문서 본문" });
    await expect(editor).toBeVisible({ timeout: 15_000 });
    const saved = waitForSave(page, document.id);
    await paste(editor, {
      "text/html": `<p><strong>붙여넣기 보존</strong> <span data-custom-emoji-name="party" data-custom-emoji-asset-id="${assetId}"><img src="${assetUrl}" alt=":party:"></span></p><ul><li>상위 항목<ul><li>하위 항목</li></ul></li></ul><table><tr><th>항목</th><th>상태</th></tr><tr><td>메모</td><td>보존됨</td></tr></table>`,
      "text/plain": `**붙여넣기 보존** ![:party:](${assetUrl})\n\n- 상위 항목\n  - 하위 항목\n\n항목 상태\n메모 보존됨`,
    });
    await saved;
    await expect(page.getByText("저장됨", { exact: true })).toBeVisible();

    const stored = await readDocument(page, document.id);
    expect(stored.body.blocks.slice(0, 3)).toMatchObject([
      { type: "paragraph", content: [
        { type: "text", text: "붙여넣기 보존", styles: { bold: true } },
        { type: "text", text: " " },
        { type: "customEmoji", props: { name: "party", assetId } },
      ] },
      { type: "bulletListItem", children: [{ type: "bulletListItem", content: [{ text: "하위 항목" }] }] },
      { type: "table", content: { headerRows: 1, rows: [
        { cells: [{ content: [{ text: "항목" }] }, { content: [{ text: "상태" }] }] },
        { cells: [{ content: [{ text: "메모" }] }, { content: [{ text: "보존됨" }] }] },
      ] } },
    ]);

    await page.reload();
    await expect(editor.getByAltText(":party:")).toBeVisible({ timeout: 15_000 });
    await expect(editor.locator("strong")).toHaveText("붙여넣기 보존");
    await expect(editor.locator("table")).toContainText("보존됨");
    await expect(editor.locator('[data-content-type="bulletListItem"]')).toHaveCount(2);
    await editor.press("Escape");
    await testInfo.attach("actual-viewport", {
      body: JSON.stringify(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))),
      contentType: "application/json",
    });
    await page.screenshot({ path: testInfo.outputPath("rich-clipboard-reloaded.png"), fullPage: true, scale: "css" });
  } finally {
    await page.request.delete(`/api/v1/knowledge/documents/${document.id}`);
  }
});

test("copies between documents with new block IDs and retained image and emoji references", async ({ page }, testInfo) => {
  const source = await createDocument(page, `COPY SOURCE ${Date.now()}`, {
    version: 1,
    blocks: [
      { id: "source-paragraph", type: "paragraph", content: [
        { type: "text", text: "문서 간 복사 ", styles: { bold: true } },
        { type: "customEmoji", props: { name: "party", assetId } },
      ] },
      { id: "source-image", type: "image", props: { url: assetUrl, previewWidth: 128 } },
      { id: "source-trailing", type: "paragraph", content: [{ type: "text", text: "복사 끝", styles: {} }] },
    ],
  });
  const target = await createDocument(page, `COPY TARGET ${testInfo.project.name} ${Date.now()}`);
  await serveFixtureImage(page);

  try {
    await page.goto(`/knowledge/pages/${source.id}`);
    const editor = page.getByRole("textbox", { name: "문서 본문" });
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await expect(editor.locator('[data-content-type="image"] img')).toBeVisible();
    await editor.focus();
    // A trailing text block gives native select-all a text endpoint. BlockNote currently
    // excludes a trailing non-text image block; this test covers preservation after selection.
    await editor.press("ControlOrMeta+a");
    // Exercise the editor's copy/paste handlers without replacing the user's OS clipboard.
    const formats = await editor.evaluate((element) => {
      const data = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: data }));
      return Object.fromEntries(data.types.map((type) => [type, data.getData(type)]));
    });
    expect(formats["blocknote/html"]).toContain("source-image");
    expect(formats["blocknote/html"]).toContain("복사 끝");

    await page.goto(`/knowledge/pages/${target.id}`);
    await expect(editor).toBeVisible({ timeout: 15_000 });
    const saved = waitForSave(page, target.id);
    await paste(editor, formats);
    await saved;
    const copied = await readDocument(page, target.id);
    expect(copied.body.blocks.slice(0, 3)).toMatchObject([
      { type: "paragraph", content: [
        { type: "text", text: "문서 간 복사 ", styles: { bold: true } },
        { type: "customEmoji", props: { name: "party", assetId } },
      ] },
      { type: "image", props: { url: assetUrl } },
      { type: "paragraph", content: [{ type: "text", text: "복사 끝" }] },
    ]);
    expect(copied.body.blocks.every((block) => !["source-paragraph", "source-image", "source-trailing"].includes(String(block.id)))).toBe(true);

    const latestSourceResponse = await page.request.get(`/api/v1/knowledge/documents/${source.id}`);
    expect(latestSourceResponse.ok()).toBe(true);
    const latestSource = await latestSourceResponse.json() as { document: { updatedAt: string } };
    const removed = await page.request.patch(`/api/v1/knowledge/documents/${source.id}`, {
      data: {
        baseUpdatedAt: latestSource.document.updatedAt,
        body: { version: 1, blocks: [{ type: "paragraph", content: [] }] },
      },
    });
    expect(removed.ok()).toBe(true);
    await page.reload();
    await expect(editor.getByAltText(":party:")).toBeVisible({ timeout: 15_000 });
    await expect(editor.locator('[data-content-type="image"] img')).toHaveAttribute("src", assetUrl);
    await expect(editor.locator('[data-content-type="image"] img')).toBeVisible();
    await expect(editor).toContainText("복사 끝");
  } finally {
    await page.request.delete(`/api/v1/knowledge/documents/${source.id}`);
    await page.request.delete(`/api/v1/knowledge/documents/${target.id}`);
  }
});

async function paste(editor: Locator, formats: Record<string, string>) {
  await editor.focus();
  await editor.evaluate((element, values) => {
    const data = new DataTransfer();
    for (const [type, value] of Object.entries(values)) data.setData(type, value);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  }, formats);
}

async function createDocument(page: Page, title: string, body?: KnowledgePageBodyV1) {
  const response = await page.request.post("/api/v1/knowledge/documents", { data: { title, body } });
  expect(response.status()).toBe(201);
  return (await response.json() as { document: { id: string } }).document;
}

async function readDocument(page: Page, id: string) {
  const response = await page.request.get(`/api/v1/knowledge/documents/${id}`);
  expect(response.ok()).toBe(true);
  return (await response.json() as { document: { body: KnowledgePageBodyV1 } }).document;
}

async function waitForSave(page: Page, id: string) {
  const response = await page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().endsWith(`/documents/${id}`),
  );
  expect(response.ok()).toBe(true);
}

async function serveFixtureImage(page: Page) {
  // Rendering uses a local fixture; storage authorization is covered by integration tests.
  await page.route(`**${assetUrl}`, (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="24" fill="#b58dff"/><circle cx="64" cy="64" r="30" fill="#fff"/></svg>',
  }));
}
