import { expect, test, type Locator } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const nextScriptPattern = /\/_next\/static\/.*\.js(?:\?|$)/;

test("loads the conversation script on demand and keeps the draft across chat surfaces", async ({ page }, testInfo) => {
  const conversation = {
    id: "03c7b69e-f1f4-4dda-acac-ef24ecb43c44",
    title: "오늘 일정 이야기",
    createdAt: "2026-10-18T01:00:00Z",
    updatedAt: "2026-10-18T01:00:00Z",
  };
  let listReads = 0;
  await page.route("**/api/v1/agent/conversations", (route) => {
    listReads++;
    return route.fulfill({ json: { conversations: [conversation], enabled: true } });
  });
  await page.route(`**/api/v1/agent/conversations/${conversation.id}`, (route) => route.fulfill({ json: { conversation, runs: [] } }));

  let openingChat = false;
  let eagerScript = false;
  let heldScript = false;
  let releaseScript!: () => void;
  const scriptGate = new Promise<void>((resolve) => { releaseScript = resolve; });
  await page.route(nextScriptPattern, async (route) => {
    const requestedBeforeOpen = !openingChat;
    const response = await route.fetch();
    // Match the conversation title's test ID in the emitted JS across dev and production builds.
    if ((await response.text()).includes("conversation-title")) {
      if (requestedBeforeOpen) eagerScript = true;
      else {
        heldScript = true;
        await scriptGate;
      }
    }
    await route.fulfill({ response });
  });

  const launcher = page.getByRole("button", { name: "BASE와 대화 열기", exact: true });
  const panel = page.getByRole("dialog", { name: "BASE와 대화", exact: true });
  const input = panel.getByRole("textbox", { name: "질문", exact: true });
  try {
    await page.goto("/today");
    await expect(launcher).toBeVisible();
    await expect(panel).toHaveCount(0);
    expect(listReads).toBe(0);
    expect(eagerScript).toBe(false);
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(viewport).toEqual(page.viewportSize());
    await testInfo.attach("viewport", { body: JSON.stringify(viewport), contentType: "application/json" });

    openingChat = true;
    await launcher.click();
    await expect.poll(() => heldScript).toBe(true);
    await expect.poll(() => listReads).toBeGreaterThan(0);
    const loading = panel.getByRole("status");
    await expect(loading).toBeVisible();
    await expect(loading).toHaveText("대화 화면을 불러오는 중…");
    await expect(input).toHaveCount(0);
    await settleAnimations(panel);
    await page.screenshot({ path: testInfo.outputPath("chat-panel-loading.png"), scale: "css" });
  } finally {
    releaseScript();
  }

  await expect(input).toBeVisible();
  await expect(panel.getByTestId("conversation-title")).toHaveText(conversation.title);
  expect(eagerScript).toBe(false);
  await settleAnimations(panel);
  await page.screenshot({ path: testInfo.outputPath("chat-panel-ready.png"), scale: "css" });

  const draft = "전체 화면에서도 이어갈 초안";
  await input.fill(draft);
  await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await launcher.click();
  await expect(input).toHaveValue(draft);
  await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(launcher).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  const fullPage = page.getByRole("region", { name: "BASE와 대화", exact: true });
  await expect(fullPage.getByTestId("conversation-title")).toHaveText(conversation.title);
  await expect(fullPage.getByRole("textbox", { name: "질문", exact: true })).toHaveValue(draft);
  await page.screenshot({ path: testInfo.outputPath("chat-page-ready.png"), scale: "css" });
});

test("contains a failed chat script and recovers after refreshing", async ({ page }, testInfo) => {
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [], enabled: true } }));
  let blockConversation = true;
  let blockedScript = false;
  await page.route(nextScriptPattern, async (route) => {
    if (!blockConversation) return route.continue();
    const response = await route.fetch();
    if ((await response.text()).includes("conversation-title")) {
      blockedScript = true;
      return route.abort("failed");
    }
    await route.fulfill({ response });
  });

  const today = page.getByRole("main").getByText("오늘의 할 일, 가족 일정, 시간 블록과 가계 흐름을 확인합니다.", { exact: true });
  const launcher = page.getByRole("button", { name: "BASE와 대화 열기", exact: true });
  const panel = page.getByRole("dialog", { name: "BASE와 대화", exact: true });
  const fullPage = page.getByRole("region", { name: "BASE와 대화", exact: true });
  const message = "BASE와 대화 화면을 열려면 페이지를 새로고침해 주세요.";
  await page.goto("/today");
  await expect(today).toBeVisible();
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach("viewport", { body: JSON.stringify(viewport), contentType: "application/json" });

  await launcher.click();
  await expect.poll(() => blockedScript).toBe(true);
  await expect(panel.getByRole("alert")).toContainText(message);
  await expect(today).toBeVisible();
  await expect(launcher).toBeVisible();
  await expect(panel.getByRole("button", { name: "페이지 새로고침", exact: true })).toBeVisible();
  await settleAnimations(panel);
  await page.screenshot({ path: testInfo.outputPath("chat-panel-load-failure.png"), scale: "css" });

  await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await launcher.click();
  await expect(panel.getByRole("alert")).toContainText(message);
  await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(fullPage.getByRole("alert")).toContainText(message);
  await page.screenshot({ path: testInfo.outputPath("chat-page-load-failure.png"), scale: "css" });

  blockConversation = false;
  await fullPage.getByRole("button", { name: "페이지 새로고침", exact: true }).click();
  await expect(fullPage.getByTestId("conversation-title")).toHaveText("새 대화를 시작하세요");
  await expect(fullPage.getByRole("alert")).toHaveCount(0);
});

async function settleAnimations(surface: Locator) {
  await surface.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined)));
  });
}
