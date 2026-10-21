import { randomUUID } from "node:crypto";
import { devices, expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });
async function assertClear(target: Locator) {
  await expect(target).toBeVisible();
  await expect.poll(() => target.evaluate((element) => {
    const errors: string[] = [];
    const describe = (node: Element | null) => node ? `${node.tagName}[aria-label="${node.getAttribute("aria-label") ?? ""}"][class="${node.getAttribute("class") ?? ""}"]` : "null";
    const target = describe(element);
    // The 20% grid stays inside a circular control. Axial edge probes retain
    // edge coverage without treating the transparent rounded corners as hits.
    const points = [0.2, 0.5, 0.8].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [x, y]));
    points.push([0.04, 0.5], [0.96, 0.5], [0.5, 0.04], [0.5, 0.96]);
    for (const rect of Array.from(element.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0 || rect.left < 8 || rect.top < 8 || rect.right > innerWidth - 8 || rect.bottom > innerHeight - 8) { errors.push(`${target}: outside viewport safe area`); continue; }
      for (const [x, y] of points) {
        const hit = document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y);
        // Shared disabled buttons intentionally use pointer-events:none; only
        // their own ancestor can stand in for the hit, never an unrelated overlay.
        const disabledAncestor = element.matches(":disabled") && hit?.contains(element);
        if (!hit || (!element.contains(hit) && !disabledAncestor)) errors.push(`${target}: obscured at ${x},${y} by ${describe(hit)}`);
      }
    }
    return errors;
  })).toEqual([]);
}
async function navigate(page: Page, href: "/today" | "/inbox") {
  const mobile = page.getByRole("navigation", { name: "모바일 주 내비게이션", exact: true });
  const navigation = await mobile.isVisible() ? mobile : page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  await navigation.locator(`a[href="${href}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
}
async function openPanel(page: Page) {
  await page.getByRole("button", { name: "BASE와 대화 열기", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "BASE와 대화", exact: true });
  await expect(panel).toBeVisible();
  return panel;
}
async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-before-check.png`), scale: "css" });
  const card = page.locator("#agent-conversation");
  const input = card.getByLabel("질문", { exact: true });
  const selection = card.getByRole("combobox", { name: "대화", exact: true });
  const create = card.getByRole("button", { name: "새 대화", exact: true });
  await selection.scrollIntoViewIfNeeded();
  await assertClear(selection);
  await assertClear(create);
  const selectionBounds = (await selection.boundingBox())!;
  const createBounds = (await create.boundingBox())!;
  expect(selectionBounds.x + selectionBounds.width <= createBounds.x || selectionBounds.y + selectionBounds.height <= createBounds.y).toBe(true);
  await input.scrollIntoViewIfNeeded();
  for (const control of [input, card.getByRole("button", { name: "질문 보내기" })]) await assertClear(control);
  const inputBounds = await input.boundingBox();
  const sendBounds = await card.getByRole("button", { name: "질문 보내기" }).boundingBox();
  expect(inputBounds!.y + inputBounds!.height).toBeLessThanOrEqual(sendBounds!.y);
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach(`${name}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}.png`), scale: "css" });
}
const timestamp = "2026-10-18T01:00:00Z";
function conversation() { return { id: randomUUID(), title: "오늘 일정 이야기", createdAt: timestamp, updatedAt: timestamp }; }
function run(id: string, conversationId: string, prompt: string, status = "running") {
  return { id, conversationId, kind: "chat_turn", prompt, status, createdAt: timestamp, context: { timeZone: "Asia/Seoul", asOf: timestamp, tasks: [] as Array<{ id: string; title: string; url: string }> }, result: null as null | { summary: string; recommendations: Array<{ taskId: string; reason: string }>; safetyWarnings: string[] } };
}

test("creates an empty conversation, sends once, cancels and restores the saved conversation", async ({ page }) => {
  const current = conversation();
  let exists = false;
  let runs: ReturnType<typeof run>[] = [];
  let sends = 0;
  await page.route("**/api/v1/agent/conversations", async (route) => {
    if (route.request().method() === "POST") { exists = true; await route.fulfill({ status: 201, json: { conversation: current } }); }
    else await route.fulfill({ json: { conversations: exists ? [current] : [], enabled: true } });
  });
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, async (route) => {
    sends++;
    const body = route.request().postDataJSON();
    expect(body.requestId).toMatch(/^[a-f0-9-]{36}$/);
    const next = run(randomUUID(), current.id, body.prompt);
    runs = [...runs, next];
    await route.fulfill({ status: 202, json: { run: next } });
  });
  await page.route("**/api/v1/agent/runs/*", (route) => route.fulfill({ json: { run: runs.at(-1) } }));
  await page.route("**/api/v1/agent/runs/*/cancel", async (route) => {
    runs = runs.map((item) => ({ ...item, status: "cancelled" }));
    await route.fulfill({ json: { run: runs.at(-1) } });
  });
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "BASE 대화", exact: true })).toBeVisible();
  const card = page.locator("#agent-conversation");
  await expect(card.getByText("아직 대화가 없습니다.", { exact: false })).toBeVisible();
  await card.getByRole("button", { name: "새 대화", exact: true }).click();
  await expect(card.getByText("이 대화의 첫 질문을 남겨보세요.")).toBeVisible();
  const prompt = "오늘 일정 사이에 중요한 할 일을 어떻게 나누면 좋을까요?";
  await card.getByLabel("질문", { exact: true }).fill(prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(card.getByLabel("질문", { exact: true })).toHaveValue("");
  expect(sends).toBe(1);
  await expect(card.getByText(prompt, { exact: true })).toBeVisible();
  const cancel = card.getByRole("button", { name: "답변 취소" });
  await cancel.click();
  await expect(card.getByText("취소됨", { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByText(prompt, { exact: true })).toBeVisible();
  await expect(card.getByText("취소됨", { exact: true })).toBeVisible();
  await expect(card.getByLabel("질문", { exact: true })).toBeEnabled();
});

test("restores long answers and links while preserving an unaccepted follow-up for retry", async ({ page }) => {
  const current = conversation();
  const taskId = randomUUID();
  const saved = run(randomUUID(), current.id, "다음 주까지 해야 할 작업의 순서를 이유와 함께 알려주세요. ".repeat(8), "succeeded");
  saved.context.tasks = [{ id: taskId, title: "원본에서 자세히 확인할 긴 작업 제목과 검토할 내용", url: `/tasks?taskId=${taskId}` }];
  saved.result = { summary: "먼저 마감이 가까운 작업을 확인하고, 남은 시간과 집중력을 고려해 작은 단계로 나누세요. ".repeat(10), recommendations: [{ taskId, reason: "오늘의 일정과 연결된 우선 작업입니다. ".repeat(5) }], safetyWarnings: [] };
  const requests: Array<{ requestId: string; prompt: string }> = [];
  let queued: ReturnType<typeof run> | undefined;
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [saved] } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await route.fulfill({ status: 503, json: { error: "AGENT_UNAVAILABLE", message: "잠시 후 다시 요청해주세요." } });
    else { queued = run(randomUUID(), current.id, requests[1].prompt, "queued"); await route.fulfill({ status: 202, json: { run: queued } }); }
  });
  await page.route("**/api/v1/agent/runs/*", (route) => route.fulfill({ json: { run: queued } }));
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "BASE 대화", exact: true })).toBeVisible();
  const card = page.locator("#agent-conversation");
  await expect(card.getByText(saved.result.summary, { exact: true })).toBeVisible();
  await expect(card.getByRole("link", { name: saved.context.tasks[0].title })).toHaveAttribute("href", `/tasks?taskId=${taskId}`);
  const input = card.getByLabel("질문", { exact: true });
  const prompt = "이 계획을 하루 중 언제 시작하면 좋을지 구체적으로 설명해주세요. ".repeat(20);
  await input.fill(prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(input).toHaveValue(prompt);
  await navigate(page, "/inbox");
  await openPanel(page);
  await expect(input).toHaveValue(prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(input).toHaveValue("");
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
});

test("keeps the selected conversation and its draft across panel close and app navigation", async ({ page }) => {
  const first = conversation();
  const second = { ...conversation(), title: "다른 대화의 초안" };
  let listReads = 0;
  await page.route("**/api/v1/agent/conversations", (route) => {
    listReads++;
    return route.fulfill({ json: { conversations: [first, second], enabled: true } });
  });
  for (const current of [first, second]) await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [] } }));
  await page.goto("/today");
  await expect(page.getByRole("button", { name: "BASE와 대화 열기", exact: true })).toBeVisible();
  expect(listReads).toBe(0);
  let panel = await openPanel(page);
  const card = page.locator("#agent-conversation");
  const input = card.getByLabel("질문", { exact: true });
  const selection = card.getByRole("combobox", { name: "대화", exact: true });
  await input.fill("첫 대화에 남긴 초안");
  await selection.click();
  await page.getByRole("option", { name: new RegExp(second.title) }).click();
  await expect(input).toHaveValue("");
  await input.fill("이 초안은 화면을 옮겨도 유지되어야 합니다.");
  await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await navigate(page, "/inbox");
  panel = await openPanel(page);
  await expect(selection).toContainText(second.title);
  await expect(input).toHaveValue("이 초안은 화면을 옮겨도 유지되어야 합니다.");
  await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole("dialog", { name: "BASE와 대화", exact: true })).toHaveCount(0);
  await expect(selection).toContainText(second.title);
  await expect(input).toHaveValue("이 초안은 화면을 옮겨도 유지되어야 합니다.");
  await selection.click();
  await page.getByRole("option", { name: new RegExp(first.title) }).click();
  await expect(input).toHaveValue("첫 대화에 남긴 초안");
  await navigate(page, "/today");
  await openPanel(page);
  await expect(selection).toContainText(first.title);
  await expect(input).toHaveValue("첫 대화에 남긴 초안");
});

test("accepts a send once while switching from the panel to the full page and back", async ({ page }) => {
  const current = conversation();
  const prompt = "페이지를 이동하는 동안에도 이 질문의 답변을 이어주세요.";
  const accepted = run(randomUUID(), current.id, prompt, "queued");
  const requests: Array<{ requestId: string; prompt: string }> = [];
  let runs: ReturnType<typeof run>[] = [];
  let release!: () => void;
  const responseReady = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, async (route) => {
    requests.push(route.request().postDataJSON());
    await responseReady;
    runs = [accepted];
    await route.fulfill({ status: 202, json: { run: accepted } });
  });
  await page.route(`**/api/v1/agent/runs/${accepted.id}`, (route) => route.fulfill({ json: { run: accepted } }));
  try {
    await page.goto("/today");
    const panel = await openPanel(page);
    const input = page.locator("#agent-conversation").getByLabel("질문", { exact: true });
    await input.fill(prompt);
    await panel.getByRole("button", { name: "질문 보내기", exact: true }).click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({ prompt, requestId: expect.stringMatching(/^[a-f0-9-]{36}$/) });
    await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(input).toHaveValue(prompt);
    await expect(input).toBeDisabled();
    release();
    await expect(input).toHaveValue("");
    await expect(page.locator("#agent-conversation").getByText(prompt, { exact: true })).toBeVisible();
    await navigate(page, "/inbox");
    await openPanel(page);
    await expect(page.locator("#agent-conversation").getByText(prompt, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "답변 취소", exact: true })).toBeVisible();
    expect(requests).toHaveLength(1);
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("loads lazily and polls only while the conversation and document are visible", async ({ page }) => {
  const current = conversation();
  let latest = run(randomUUID(), current.id, "이어지는 답변 상태를 확인해주세요.");
  let listReads = 0;
  let detailReads = 0;
  let polls = 0;
  await page.clock.install();
  await page.route("**/api/v1/agent/conversations", (route) => {
    listReads++;
    return route.fulfill({ json: { conversations: [current], enabled: true } });
  });
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => {
    detailReads++;
    return route.fulfill({ json: { conversation: current, runs: [latest] } });
  });
  await page.route(`**/api/v1/agent/runs/${latest.id}`, (route) => {
    polls++;
    return route.fulfill({ json: { run: latest } });
  });
  await page.goto("/today");
  await expect(page.getByRole("button", { name: "BASE와 대화 열기", exact: true })).toBeVisible();
  await page.clock.runFor(4_500);
  expect({ listReads, detailReads, polls }).toEqual({ listReads: 0, detailReads: 0, polls: 0 });
  let panel = await openPanel(page);
  await expect(panel.getByRole("button", { name: "답변 취소", exact: true })).toBeVisible();
  await page.clock.runFor(2_100);
  await expect.poll(() => polls).toBeGreaterThan(0);
  await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
  await expect(panel).toHaveCount(0);
  const closedCounts = { listReads, detailReads, polls };
  await page.clock.runFor(4_500);
  expect({ listReads, detailReads, polls }).toEqual(closedCounts);
  const beforeReopen = detailReads + polls;
  panel = await openPanel(page);
  await expect(panel.getByRole("button", { name: "답변 취소", exact: true })).toBeVisible();
  // No 2-second timer advance: reopening must catch up immediately.
  await expect.poll(() => detailReads + polls).toBeGreaterThan(beforeReopen);
  // Deterministically emulate a background document and dispatch the browser event.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hiddenCounts = { listReads, detailReads, polls };
  latest = { ...latest, status: "succeeded", result: { summary: "화면이 숨겨진 동안 답변을 마쳤습니다.", recommendations: [], safetyWarnings: [] } };
  await page.clock.runFor(4_500);
  expect({ listReads, detailReads, polls }).toEqual(hiddenCounts);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(panel.getByText(latest.result!.summary, { exact: true })).toBeVisible();
  const completedPolls = polls;
  await page.clock.runFor(4_500);
  expect(polls).toBe(completedPolls);
});

test("keeps dedicated and panel controls readable on desktop and Galaxy Fold screens", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated desktop and Fold contexts avoid duplicate captures");
  test.setTimeout(90_000);
  const storageState = await page.context().storageState();
  for (const [profile, options] of [
    ["desktop", { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }],
    // Retain the installed Galaxy UA/touch/DPR profiles while explicitly
    // selecting the task's cover/main viewports; these are browser emulations.
    ["fold-cover", { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } }],
    ["fold-main", { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } }],
  ] as const) {
    const context = await browser.newContext({ ...options, baseURL: testInfo.project.use.baseURL, storageState, serviceWorkers: "block" });
    try {
      const devicePage = await context.newPage();
      const current = conversation();
      const empty = { ...conversation(), title: "새 질문을 기다리는 대화" };
      const saved = run(randomUUID(), current.id, "일정과 할 일을 긴 내용으로 정리해주세요. ".repeat(8), "succeeded");
      saved.result = { summary: "먼저 마감이 가까운 일을 확인하고 남은 시간에 맞게 작은 단계로 나누세요. ".repeat(25), recommendations: [], safetyWarnings: [] };
      await devicePage.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [empty, current], enabled: true } }));
      let emptyRuns: ReturnType<typeof run>[] = [];
      const running = run(randomUUID(), empty.id, "진행 중인 답변의 취소 버튼과 입력 영역을 확인해주세요.");
      await devicePage.route(`**/api/v1/agent/conversations/${empty.id}`, (route) => route.fulfill({ json: { conversation: empty, runs: emptyRuns } }));
      await devicePage.route(`**/api/v1/agent/conversations/${empty.id}/turns`, async (route) => {
        emptyRuns = [running];
        await route.fulfill({ status: 202, json: { run: running } });
      });
      await devicePage.route(`**/api/v1/agent/runs/${running.id}`, (route) => route.fulfill({ json: { run: running } }));
      await devicePage.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [saved] } }));
      await devicePage.goto("/today");
      const expectedViewport = profile === "desktop" ? { width: 1280, height: 900 } : profile === "fold-cover" ? { width: 344, height: 882 } : { width: 690, height: 829 };
      expect(await devicePage.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(expectedViewport);
      const launcher = devicePage.getByRole("button", { name: "BASE와 대화 열기", exact: true });
      await expect(launcher).toBeVisible();
      await devicePage.screenshot({ path: testInfo.outputPath(`conversation-${profile}-launcher.png`), scale: "css" });
      await assertClear(launcher);
      const quickAdd = devicePage.locator("[data-quick-add]");
      if (await quickAdd.isVisible()) {
        await assertClear(quickAdd);
        const a = (await launcher.boundingBox())!;
        const b = (await quickAdd.boundingBox())!;
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
      let panel = await openPanel(devicePage);
      const card = devicePage.locator("#agent-conversation");
      await expect(card.getByText("이 대화의 첫 질문을 남겨보세요.")).toBeVisible();
      await capture(devicePage, testInfo, `${profile}-panel-empty`);
      await card.getByRole("combobox", { name: "대화", exact: true }).click();
      await devicePage.getByRole("option", { name: new RegExp(current.title) }).click();
      await expect(card.getByText(saved.result.summary, { exact: true })).toBeAttached();
      const prompt = "작업을 언제 시작하면 좋을지 구체적인 계획을 설명해주세요. ".repeat(30);
      await card.getByLabel("질문", { exact: true }).fill(prompt);
      await capture(devicePage, testInfo, `${profile}-panel-long-answer-input`);
      await assertClear(panel.getByRole("button", { name: "대화 닫기", exact: true }));
      await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/chat$/);
      await expect(devicePage.getByRole("heading", { name: "BASE 대화", exact: true })).toBeVisible();
      await expect(card.getByLabel("질문", { exact: true })).toHaveValue(prompt);
      await capture(devicePage, testInfo, `${profile}-dedicated-long-answer-input`);
      await card.getByRole("combobox", { name: "대화", exact: true }).click();
      await devicePage.getByRole("option", { name: new RegExp(empty.title) }).click();
      await expect(card.getByText("이 대화의 첫 질문을 남겨보세요.")).toBeVisible();
      await capture(devicePage, testInfo, `${profile}-dedicated-empty`);
      if (profile === "fold-cover") {
        await card.getByLabel("질문", { exact: true }).fill(running.prompt);
        await card.getByRole("button", { name: "질문 보내기", exact: true }).click();
        await expect(card.getByRole("button", { name: "답변 취소", exact: true })).toBeVisible();
        await capture(devicePage, testInfo, `${profile}-dedicated-running`);
        await assertClear(card.getByRole("button", { name: "답변 취소", exact: true }));
        await assertClear(card.getByRole("status"));
      }
      await navigate(devicePage, "/inbox");
      panel = await openPanel(devicePage);
      await expect(panel.getByLabel("질문", { exact: true })).toHaveValue("");
      if (profile === "fold-cover") {
        await capture(devicePage, testInfo, `${profile}-panel-running`);
        await assertClear(panel.getByRole("button", { name: "답변 취소", exact: true }));
        await assertClear(panel.getByRole("status"));
      }
      await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
    } finally {
      await context.close();
    }
  }
});
