import { expect, test } from "@playwright/test";

test("searches across pages, syncs notebook favorites and follows document backlinks", async ({ page }, testInfo) => {
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  let taskId: string | undefined;
  let projectId: string | undefined;
  const documentIds: string[] = [];
  await page.goto("/today");
  try {
    const taskResponse = await page.request.post("/api/v1/tasks", { data: { title: `찾을 작업-${suffix}`, status: "active" } });
    expect(taskResponse.ok()).toBeTruthy(); taskId = (await taskResponse.json()).task.id;
    const projectResponse = await page.request.post("/api/v1/projects", { data: { name: `연결 프로젝트-${suffix}` } });
    expect(projectResponse.ok()).toBeTruthy(); projectId = (await projectResponse.json()).project.id;
    for (const title of [`연결 문서-${suffix}`, `즐겨찾기 문서-${suffix}`]) {
      const response = await page.request.post("/api/v1/knowledge/documents", { data: { title } });
      expect(response.ok()).toBeTruthy(); documentIds.push((await response.json()).document.id);
    }
    await page.getByRole("button", { name: "전체 검색", exact: true }).click();
    const search = page.getByRole("dialog", { name: "전체 검색", exact: true });
    await search.getByPlaceholder("할 일, 프로젝트, 문서 검색").fill(`찾을 작업-${suffix}`);
    await search.getByRole("option", { name: `찾을 작업-${suffix}`, exact: true }).click();
    await expect(page.getByRole("dialog").getByLabel("제목", { exact: true })).toHaveValue(`찾을 작업-${suffix}`);
    await page.keyboard.press("Escape");
    await page.goto(`/knowledge/pages/${documentIds[0]}`);
    await page.getByRole("button", { name: "즐겨찾기 추가", exact: true }).click();
    await expect(page.getByRole("button", { name: "즐겨찾기 해제", exact: true })).toBeEnabled();
    const related = page.getByRole("region", { name: "연결된 프로젝트와 수업" });
    await related.getByRole("button", { name: "연결", exact: true }).click();
    const connect = page.getByRole("dialog", { name: "자료 연결" });
    await connect.getByPlaceholder("연결할 항목 검색").fill(`연결 프로젝트-${suffix}`);
    await connect.getByRole("option", { name: `연결 프로젝트-${suffix}`, exact: true }).click();
    await expect(related.getByRole("link", { name: `연결 프로젝트-${suffix}` })).toBeVisible();
    await related.getByRole("link", { name: `연결 프로젝트-${suffix}` }).click();
    await expect(page.getByRole("region", { name: "관련 지식 문서" }).getByRole("link", { name: `연결 문서-${suffix}` })).toBeVisible();
    await page.goto(`/knowledge/pages/${documentIds[1]}`);
    await page.getByRole("button", { name: "즐겨찾기 추가", exact: true }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "즐겨찾기 해제", exact: true })).toBeEnabled();
    const favorites = await (await page.request.get("/api/v1/knowledge/favorites")).json();
    expect(favorites.documentIds).toEqual(expect.arrayContaining(documentIds));
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "전체 검색", exact: true })).toBeVisible();
  } finally {
    if (taskId) await page.request.delete(`/api/v1/tasks/${taskId}`);
    for (const documentId of documentIds) await page.request.delete(`/api/v1/knowledge/documents/${documentId}`);
    if (projectId) await page.request.delete(`/api/v1/projects/${projectId}`);
  }
});

test("manages a side project through the catalog", async ({ page }, testInfo) => {
  const name = `카탈로그-${testInfo.project.name}-${Date.now()}`;
  let saved: { id: string; updatedAt: string } | undefined;
  await page.goto("/tools");
  try {
    await page.getByRole("button", { name: "등록", exact: true }).click();
    const form = page.getByRole("dialog", { name: "사이드 프로젝트 등록" });
    await form.getByLabel("이름", { exact: true }).fill(name);
    await form.getByLabel("실행 주소").fill("http://localhost:3000");
    await form.getByLabel("분류", { exact: true }).fill("개발");
    await form.getByLabel("이 기기에서 실행하는 로컬 도구").click();
    const created = page.waitForResponse((response) => response.url().endsWith("/api/v1/tools") && response.request().method() === "POST");
    await form.getByRole("button", { name: "저장", exact: true }).click();
    saved = (await (await created).json()).project;
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: `${name} 수정` }).click();
    const edit = page.getByRole("dialog", { name: "사이드 프로젝트 수정" });
    await edit.getByLabel("이름", { exact: true }).fill(`${name} 수정됨`);
    const updated = page.waitForResponse((response) => response.url().endsWith("/api/v1/tools") && response.request().method() === "PATCH");
    await edit.getByRole("button", { name: "저장", exact: true }).click();
    saved = (await (await updated).json()).project;
    await page.getByRole("button", { name: `${name} 수정됨 삭제` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByText(`${name} 수정됨`, { exact: true })).toHaveCount(0);
    saved = undefined;
  } finally {
    if (saved) await page.request.delete("/api/v1/tools", { data: { id: saved.id, baseUpdatedAt: saved.updatedAt } });
  }
});

test("keeps shared search and settings usable on Galaxy Fold cover and main screens", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Galaxy Fold profiles are checked once.");
  const storageState = await page.context().storageState();
  for (const [name, width, height] of [["cover", 344, 882], ["main", 690, 829]] as const) {
    const context = await browser.newContext({ storageState, baseURL: testInfo.project.use.baseURL, viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
      userAgent: "Mozilla/5.0 (Linux; Android 14; SM-F946B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" });
    try {
      const mobile = await context.newPage();
      await mobile.goto("/settings");
      await expect(mobile.getByRole("button", { name: "전체 검색", exact: true })).toBeVisible();
      await expect(mobile.getByRole("button", { name: "활동 시작 시각", exact: true })).toBeVisible();
      await expect(mobile.getByRole("button", { name: "활동 종료 시각", exact: true })).toBeVisible();
      expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await mobile.screenshot({ path: testInfo.outputPath(`galaxy-fold-${name}-settings.png`), fullPage: true });
      await mobile.getByRole("button", { name: "전체 검색", exact: true }).click();
      await expect(mobile.getByRole("dialog", { name: "전체 검색", exact: true })).toBeVisible();
      expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    } finally { await context.close(); }
  }
});
