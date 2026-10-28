import { randomUUID } from "node:crypto";
import type { AgentRunDto } from "../../src/modules/agent-runs/repository";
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
  const isMobile = await mobile.isVisible();
  const navigation = isMobile ? mobile : page.getByRole("navigation", { name: "주 내비게이션", exact: true });
  // Next's development indicator covers the bottom-left Today link on phones.
  // The visible home logo performs the same client navigation without hiding dev errors.
  const link = isMobile && href === "/today" ? page.getByRole("link", { name: "BASE 홈", exact: true }) : navigation.locator(`a[href="${href}"]`);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
}
async function openPanel(page: Page) {
  await page.getByRole("button", { name: "BASE와 대화 열기", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "BASE와 대화", exact: true });
  await expect(panel).toBeVisible();
  return panel;
}
async function showConversations(page: Page) {
  const card = page.locator("#agent-conversation");
  const search = card.getByRole("textbox", { name: "대화 검색", exact: true });
  if (!await search.isVisible()) await card.getByRole("button", { name: "대화 목록", exact: true }).click();
  await expect(search).toBeVisible();
}
async function chooseConversation(page: Page, title: string) {
  await showConversations(page);
  await page.locator("#agent-conversation").getByRole("button", { name: `대화 열기: ${title}`, exact: true }).click();
  await expect(page.locator("#agent-conversation").getByTestId("conversation-title")).toHaveText(title);
}
async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-before-check.png`), scale: "css" });
  const card = page.locator("#agent-conversation");
  const input = card.getByLabel("질문", { exact: true });
  const selection = card.getByTestId("conversation-title");
  const create = card.getByRole("button", { name: "새 대화", exact: true });
  await selection.scrollIntoViewIfNeeded();
  await expect(selection).toBeVisible();
  await assertClear(create);
  const toggle = card.getByRole("button", { name: "대화 목록", exact: true });
  if (await toggle.isVisible()) await assertClear(toggle);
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
  return { id, conversationId, kind: "chat_turn", prompt, status, generation: 1, createdAt: timestamp, updatedAt: timestamp, startedAt: null as string | null, progress: null as AgentRunDto["progress"], sources: [] as AgentRunDto["sources"], actions: [] as AgentRunDto["actions"], context: { timeZone: "Asia/Seoul", asOf: timestamp, tasks: [] as Array<{ id: string; title: string; url: string }> }, result: null as null | { summary: string; recommendations: Array<{ taskId: string; reason: string }>; safetyWarnings: string[] } };
}

test("creates an empty conversation, sends once, cancels and restores the saved conversation", async ({ page }) => {
  const current = { ...conversation(), title: "새 대화" };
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
    current.title = body.prompt.slice(0, 50);
    current.updatedAt = "2026-10-27T01:00:00Z";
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
  await expect(card.getByTestId("conversation-title")).toHaveText(prompt.slice(0, 50));
  expect(sends).toBe(1);
  await expect(card.getByLabel("대화 내용", { exact: true }).getByText(prompt, { exact: true })).toBeVisible();
  const cancel = card.getByRole("button", { name: "답변 취소" });
  await cancel.click();
  await expect(card.getByText("취소됨", { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByLabel("대화 내용", { exact: true }).getByText(prompt, { exact: true })).toBeVisible();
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

test("shows deferred wake feedback without automatic resubmission and reuses the conversation request on retry", async ({ page }, testInfo) => {
  const current = conversation();
  const requests: Array<{ requestId: string; prompt: string }> = [];
  const savedRuns = new Map<string, ReturnType<typeof run>>();
  const summary = "복구 후 기존 요청에 저장된 답변을 확인했습니다.";
  await page.clock.install();
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [...savedRuns.values()] } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, (route) => {
    const body = route.request().postDataJSON() as { requestId: string; prompt: string };
    requests.push(body);
    let saved = savedRuns.get(body.requestId);
    if (!saved) {
      saved = { ...run(randomUUID(), current.id, body.prompt, "succeeded"), result: { summary, recommendations: [], safetyWarnings: [] } };
      savedRuns.set(body.requestId, saved);
    }
    if (requests.length === 1) return route.fulfill({
      status: 503, headers: { "Retry-After": "60" },
      json: { error: "AGENT_WAKE_DEFERRED", message: "실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요.", details: { runId: saved.id, requestId: body.requestId, delivery: "deferred" } },
    });
    return route.fulfill({ status: 202, json: { run: saved } });
  });
  await page.goto("/chat");
  const card = page.locator("#agent-conversation");
  await expect(card.getByText("이 대화의 첫 질문을 남겨보세요.", { exact: false })).toBeVisible();
  const prompt = "복구 대기 중인 요청을 중복 생성하지 않고 이어서 확인해주세요.";
  const input = card.getByLabel("질문", { exact: true });
  const send = card.getByRole("button", { name: "질문 보내기", exact: true });
  await input.fill(prompt);
  await send.click();
  await expect(card.getByRole("alert")).toHaveText("실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요.");
  await expect(input).toHaveValue(prompt);
  await expect(send).toBeEnabled();
  await card.getByRole("alert").scrollIntoViewIfNeeded();
  await assertClear(card.getByRole("alert"));
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach("wake-deferred-viewport", { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath("conversation-wake-deferred.png"), scale: "css" });
  expect(requests).toHaveLength(1);
  expect(requests[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
  await page.clock.fastForward(120_001);
  expect(requests).toHaveLength(1);
  await expect(input).toHaveValue(prompt);
  await send.click();
  await expect(card.getByText(summary, { exact: true })).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(card.getByLabel("대화 내용", { exact: true }).getByText(prompt, { exact: true })).toHaveCount(1);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(savedRuns.size).toBe(1);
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
  const selection = card.getByTestId("conversation-title");
  await input.fill("첫 대화에 남긴 초안");
  await chooseConversation(page, second.title);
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
  await chooseConversation(page, first.title);
  await expect(input).toHaveValue("첫 대화에 남긴 초안");
  await navigate(page, "/today");
  await openPanel(page);
  await expect(selection).toContainText(first.title);
  await expect(input).toHaveValue("첫 대화에 남긴 초안");
});

test("keeps study content interactive behind the compact chat and separates a new topic", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Study coexistence uses a desktop viewport; Fold layouts have dedicated coverage");
  await page.setViewportSize({ width: 1280, height: 900 });
  const first = { ...conversation(), title: "이전 일정 이야기" };
  const fresh = { ...conversation(), title: "새 공부 질문" };
  const saved = run(randomUUID(), first.id, "이번 주 일정을 정리해줘", "succeeded");
  saved.result = { summary: "이전에 나눈 일정 이야기입니다.", recommendations: [], safetyWarnings: [] };
  let created = false;
  let submitted: ReturnType<typeof run> | undefined;
  const sends: Array<{ conversationId: string; prompt: string }> = [];
  await page.route("**/api/v1/agent/conversations", async (route) => {
    if (route.request().method() === "POST") {
      created = true;
      await route.fulfill({ status: 201, json: { conversation: fresh } });
    } else await route.fulfill({ json: { conversations: created ? [fresh, first] : [first], enabled: true } });
  });
  await page.route(`**/api/v1/agent/conversations/${first.id}`, (route) => route.fulfill({ json: { conversation: first, runs: [saved] } }));
  await page.route(`**/api/v1/agent/conversations/${fresh.id}`, (route) => route.fulfill({ json: { conversation: fresh, runs: submitted ? [submitted] : [] } }));
  await page.route(`**/api/v1/agent/conversations/${fresh.id}/turns`, async (route) => {
    const { prompt } = route.request().postDataJSON() as { prompt: string };
    sends.push({ conversationId: fresh.id, prompt });
    submitted = run(randomUUID(), fresh.id, prompt, "succeeded");
    submitted.result = { summary: "새 공부 대화의 답변입니다.", recommendations: [], safetyWarnings: [] };
    await route.fulfill({ status: 202, json: { run: submitted } });
  });
  await page.goto("/learning/coding-tests");
  const heading = page.getByRole("heading", { name: "개념을 풀이 증거로 바꾸는 코딩 테스트", exact: true });
  await expect(heading).toBeVisible();
  const panel = await openPanel(page);
  await expect(panel.getByText(saved.result.summary, { exact: true })).toBeVisible();
  const input = panel.getByLabel("질문", { exact: true });
  await input.fill("이전 대화에 보관할 초안");
  const bounds = (await panel.boundingBox())!;
  expect(bounds.width).toBeLessThanOrEqual(440);
  expect(bounds.height).toBeLessThan(780);
  // A modal sheet would intercept this click or hide the study page from AT.
  await heading.click();
  await expect(panel).toBeVisible();
  await expect(input).toHaveValue("이전 대화에 보관할 초안");
  await page.mouse.move(300, 400);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await expect(panel).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("conversation-study-coexistence.png"), scale: "css" });
  await panel.getByRole("button", { name: "새 대화", exact: true }).click();
  await expect(input).toHaveValue("");
  await expect(panel.getByText(saved.prompt, { exact: true })).toHaveCount(0);
  await expect(panel.getByTestId("conversation-title")).toContainText(fresh.title);
  const question = "BFS와 DFS의 차이를 내가 제대로 이해했는지 확인해줘";
  await input.fill(question);
  await panel.getByRole("button", { name: "질문 보내기", exact: true }).click();
  await expect(input).toHaveValue("");
  expect(sends).toEqual([{ conversationId: fresh.id, prompt: question }]);
  await chooseConversation(page, first.title);
  await expect(input).toHaveValue("이전 대화에 보관할 초안");
  await expect(panel.getByText(saved.result.summary, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/learning\/coding-tests$/);
  await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.locator("#agent-conversation").getByLabel("질문", { exact: true })).toHaveValue("이전 대화에 보관할 초안");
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

test("pauses conversation status checks after ten minutes and restores the answer on manual retry", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop and Fold cover contexts provide the two distinct viewport cases");
  test.setTimeout(60_000);
  const storageState = await page.context().storageState();
  for (const [profile, options] of [
    ["desktop", { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }],
    ["fold-cover", { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } }],
  ] as const) {
    const context = await browser.newContext({ ...options, baseURL: testInfo.project.use.baseURL, storageState, serviceWorkers: "block" });
    try {
      const devicePage = await context.newPage();
      const current = conversation();
      let latest = run(randomUUID(), current.id, "진행 중인 답변을 나중에 다시 확인해주세요.");
      let details = 0;
      let polls = 0;
      let streams = 0;
      await devicePage.clock.install();
      await devicePage.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
      await devicePage.route(`**/api/v1/agent/conversations/${current.id}`, (route) => {
        details++;
        return route.fulfill({ json: { conversation: current, runs: [latest] } });
      });
      await devicePage.route(`**/api/v1/agent/runs/${latest.id}/stream`, (route) => {
        streams++;
        // Exercise the browser's native EventSource error and polling fallback.
        return route.fulfill({ status: 503, contentType: "text/plain", body: "Temporarily unavailable" });
      });
      await devicePage.route(`**/api/v1/agent/runs/${latest.id}`, (route) => {
        polls++;
        return route.fulfill({ json: { run: latest } });
      });
      await devicePage.goto("/chat");
      const card = devicePage.locator("#agent-conversation");
      await expect(card.getByRole("button", { name: "답변 취소", exact: true })).toBeVisible();
      await expect.poll(() => streams).toBe(1);
      await devicePage.clock.runFor(2_100);
      await expect.poll(() => polls).toBeGreaterThan(0);
      await devicePage.clock.fastForward(600_001);
      const notice = card.getByText("자동 상태 확인을 잠시 멈췄습니다. 나중에 다시 확인해주세요.", { exact: true });
      const retry = card.getByRole("button", { name: "실행 상태 다시 확인", exact: true });
      await expect(notice).toBeVisible();
      await expect(retry).toBeEnabled();
      // Pausing observation must leave the running answer cancellable.
      await expect(card.getByRole("button", { name: "답변 취소", exact: true })).toBeEnabled();
      const stoppedReads = { details, polls, streams };
      await devicePage.clock.fastForward(600_001);
      expect({ details, polls, streams }).toEqual(stoppedReads);
      expect(streams).toBe(1);
      expect(polls).toBeLessThan(25);
      const viewport = await devicePage.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      expect(viewport).toEqual(options.viewport);
      await testInfo.attach(`conversation-paused-${profile}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
      await retry.scrollIntoViewIfNeeded();
      await assertClear(retry.locator(".."));
      await assertClear(notice);
      await assertClear(retry);
      expect(await retry.evaluate((element) => {
        const card = element.closest("#agent-conversation")!.getBoundingClientRect();
        const button = element.getBoundingClientRect();
        return button.left >= card.left && button.right <= card.right && button.top >= card.top && button.bottom <= card.bottom;
      })).toBe(true);
      await retry.focus();
      await expect(retry).toBeFocused();
      await devicePage.screenshot({ path: testInfo.outputPath(`conversation-polling-paused-${profile}.png`), scale: "css" });
      latest = { ...latest, status: "succeeded", result: { summary: "수동 확인으로 저장된 답변을 불러왔습니다.", recommendations: [], safetyWarnings: [] } };
      await retry.click();
      await expect(card.getByText(latest.result!.summary, { exact: true })).toBeVisible();
      await expect(retry).toHaveCount(0);
      expect(details).toBe(stoppedReads.details + 1);
      const completedReads = { details, polls, streams };
      await devicePage.clock.fastForward(600_001);
      expect({ details, polls, streams }).toEqual(completedReads);
    } finally {
      await context.close();
    }
  }
});

test("keeps the popup contained across the launcher breakpoint and in a short window", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Measured desktop viewport cases");
  const current = conversation();
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [] } }));
  for (const viewport of [{ width: 1023, height: 900 }, { width: 1024, height: 900 }, { width: 1280, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/today");
    const panel = await openPanel(page);
    await expect(panel.getByText("이 대화의 첫 질문을 남겨보세요.", { exact: false })).toBeVisible();
    await capture(page, testInfo, `popup-${viewport.width}x${viewport.height}-empty`);
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(8);
    expect(bounds.y).toBeGreaterThanOrEqual(8);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - 8);
    await assertClear(panel.getByRole("button", { name: "대화 닫기", exact: true }));
    await assertClear(panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }));
    await panel.getByRole("button", { name: "대화 닫기", exact: true }).click();
  }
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
      const longTitle = { ...conversation(), title: "지난주에 정리했던 일정과 오늘 해야 할 일, 다음 주 공부 계획을 함께 검토하는 긴 제목의 대화" };
      const saved = addEvidence(run(randomUUID(), current.id, "일정과 할 일을 긴 내용으로 정리해주세요. ".repeat(8), "succeeded"));
      saved.result = { summary: "먼저 마감이 가까운 일을 확인하고 남은 시간에 맞게 작은 단계로 나누세요. ".repeat(25), recommendations: [], safetyWarnings: [] };
      await devicePage.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [empty, current, longTitle], enabled: true } }));
      let emptyRuns: ReturnType<typeof run>[] = [];
      const running = run(randomUUID(), empty.id, "진행 중인 답변의 취소 버튼과 입력 영역을 확인해주세요.");
      await devicePage.route(`**/api/v1/agent/conversations/${empty.id}`, (route) => route.fulfill({ json: { conversation: empty, runs: emptyRuns } }));
      await devicePage.route(`**/api/v1/agent/conversations/${empty.id}/turns`, async (route) => {
        emptyRuns = [running];
        await route.fulfill({ status: 202, json: { run: running } });
      });
      await devicePage.route(`**/api/v1/agent/runs/${running.id}`, (route) => route.fulfill({ json: { run: running } }));
      await devicePage.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [saved] } }));
      await devicePage.route(`**/api/v1/agent/conversations/${longTitle.id}`, (route) => route.fulfill({ json: { conversation: longTitle, runs: [] } }));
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
      await captureConversationList(devicePage, testInfo, `${profile}-panel`, longTitle.title);
      await chooseConversation(devicePage, longTitle.title);
      await capture(devicePage, testInfo, `${profile}-panel-long-title`);
      expect((await card.getByLabel("대화 내용", { exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(64);
      await chooseConversation(devicePage, current.title);
      await expect(card.getByText(saved.result.summary, { exact: true })).toBeAttached();
      const prompt = "작업을 언제 시작하면 좋을지 구체적인 계획을 설명해주세요. ".repeat(30);
      await card.getByLabel("질문", { exact: true }).fill(prompt);
      await capture(devicePage, testInfo, `${profile}-panel-long-answer-input`);
      await captureEvidence(devicePage, testInfo, `${profile}-panel`);
      await assertClear(panel.getByRole("button", { name: "대화 닫기", exact: true }));
      await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
      await expect(devicePage).toHaveURL(/\/chat$/);
      await expect(devicePage.getByRole("heading", { name: "BASE 대화", exact: true })).toBeVisible();
      await expect(card.getByLabel("질문", { exact: true })).toHaveValue(prompt);
      await capture(devicePage, testInfo, `${profile}-dedicated-long-answer-input`);
      await captureEvidence(devicePage, testInfo, `${profile}-dedicated`);
      await captureConversationList(devicePage, testInfo, `${profile}-dedicated`, longTitle.title);
      await chooseConversation(devicePage, empty.title);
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

async function captureConversationList(page: Page, testInfo: TestInfo, name: string, longTitle: string) {
  await showConversations(page);
  const list = page.locator("#agent-conversation-list");
  const open = list.getByRole("button", { name: `대화 열기: ${longTitle}`, exact: true });
  const remove = list.getByRole("button", { name: `대화 삭제: ${longTitle}`, exact: true });
  await open.scrollIntoViewIfNeeded();
  await assertClear(open);
  await assertClear(remove);
  const a = (await open.boundingBox())!;
  const b = (await remove.boundingBox())!;
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  expect(await open.evaluate((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight)).toBe(true);
  expect(await list.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach(`${name}-list-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-list.png`), scale: "css" });
  const search = list.getByRole("textbox", { name: "대화 검색", exact: true });
  await search.fill("찾을 수 없는 제목");
  await expect(list.getByText("검색한 대화가 없습니다.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-list-no-results.png`), scale: "css" });
  await search.fill("");
}

async function captureEvidence(page: Page, testInfo: TestInfo, name: string) {
  const card = page.locator("#agent-conversation");
  const metadata = card.getByRole("button", { name: "실행 정보 펼치기" });
  await metadata.click();
  await card.getByRole("button", { name: "참고 자료 1개" }).click();
  await metadata.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-metadata-sources.png`), scale: "css" });
  const before = card.getByRole("button", { name: "변경 전 전체 내용 확인" });
  await before.click();
  const approve = card.getByRole("button", { name: "확인하고 반영" });
  const reject = card.getByRole("button", { name: "변경 거절" });
  await approve.scrollIntoViewIfNeeded();
  await assertClear(approve);
  await assertClear(reject);
  const a = (await approve.boundingBox())!;
  const b = (await reject.boundingBox())!;
  expect(a.x + a.width <= b.x || a.y + a.height <= b.y).toBe(true);
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-reviewable-action.png`), scale: "css" });
}

function addEvidence(saved: ReturnType<typeof run>) {
  const noteId = randomUUID();
  saved.progress = { revision: 3, phase: "finalizing", draftText: "임시 답변", telemetry: { model: "gpt-6.1-sol", reasoningEffort: "high", startedAt: timestamp, finishedAt: "2026-10-18T01:00:02Z", elapsedMs: 2345, usageScope: "turn", usage: { inputTokens: 120, cachedInputTokens: 20, outputTokens: 30, reasoningOutputTokens: 10, totalTokens: 150 }, rateLimits: { observedAt: timestamp, windows: [{ id: "primary", usedPercent: 18, windowMinutes: 300, resetsAt: "2026-10-18T06:00:00Z" }] } } };
  saved.sources = [{ sourceId: `knowledge:${noteId}`, kind: "knowledge", id: noteId, title: "회의 정리 노트", url: `/knowledge?noteId=${noteId}`, excerpt: "다음 회의 전 검토할 근거와 긴 참고 내용을 확인합니다.", revision: "1" }];
  saved.actions = [{ id: randomUUID(), kind: "knowledge_update", status: "pending", payloadHash: "f".repeat(64), createdAt: timestamp, appliedAt: null, applicationResult: null, payload: { input: { kind: "knowledge_update", sourceId: `knowledge:${noteId}`, contentMarkdown: "승인 후 반영할 내용입니다.\n<script>window.unsafe=true</script>" }, preview: { operation: "replace", before: { title: "회의 정리 노트", content: "현재 저장된 전체 내용입니다." }, after: { title: "회의 정리 노트", content: "승인 후 반영할 내용입니다.\n<script>window.unsafe=true</script>" }, sourceUrl: `/knowledge?noteId=${noteId}` } } }];
  return saved;
}

test("streams safe drafts and actual metadata, then requires explicit approval for a full replacement", async ({ page }) => {
  const current = conversation();
  const queued = run(randomUUID(), current.id, "회의 노트를 확인해서 수정안을 만들어주세요.", "queued");
  const saved = addEvidence({ ...queued, status: "succeeded", result: { summary: "회의 노트를 확인해 변경 내용을 제안했습니다.", recommendations: [], safetyWarnings: [] } });
  const progress = { ...queued, status: "running", progress: { ...saved.progress!, revision: 2, phase: "drafting", draftText: "노트 내용을 확인하고 수정안을 작성하고 있습니다." } };
  let accepted = false;
  let completed = false;
  let sends = 0;
  let approvals = 0;
  let subscriptions = 0;
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true, nextCursor: null } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: accepted ? [completed ? saved : queued] : [], olderCursor: null } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, (route) => { sends++; accepted = true; return route.fulfill({ status: 202, json: { run: queued } }); });
  await page.route(`**/api/v1/agent/runs/${queued.id}/stream`, (route) => { subscriptions++; return route.fulfill({ contentType: "text/event-stream", body: `retry: 200\nevent: run\ndata: ${JSON.stringify({ run: completed ? saved : progress })}\n\n` }); });
  await page.route(`**/api/v1/agent/runs/${queued.id}`, (route) => route.fulfill({ json: { run: completed ? saved : progress } }));
  await page.route(`**/api/v1/agent/actions/${saved.actions[0].id}/approve`, (route) => {
    approvals++;
    expect(route.request().postDataJSON()).toEqual({ expectedHash: saved.actions[0].payloadHash });
    saved.actions[0] = { ...saved.actions[0], status: "applied", applicationResult: { id: saved.sources[0].id, url: saved.sources[0].url, title: "변경한 회의 노트" } };
    return route.fulfill({ json: { action: saved.actions[0] } });
  });
  await page.goto("/chat");
  const card = page.locator("#agent-conversation");
  await card.getByLabel("질문", { exact: true }).fill(queued.prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(card.getByText(progress.progress.draftText, { exact: true })).toBeVisible();
  await expect(card.getByText("작성 중인 답변 · 아직 완료되지 않았습니다.")).toBeVisible();
  expect(subscriptions).toBeGreaterThan(0);
  completed = true;
  await expect(card.getByText(saved.result!.summary, { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "실행 정보 펼치기" }).click();
  await expect(card.getByText("gpt-6.1-sol", { exact: true })).toBeVisible();
  await expect(card.getByText("추론 강도: high", { exact: true })).toBeVisible();
  await expect(card.getByText(/입력 120 · 출력 30 · 합계 150/)).toBeVisible();
  await expect(card.getByText(/300분 한도: 18% 사용/)).toBeVisible();
  await card.getByRole("button", { name: "참고 자료 1개" }).click();
  await expect(card.getByRole("link", { name: "회의 정리 노트", exact: true })).toHaveAttribute("href", saved.sources[0].url);
  await card.getByRole("button", { name: "변경 전 전체 내용 확인" }).click();
  await expect(card.getByText("현재 저장된 전체 내용입니다.", { exact: true })).toBeVisible();
  await expect(card.getByText("승인 후 반영할 내용입니다.\n<script>window.unsafe=true</script>", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { unsafe?: boolean }).unsafe)).toBeUndefined();
  expect(approvals).toBe(0);
  await card.getByRole("button", { name: "확인하고 반영" }).click();
  await expect(card.getByRole("link", { name: "변경한 회의 노트" })).toBeVisible();
  expect(approvals).toBe(1);
  expect(sends).toBe(1);
  await expect(card.getByRole("button", { name: "확인하고 반영" })).toHaveCount(0);
});

test("shows model default reasoning strength in dedicated and overlay chats at desktop and Fold sizes", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Explicit desktop and Fold contexts avoid duplicate checks");
  test.setTimeout(90_000);
  for (const [profile, options] of [
    ["desktop", { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }],
    ["fold-cover", { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } }],
    ["fold-main", { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } }],
  ] as const) {
    const context = await browser.newContext({ ...options, baseURL: testInfo.project.use.baseURL, storageState: await page.context().storageState(), serviceWorkers: "block" });
    try {
      const devicePage = await context.newPage();
      const current = conversation();
      const saved = addEvidence(run(randomUUID(), current.id, "오늘 할 일을 정리해 주세요.", "succeeded"));
      saved.result = { summary: "가장 중요한 일부터 작은 단계로 나누어 시작하세요.", recommendations: [], safetyWarnings: [] };
      saved.actions = []; saved.sources = [];
      saved.progress!.telemetry.reasoningEffort = null;
      saved.progress!.telemetry.defaultReasoningEffort = "medium";
      await devicePage.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
      await devicePage.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [saved] } }));
      for (const surface of ["overlay", "dedicated"] as const) {
        await devicePage.goto(surface === "overlay" ? "/today" : "/chat");
        if (surface === "overlay") await openPanel(devicePage);
        expect(await devicePage.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(options.viewport);
        const metadata = devicePage.locator("#agent-conversation").getByRole("button", { name: "실행 정보 펼치기" });
        await metadata.scrollIntoViewIfNeeded();
        await expect(metadata.getByText("추론 강도: medium (모델 기본값)", { exact: true })).toBeVisible();
        // A label can be visible while clipped by a fixed-height trigger.
        expect(await metadata.evaluate((element) => {
          const outer = element.getBoundingClientRect();
          return Array.from(element.children).every((child) => {
            const box = child.getBoundingClientRect();
            return box.left >= outer.left && box.right <= outer.right + 1 && box.top >= outer.top && box.bottom <= outer.bottom + 1;
          });
        })).toBe(true);
        await assertClear(metadata);
        await devicePage.screenshot({ path: testInfo.outputPath(`reasoning-${profile}-${surface}.png`), scale: "css" });
        await testInfo.attach(`${profile}-${surface}-viewport`, { body: JSON.stringify(options.viewport), contentType: "application/json" });
      }
    } finally { await context.close(); }
  }
});

test("loads older messages and conversation pages, restores a scoped draft after reload", async ({ page }) => {
  const current = conversation();
  const olderConversation = { ...conversation(), title: "이전 페이지의 대화" };
  const history = Array.from({ length: 25 }, (_, index) => run(randomUUID(), current.id, `이전 질문 ${index + 1}`, "cancelled"));
  const oldest = run(randomUUID(), current.id, "가장 오래된 질문", "cancelled");
  await page.route("**/api/v1/agent/conversations*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/v1/agent/conversations") return route.fallback();
    return route.fulfill({ json: { conversations: url.searchParams.has("cursor") ? [olderConversation] : [current], enabled: true, nextCursor: url.searchParams.has("cursor") ? null : "next-page" } });
  });
  await page.route(`**/api/v1/agent/conversations/${current.id}*`, (route) => route.fulfill({ json: { conversation: current, runs: new URL(route.request().url()).searchParams.has("before") ? [oldest, history[0]] : history, olderCursor: new URL(route.request().url()).searchParams.has("before") ? null : "older-page" } }));
  await page.route(`**/api/v1/agent/conversations/${olderConversation.id}`, (route) => route.fulfill({ json: { conversation: olderConversation, runs: [], olderCursor: null } }));
  await page.goto("/chat");
  const card = page.locator("#agent-conversation");
  await card.getByLabel("질문", { exact: true }).fill("질문 수와 무관하게 이어서 작성합니다.");
  await expect(card.getByRole("button", { name: "질문 보내기" })).toBeEnabled();
  await card.getByRole("button", { name: "이전 대화 더 보기" }).click();
  await expect(card.getByText("가장 오래된 질문", { exact: true })).toBeAttached();
  await expect(card.getByText("이전 질문 1", { exact: true })).toHaveCount(1);
  await showConversations(page);
  await card.getByRole("button", { name: "대화 목록 더 보기" }).click();
  await chooseConversation(page, olderConversation.title);
  await card.getByLabel("질문", { exact: true }).fill("새로고침 후에도 남을 초안");
  await page.reload();
  await expect(card.getByTestId("conversation-title")).toContainText(olderConversation.title);
  await expect(card.getByLabel("질문", { exact: true })).toHaveValue("새로고침 후에도 남을 초안");
});

test("manages conversation deletion from the list with confirmation, retry and persisted selection", async ({ page }, testInfo) => {
  const first = { ...conversation(), title: "삭제할 일정 대화" };
  const second = { ...conversation(), title: "보관할 공부 대화" };
  let rows = [first, second];
  let deleteRequests = 0;
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: rows, enabled: true } }));
  for (const current of rows) await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => {
    if (route.request().method() === "DELETE") {
      deleteRequests++;
      if (deleteRequests === 1) return route.fulfill({ status: 409, json: { error: "AGENT_CONVERSATION_BUSY", message: "답변을 취소하거나 완료된 후 대화를 삭제해주세요." } });
      rows = rows.filter((item) => item.id !== current.id);
      return route.fulfill({ json: { deleted: true, id: current.id } });
    }
    return route.fulfill({ json: { conversation: current, runs: [] } });
  });
  await page.goto("/today");
  const panel = await openPanel(page);
  await panel.getByLabel("질문", { exact: true }).fill("첫 대화의 초안");
  await chooseConversation(page, second.title);
  await panel.getByLabel("질문", { exact: true }).fill("보존할 초안");
  await chooseConversation(page, first.title);
  await showConversations(page);
  const remove = panel.getByRole("button", { name: `대화 삭제: ${first.title}`, exact: true });
  await remove.click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText(first.title);
  await confirmation.getByRole("button", { name: "취소", exact: true }).click();
  await expect(remove).toBeFocused();
  expect(deleteRequests).toBe(0);
  await remove.click();
  await confirmation.getByRole("button", { name: "대화 삭제", exact: true }).click();
  await expect(confirmation.getByRole("alert")).toHaveText("답변을 취소하거나 완료된 후 대화를 삭제해주세요.");
  await expect(page.locator("#agent-conversation-list").getByRole("button", { name: `대화 열기: ${first.title}`, exact: true, includeHidden: true })).toBeAttached();
  await page.screenshot({ path: testInfo.outputPath("conversation-delete-failure-confirmation.png"), scale: "css" });
  await confirmation.getByRole("button", { name: "대화 삭제", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(panel.getByRole("button", { name: `대화 열기: ${first.title}`, exact: true })).toHaveCount(0);
  await expect(panel.getByRole("textbox", { name: "대화 검색", exact: true })).toBeFocused();
  await chooseConversation(page, second.title);
  await expect(panel.getByLabel("질문", { exact: true })).toHaveValue("보존할 초안");
  await panel.getByRole("link", { name: "전체 화면으로 열기", exact: true }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await page.reload();
  const card = page.locator("#agent-conversation");
  await expect(card.getByTestId("conversation-title")).toHaveText(second.title);
  await expect(card.getByLabel("질문", { exact: true })).toHaveValue("보존할 초안");
  await showConversations(page);
  await card.getByRole("button", { name: `대화 삭제: ${second.title}`, exact: true }).click();
  await confirmation.getByRole("button", { name: "대화 삭제", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(card.getByText("저장된 대화가 없습니다. 새 대화를 시작해보세요.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("conversation-deleted-empty-list.png"), scale: "css" });
  expect(deleteRequests).toBe(3);
});

test("submits overlay questions with Meta and Control Enter while preserving newline and IME input", async ({ page }) => {
  const current = conversation();
  const sends: string[] = [];
  const runs: ReturnType<typeof run>[] = [];
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, (route) => {
    const prompt = route.request().postDataJSON().prompt;
    sends.push(prompt);
    const saved = run(randomUUID(), current.id, prompt, "succeeded");
    saved.result = { summary: "답변 완료", recommendations: [], safetyWarnings: [] };
    runs.push(saved);
    return route.fulfill({ status: 202, json: { run: saved } });
  });
  await page.goto("/today");
  const panel = await openPanel(page);
  const input = panel.getByLabel("질문", { exact: true });
  await input.fill("첫 줄");
  await input.press("Enter");
  await expect(input).toHaveValue("첫 줄\n");
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", metaKey: true, isComposing: true });
  expect(sends).toHaveLength(0);
  await input.fill("메타 키로 전송");
  await input.press("Meta+Enter");
  await expect(input).toHaveValue("");
  expect(sends).toEqual(["메타 키로 전송"]);
  await input.fill("컨트롤 키로 전송");
  await input.press("Control+Enter");
  await expect(input).toHaveValue("");
  await input.press("Control+Enter");
  expect(sends).toEqual(["메타 키로 전송", "컨트롤 키로 전송"]);
});

test("switches history layout on both sides of the actual conversation container breakpoint", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop split-window widths; Fold profiles have separate coverage");
  const current = conversation();
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [] } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/chat");
  const card = page.locator("#agent-conversation");
  await expect(card.getByLabel("질문", { exact: true })).toBeVisible();
  const initialWidth = (await card.boundingBox())!.width;
  for (const targetWidth of [767, 769]) {
    const viewport = { width: Math.round(1440 - initialWidth + targetWidth), height: 900 };
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(viewport);
    const actualWidth = (await card.boundingBox())!.width;
    expect(Math.abs(actualWidth - targetWidth)).toBeLessThanOrEqual(1);
    const search = card.getByRole("textbox", { name: "대화 검색", exact: true });
    const toggle = card.getByRole("button", { name: "대화 목록", exact: true });
    if (targetWidth < 768) {
      await expect(search).toBeHidden();
      await assertClear(toggle);
    } else {
      await expect(toggle).toBeHidden();
      await assertClear(search);
    }
    await capture(page, testInfo, `container-${targetWidth}-empty`);
    await showConversations(page);
    await assertClear(card.getByRole("button", { name: `대화 삭제: ${current.title}`, exact: true }));
    await page.screenshot({ path: testInfo.outputPath(`conversation-container-${targetWidth}-list.png`), scale: "css" });
    await chooseConversation(page, current.title);
  }
});
