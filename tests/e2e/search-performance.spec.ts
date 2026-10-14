import { expect, test } from "@playwright/test";
import { createEmptyGameRecord, GAME_PROFILES } from "../../src/modules/game-hub/catalog";

test.use({ serviceWorkers: "block" });

test("full search filters metadata and carries a query through more results", async ({ page }) => {
  await page.goto("/search?q=브라우저&type=learning");
    await expect(page.getByRole("heading", { name: "전체 검색", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /브라우저 요청에서 화면까지/ })).toBeVisible();
  await page.getByRole("link", { name: "문서", exact: true }).click();
  await expect(page).toHaveURL(/type=document/);
  await expect(page.getByLabel("검색어", { exact: true })).toHaveValue("브라우저");
});

test("game summary refresh is one list read and URL selection follows external changes", async ({ page }) => {
  const profile = GAME_PROFILES[0];
  const firstResponse = await page.request.post(`/api/v1/game-workspaces/${profile.key}/records`, { data: { ...createEmptyGameRecord(profile), title: `선택 A ${Date.now()}` } });
  expect(firstResponse.ok()).toBe(true);
  const first = (await firstResponse.json()).record;
  const secondResponse = await page.request.post(`/api/v1/game-workspaces/${profile.key}/records`, { data: { ...createEmptyGameRecord(profile), title: `선택 B ${Date.now()}` } });
  expect(secondResponse.ok()).toBe(true);
  const second = (await secondResponse.json()).record;
  try {
    await page.goto(`/games/workspaces/${profile.key}?recordId=${first.id}`);
    const workspace = page.getByRole("main").locator("[data-game-workspace]");
    const detail = workspace.getByRole("region", { name: "선택한 기록" });
    await expect(detail.getByRole("heading", { name: first.title, exact: true })).toBeVisible();
    const search = workspace.getByLabel("기록 검색", { exact: true });
    const secondRecord = workspace.getByRole("button").filter({ hasText: second.title });
    await expect(secondRecord).toBeVisible();
    // initialDetail also renders on the server. Prove client state responds before
    // calling native history, whose Next router subscription is installed during hydration.
    await expect.poll(async () => {
      await search.fill("");
      await search.fill(first.title);
      return secondRecord.count();
    }).toBe(0);
    await search.fill("");
    await expect(secondRecord).toBeVisible();
    await page.evaluate((id) => { const url = new URL(window.location.href); url.searchParams.set("recordId", id); window.history.replaceState(null, "", url); }, second.id);
    await expect(detail.getByRole("heading", { name: second.title, exact: true })).toBeVisible();
    const listReads: string[] = [];
    const rscRefreshReads: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") return;
      const url = new URL(request.url());
      if (url.pathname === `/api/v1/game-workspaces/${profile.key}/records`) listReads.push(request.url());
      // Visible navigation links may prefetch metadata while the summary request runs.
      // A real router.refresh does not carry Next's explicit prefetch header.
      if (url.pathname === `/games/workspaces/${profile.key}` && url.searchParams.has("_rsc")
        && request.headers()["next-router-prefetch"] !== "1") rscRefreshReads.push(request.url());
    });
    await page.getByRole("button", { name: "기록 새로고침", exact: true }).click();
    await expect.poll(() => listReads.length).toBe(1);
    await expect(page.getByRole("button", { name: "기록 새로고침", exact: true })).toBeEnabled();
    expect(new URL(listReads[0]).searchParams.get("view")).toBe("summary");
    expect(rscRefreshReads).toEqual([]);
    await expect(detail.getByRole("heading", { name: second.title, exact: true })).toBeVisible();
    await page.evaluate(() => { const url = new URL(window.location.href); url.searchParams.set("recordId", "missing"); window.history.replaceState(null, "", url); });
    await expect(detail.getByText("선택한 기록을 찾을 수 없습니다. 다른 기록을 선택하세요.")).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/game-workspaces/${profile.key}/records/${first.id}`, { data: { expectedUpdatedAt: first.updatedAt } });
    await page.request.delete(`/api/v1/game-workspaces/${profile.key}/records/${second.id}`, { data: { expectedUpdatedAt: second.updatedAt } });
  }
});
