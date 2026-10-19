import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("retains edits made while a conflict copy is being created", async ({ page }, testInfo) => {
  const title = `COPY RACE ${testInfo.project.name} ${Date.now()}`;
  const creation = await page.request.post("/api/v1/knowledge/documents", { data: { title } });
  expect(creation.status()).toBe(201);
  const { document } = await creation.json() as { document: { id: string } };
  const documentIds = [document.id];
  let releaseCopy = () => {};

  try {
    await page.goto(`/knowledge/pages/${document.id}`);
    await page.route(`**/api/v1/knowledge/documents/${document.id}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await route.fulfill({ status: 409, json: { error: "DOCUMENT_CONFLICT", message: "다른 곳에서 수정되었습니다." } });
    });
    const editor = page.getByRole("textbox", { name: "문서 본문" });
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.fill("사본 생성 전 본문");
    await expect(page.getByText("저장 충돌", { exact: true })).toBeVisible({ timeout: 15_000 });

    const copyGate = new Promise<void>((resolve) => { releaseCopy = resolve; });
    await page.route("**/api/v1/knowledge/documents", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await copyGate;
      const response = await route.fetch();
      const body = await response.json() as { document: { id: string } };
      documentIds.push(body.document.id);
      await route.fulfill({ response });
    });
    const copyRequested = page.waitForRequest((request) =>
      request.method() === "POST" && request.url().endsWith("/knowledge/documents"),
    );
    await page.getByRole("button", { name: "내 변경 사본 만들기" }).click();
    await copyRequested;
    await page.getByLabel("문서 제목").fill(`${title} 추가 수정`);
    await editor.fill("사본 응답을 기다리는 동안 입력한 최신 본문");
    await expect.poll(async () => (await readDraft(page, document.id))?.title).toBe(`${title} 추가 수정`);
    releaseCopy();

    await expect.poll(async () =>
      new URL(page.url()).pathname !== `/knowledge/pages/${document.id}`
      || await page.getByRole("button", { name: "내 변경 사본 만들기" }).isEnabled(),
    ).toBe(true);
    const retainedDraft = await readDraft(page, document.id);
    expect(retainedDraft?.title).toBe(`${title} 추가 수정`);
    expect(JSON.stringify(retainedDraft?.body)).toContain("사본 응답을 기다리는 동안 입력한 최신 본문");
    await expect(page).toHaveURL(new RegExp(`/knowledge/pages/${document.id}$`));
    await expect(editor).toContainText("사본 응답을 기다리는 동안 입력한 최신 본문");
    await expect(page.getByText("사본 생성 중 추가한 내용은 현재 페이지에 남겨 두었습니다.", { exact: true })).toBeVisible();
    await testInfo.attach("actual-viewport", {
      body: JSON.stringify(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))),
      contentType: "application/json",
    });
    await page.screenshot({ path: testInfo.outputPath("conflict-copy-retained.png"), fullPage: true, scale: "css" });

    // With no further input, retry copies the latest version and clears only that draft.
    await page.getByRole("button", { name: "내 변경 사본 만들기" }).click();
    await expect(page).not.toHaveURL(new RegExp(`/knowledge/pages/${document.id}$`));
    await expect(page.getByLabel("문서 제목")).toHaveValue(`${title} 추가 수정 (충돌 사본)`);
    await expect(editor).toContainText("사본 응답을 기다리는 동안 입력한 최신 본문");
    expect(await readDraft(page, document.id)).toBeUndefined();
  } finally {
    releaseCopy();
    await page.unrouteAll({ behavior: "wait" });
    for (const id of documentIds) await page.request.delete(`/api/v1/knowledge/documents/${id}`);
  }
});

test("does not clear another tab's newer draft after creating a conflict copy", async ({ page, context }) => {
  const title = `COPY OTHER TAB ${Date.now()}`;
  const creation = await page.request.post("/api/v1/knowledge/documents", { data: { title } });
  expect(creation.status()).toBe(201);
  const { document } = await creation.json() as { document: { id: string } };
  const documentIds = [document.id];
  const sibling = await context.newPage();
  let releaseCopy = () => {};

  try {
    await context.route(`**/api/v1/knowledge/documents/${document.id}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await route.fulfill({ status: 409, json: { error: "DOCUMENT_CONFLICT" } });
    });
    await page.goto(`/knowledge/pages/${document.id}`);
    await sibling.goto(`/knowledge/pages/${document.id}`);
    const editor = page.getByRole("textbox", { name: "문서 본문" });
    const siblingEditor = sibling.getByRole("textbox", { name: "문서 본문" });
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await expect(siblingEditor).toBeVisible({ timeout: 15_000 });
    await editor.fill("첫 번째 탭에서 사본으로 보존할 내용");
    await expect(page.getByText("저장 충돌", { exact: true })).toBeVisible({ timeout: 15_000 });

    const copyGate = new Promise<void>((resolve) => { releaseCopy = resolve; });
    await page.route("**/api/v1/knowledge/documents", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await copyGate;
      const response = await route.fetch();
      const body = await response.json() as { document: { id: string } };
      documentIds.push(body.document.id);
      await route.fulfill({ response });
    });
    const copyRequested = page.waitForRequest((request) =>
      request.method() === "POST" && request.url().endsWith("/knowledge/documents"),
    );
    await page.getByRole("button", { name: "내 변경 사본 만들기" }).click();
    await copyRequested;
    await siblingEditor.fill("다른 탭의 최신 미저장 내용");
    await expect.poll(async () => JSON.stringify((await readDraft(sibling, document.id))?.body))
      .toContain("다른 탭의 최신 미저장 내용");
    releaseCopy();

    await expect(page).not.toHaveURL(new RegExp(`/knowledge/pages/${document.id}$`));
    await expect(editor).toContainText("첫 번째 탭에서 사본으로 보존할 내용");
    expect(JSON.stringify((await readDraft(page, document.id))?.body)).toContain("다른 탭의 최신 미저장 내용");
    await sibling.reload();
    const recovery = sibling.getByRole("dialog", { name: "저장되지 않은 초안이 있습니다" });
    await expect(recovery).toBeVisible({ timeout: 15_000 });
    await recovery.getByRole("button", { name: "초안 복구", exact: true }).click();
    await expect(siblingEditor).toContainText("다른 탭의 최신 미저장 내용");
  } finally {
    releaseCopy();
    await page.unrouteAll({ behavior: "wait" });
    await sibling.close();
    await context.unrouteAll({ behavior: "wait" });
    for (const id of documentIds) await page.request.delete(`/api/v1/knowledge/documents/${id}`);
  }
});

async function readDraft(page: Page, documentId: string) {
  return page.evaluate((id) => new Promise<{ title: string; body: unknown } | undefined>((resolve, reject) => {
    const request = indexedDB.open("life-os-knowledge", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("drafts", "readonly");
      const getRequest = transaction.objectStore("drafts").get(id);
      getRequest.onsuccess = () => resolve(getRequest.result);
      getRequest.onerror = () => reject(getRequest.error);
      transaction.oncomplete = () => database.close();
    };
  }), documentId);
}
