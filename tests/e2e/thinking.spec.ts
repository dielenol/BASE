import { randomUUID } from "node:crypto";
import { devices, expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { ThinkingApplicationResult, ThinkingContext, ThinkingContextSelection, ThinkingProposalPayload } from "../../packages/db-schema/src/thinking-types";

test.use({ serviceWorkers: "block" });

const origin = (page: Page) => new URL(page.url()).origin;
const projectApi = (projectId: string) => `/api/v1/projects/${projectId}`;
const thinkingApi = (projectId: string) => `${projectApi(projectId)}/thinking`;
const thinkingPage = (projectId: string, thoughtId?: string) => `/projects/${projectId}/thinking${thoughtId ? `?thought=${thoughtId}` : ""}`;
const named = (label: string) => ({ name: label, exact: true });
const paragraph = (content: string) => ({ type: "paragraph", content });
const detail = (page: Page, title: string) => page.getByRole("article", named(title));
const sourceText = (container: Locator) => container.getByLabel("실제로 AI에 전달되는 원문 텍스트", { exact: true });

async function createProject(page: Page, name: string) {
  const response = await page.request.post("/api/v1/projects", { data: { name, color: "#2563eb", reviewIntervalDays: 7 } });
  expect(response.status()).toBe(201);
  return (await response.json()).project as { id: string; name: string };
}

async function seedThought(page: Page, projectId: string, title: string, content: string[], kind = "note") {
  const response = await page.request.post(thinkingApi(projectId), {
    headers: { origin: origin(page) },
    data: { title, kind, body: { version: 1, blocks: content.map(paragraph) } },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).thought as { id: string; revision: string };
}

async function removeFixtures(page: Page, projectIds: string[], documentIds: string[]) {
  for (const id of documentIds) await page.request.delete(`/api/v1/knowledge/documents/${id}`).catch(() => undefined);
  for (const id of projectIds) await page.request.delete(projectApi(id)).catch(() => undefined);
}

function onlyDesktopProject(testInfo: TestInfo) {
  test.skip(testInfo.project.name !== "desktop-chromium", "This spec covers desktop and both Galaxy Fold profiles without duplicating the slab-phone run.");
}

test("shares one edited original across projects and records a relationship and a separate user decision", async ({ page }, testInfo) => {
  onlyDesktopProject(testInfo);
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const stamp = randomUUID().slice(0, 8);
  const first = await createProject(page, `실험 연구 ${stamp}`);
  const second = await createProject(page, `실험 운영 ${stamp}`);
  const title = `작은 실험부터 시작 ${stamp}`;
  const evidenceTitle = `실험 관찰 근거 ${stamp}`;
  const lead = "기준값을 기록하고 작은 실험을 시작한다.";
  const ending = "실패 기준과 다음 회차 검토 일정을 확인한다.";
  const documentIds: string[] = [];
  try {
    await page.goto(`/projects/${first.id}`);
    await page.getByRole("link", named("생각 공간")).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${first.id}/thinking$`), { timeout: 30_000 });
    await expect(page.getByRole("heading", named("아직 연결된 생각이 없습니다"))).toBeVisible({ timeout: 15_000 });
    await capture(page, testInfo, "thinking-desktop-empty");
    await page.getByRole("button", named("새 생각")).click();
    const create = page.getByRole("dialog", named("새 생각"));
    await create.getByRole("textbox", named("제목")).fill(title);
    await create.getByLabel("종류", { exact: true }).click();
    await page.getByRole("option", named("결정")).click();
    const created = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === thinkingApi(first.id));
    await create.getByRole("button", named("만들고 편집")).click();
    const createdResponse = await created;
    expect(createdResponse.status()).toBe(201);
    const { thought } = await createdResponse.json() as { thought: { id: string } };
    documentIds.push(thought.id);

    const editor = page.getByRole("textbox", named("문서 본문"));
    await editor.fill(lead);
    await editor.press("End");
    await editor.press("Enter");
    await page.keyboard.insertText(ending);
    await capture(page, testInfo, "thinking-desktop-editing");
    await detail(page, title).getByRole("button", named("편집 완료")).click();
    await expect(detail(page, title).getByRole("button", named("원문 편집"))).toBeVisible();
    await page.goto(thinkingPage(first.id, thought.id));
    const source = detail(page, title).getByLabel("생각 원문", { exact: true });
    await expect(source.getByText(lead, { exact: true })).toBeVisible();
    await expect(source.getByText(ending, { exact: true })).toBeVisible();

    await page.goto(thinkingPage(second.id));
    await page.getByRole("button", named("기존 생각 연결")).click();
    const connect = page.getByRole("dialog", named("기존 생각 연결"));
    await connect.getByRole("textbox", named("원문 검색")).fill(title);
    const candidates = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === `${thinkingApi(second.id)}/candidates` && url.searchParams.get("q") === title;
    });
    await connect.getByRole("button", named("검색")).click();
    expect((await candidates).ok()).toBe(true);
    await connect.getByLabel("연결할 원문", { exact: true }).click();
    await page.getByRole("option").filter({ hasText: title }).click();
    await connect.getByRole("button", named("이 프로젝트에 연결")).click();
    const secondDetail = detail(page, title);
    await expect(secondDetail.getByText("공유 원본", { exact: true })).toBeVisible();
    await expect(secondDetail.getByLabel("생각 원문").getByText(ending, { exact: true })).toBeVisible();
    await secondDetail.getByRole("tab", { name: /^연결/ }).click();
    await expect(secondDetail.getByRole("link", named(first.name))).toHaveAttribute("href", thinkingPage(first.id, thought.id));
    await secondDetail.getByRole("button", named("연결 해제")).click();
    const unlink = page.getByRole("alertdialog", named("이 프로젝트에서 연결을 해제할까요?"));
    await unlink.getByRole("button", named("연결 해제")).click();
    await expect(page.getByRole("heading", named("아직 연결된 생각이 없습니다"))).toBeVisible();
    expect((await page.request.get(`${thinkingApi(second.id)}/thoughts/${thought.id}`)).status()).toBe(404);

    const evidence = await seedThought(page, first.id, evidenceTitle, ["실험 대상자 관찰 기록"], "evidence");
    documentIds.push(evidence.id);
    await page.goto(thinkingPage(first.id, thought.id));
    const original = detail(page, title);
    await expect(original.getByLabel("생각 원문").getByText(ending, { exact: true })).toBeVisible();
    await expect(original.getByText("공유 원본", { exact: true })).toHaveCount(0);
    await original.getByRole("tab", { name: /^연결/ }).click();
    await original.getByRole("button", named("관계 추가")).click();
    const relation = page.getByRole("dialog", named("생각 사이의 관계 추가"));
    await relation.getByLabel("연결할 생각", { exact: true }).click();
    await page.getByRole("option", named(evidenceTitle)).click();
    await relation.getByRole("button", named("연결")).click();
    await expect(original.getByRole("button", { name: new RegExp(`이 생각에서.*${evidenceTitle}`) })).toBeVisible();
    await original.getByRole("tab", named("원문")).click();
    await expect(original.getByText(/미확정/)).toBeVisible();
    await original.getByRole("button", named("사용자 결정 확정")).click();
    await page.getByRole("alertdialog", named("이 원문을 사용자 결정으로 확정할까요?")).getByRole("button", named("결정 확정")).click();
    await expect(original.getByText("현재 원문이 결정으로 확정되었습니다.", { exact: true })).toBeVisible();
    await original.getByRole("tab", named("이력")).click();
    await expect(original.getByRole("region", named("변경 이력")).getByText("사용자 결정 확정", { exact: true })).toBeVisible();
    await original.getByRole("tab", named("원문")).click();
    await original.getByRole("button", named("원문 편집")).click();
    await page.getByRole("textbox", named("문서 본문")).fill("확정 이후 새롭게 검토한 내용입니다.");
    await original.getByRole("button", named("편집 완료")).click();
    await expect(original.getByText("확정 후 원문이 바뀌었습니다. 다시 확인해주세요.")).toBeVisible();
    await original.getByRole("tab", named("이력")).click();
    await original.getByRole("button", named("확정 당시 기록 보기")).click();
    const confirmedBody = original.getByRole("region", named("확정 당시 본문"));
    await expect(confirmedBody.getByText(lead, { exact: true })).toBeVisible();
    await expect(confirmedBody.getByText(ending, { exact: true })).toBeVisible();
    await expect(confirmedBody).not.toContainText("확정 이후 새롭게 검토한 내용입니다.");
    await capture(page, testInfo, "thinking-desktop-decision-history");
  } finally {
    await removeFixtures(page, [first.id, second.id], documentIds);
  }
});

const agentApi = "/api/v1/agent/conversations";
const timestamp = "2026-11-05T03:00:00Z";

async function mockThinkingConversation(page: Page, projectId: string, proposalId?: string) {
  const conversation = { id: randomUUID(), title: "실험 검토", createdAt: timestamp, updatedAt: timestamp };
  const turns: Array<{ requestId: string; prompt: string; thinkingSelection: ThinkingContextSelection[] }> = [];
  let runs: object[] = [];
  await page.route((url) => url.pathname === agentApi && url.searchParams.get("thinkingProjectId") === projectId, (route) =>
    route.fulfill({ json: { conversations: [conversation], enabled: true } }));
  await page.route((url) => url.pathname === `${agentApi}/${conversation.id}` && url.searchParams.get("thinkingProjectId") === projectId, (route) =>
    route.fulfill({ json: { conversation, runs } }));
  await page.route(`**${agentApi}/${conversation.id}/turns`, async (route) => {
    const turn = route.request().postDataJSON() as typeof turns[number];
    turns.push(turn);
    const run = {
      id: randomUUID(), conversationId: conversation.id, kind: "chat_turn", status: "succeeded",
      generation: 1, prompt: turn.prompt, createdAt: timestamp, updatedAt: timestamp,
      startedAt: null, progress: null, sources: [], actions: [], context: { tasks: [] },
      result: { summary: "두 가지 생각과 관계를 제안합니다.", recommendations: [], safetyWarnings: [], thinkingProposalId: proposalId },
    };
    runs = [...runs, run];
    await route.fulfill({ status: 202, json: { run } });
  });
  return turns;
}

async function openAi(page: Page, projectId: string, article: Locator, mode: "full" | "excerpt") {
  const response = page.waitForResponse((candidate) => candidate.request().method() === "POST" && new URL(candidate.url()).pathname === `${thinkingApi(projectId)}/context`);
  await article.getByRole("button", named("BASE AI와 생각하기")).click();
  const sheet = page.getByRole("dialog", named("BASE AI와 생각하기"));
  const resolved = await response;
  expect(resolved.ok()).toBe(true);
  const { context } = await resolved.json() as { context: ThinkingContext };
  expect(context.sources).toHaveLength(1);
  expect(context.sources[0].mode).toBe(mode);
  await expect(sourceText(sheet)).toBeVisible();
  return { sheet, context };
}

test("sends only the verified excerpt and retries the same proposal selection after an interrupted response", async ({ page }, testInfo) => {
  onlyDesktopProject(testInfo);
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/projects");
  const project = await createProject(page, `AI 실험 리뷰 ${randomUUID().slice(0, 8)}`);
  const title = "시장 반응을 관찰하는 방법";
  const first = "선택한 단락은 관찰 횟수와 기준을 정한다.";
  const second = "두 번째 단락에는 별도의 자료가 있다.";
  const thought = await seedThought(page, project.id, title, [first, second]);
  const proposalId = randomUUID();
  const api = thinkingApi(project.id);
  const endpoint = `${api}/proposals/${proposalId}`;
  const applyRequests: Array<{ requestId: string; thoughtKeys: string[]; relationKeys: string[] }> = [];
  const proposalPayload: ThinkingProposalPayload = {
    thoughts: [
      { key: "decision", kind: "decision", title: "관찰 기준을 먼저 결정", summary: "미확정", content: "기준값을 검토한다." },
      { key: "extra", kind: "note", title: "별도 선택 메모", summary: "", content: "추가 기록" },
    ],
    relations: [{ key: "rel-1", from: thought.id, to: "decision", kind: "supports" }],
  };
  const decisionId = randomUUID();
  const result: ThinkingApplicationResult = { thoughtIds: [decisionId], relationIds: [randomUUID()], thoughtMap: { decision: decisionId } };
  let saved = false;
  try {
    const turns = await mockThinkingConversation(page, project.id, proposalId);
    await page.route((url) => url.pathname === `${api}/proposals`, (route) => route.fulfill({ json: {
      proposals: saved ? [{ id: proposalId, status: "applied", createdAt: timestamp, thoughtCount: 2, relationCount: 1 }] : [],
      hasMore: false,
    } }));
    await page.goto(thinkingPage(project.id, thought.id));
    const article = detail(page, title);
    await article.getByRole("tab", named("전체 원문")).click();
    const full = await openAi(page, project.id, article, "full");
    await expect(sourceText(full.sheet)).toContainText(first);
    await expect(sourceText(full.sheet)).toContainText(second);
    await full.sheet.getByRole("button", named("원문으로 돌아가기")).click();
    await expect(full.sheet).toBeHidden();
    await article.getByRole("tab", named("선택 단락")).click();
    await article.getByLabel("원문 단락", { exact: true }).click();
    await page.getByRole("option", { name: new RegExp(second) }).click();
    const excerpt = await openAi(page, project.id, article, "excerpt");
    const { sheet, context } = excerpt;
    await expect(sourceText(sheet)).toHaveText(second);
    await expect(sourceText(sheet)).not.toContainText(first);
    const runId = randomUUID();
    await page.route(`**${endpoint}`, (route) => route.fulfill({ json: { proposal: {
      id: proposalId, projectId: project.id, runId, status: saved ? "applied" : "pending", createdAt: timestamp,
      context, payload: proposalPayload, application: saved ? result : null,
    } } }));
    await page.route(`**${endpoint}/apply`, async (route) => {
      applyRequests.push(route.request().postDataJSON());
      if (applyRequests.length === 1) return route.abort("failed");
      saved = true;
      await route.fulfill({ json: { result } });
    });
    await sheet.getByRole("textbox", named("질문")).fill("관찰을 어디서 시작할까요?");
    await sheet.getByRole("button", named("질문 보내기")).click();
    await expect(sheet.getByText("두 가지 생각과 관계를 제안합니다.", { exact: true })).toBeVisible();
    expect(turns).toHaveLength(1);
    expect(turns[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(turns[0].thinkingSelection).toEqual([{ thoughtId: thought.id, revision: thought.revision, mode: "excerpt", excerpt: second }]);
    await sheet.getByRole("button", named("AI 제안 검토")).click();
    const review = sheet.getByRole("region", named("저장할 AI 제안"));
    await review.getByRole("checkbox", { name: /별도 선택 메모/ }).click();
    await review.getByRole("button", named("선택한 제안 2개 저장")).click();
    await expect(review.getByRole("alert")).toBeVisible();
    await expect(review.getByRole("checkbox", { name: /별도 선택 메모/ })).not.toBeChecked();
    await review.getByRole("button", named("같은 선택으로 저장 다시 확인")).click();
    const receipt = sheet.getByRole("region", named("제안 저장 결과"));
    await expect(receipt.getByRole("status")).toHaveText("생각 1개 · 관계 1개 저장됨");
    await expect(receipt.getByRole("button", { name: /관찰 기준을 먼저 결정.*미확정 결정 보기/ })).toBeVisible();
    await receipt.scrollIntoViewIfNeeded();
    await capture(page, testInfo, "thinking-desktop-ai-receipt");
    expect(applyRequests).toHaveLength(2);
    expect(applyRequests[0]).toMatchObject({ thoughtKeys: ["decision"], relationKeys: ["rel-1"] });
    expect(applyRequests[1]).toEqual(applyRequests[0]);
    await sheet.getByRole("tab", named("이전 제안")).click();
    await sheet.getByRole("button", { name: /생각 2개 · 관계 1개/ }).click();
    await expect(sheet.getByRole("tabpanel", named("이전 제안")).getByRole("region", named("제안 저장 결과"))).toBeVisible();
    const persisted = await page.request.get(`${api}/thoughts/${thought.id}`);
    expect((await persisted.json()).fullText).toContain(first);
  } finally {
    await removeFixtures(page, [project.id], [thought.id]);
  }
});

async function assertContained(target: Locator, within?: Locator) {
  await expect(target).toBeVisible();
  const bounds = await target.boundingBox();
  const outer = within ? await within.boundingBox() : { x: 0, width: target.page().viewportSize()!.width };
  expect(bounds).not.toBeNull();
  expect(outer).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(outer!.x - 1);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 1);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
  await testInfo.attach(`${name}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), scale: "css", animations: "disabled" });
}

async function assertAboveMobileNav(target: Locator) {
  await expect(target).toBeVisible();
  await target.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }));
  const navigation = target.page().getByRole("navigation", named("모바일 주 내비게이션"));
  await expect(navigation).toBeVisible();
  await expect.poll(async () => {
    const bounds = await target.boundingBox();
    const nav = await navigation.boundingBox();
    return Boolean(bounds && nav && bounds.y >= 0 && bounds.y + bounds.height <= nav.y + 1);
  }).toBe(true);
}

test("keeps thinking list, long original, and AI controls inside measured desktop and Galaxy Fold viewports", async ({ page, browser }, testInfo) => {
  onlyDesktopProject(testInfo);
  test.setTimeout(90_000);
  await page.goto("/projects");
  const project = await createProject(page, `관찰 기록을 모으는 프로젝트 ${randomUUID().slice(0, 8)}`);
  const title = "제목이 길어도 읽을 수 있는 실험 가설과 사용자 관찰 기준에 관한 생각 원문";
  const first = "문서 전체와 AI에 전송할 단락의 범위를 따로 확인할 수 있습니다.";
  const thought = await seedThought(page, project.id, title, [first, "줄바꿈없는긴원문".repeat(35)]);
  const linked = await seedThought(page, project.id, "실험에서 먼저 확인할 질문", ["질문에 필요한 근거 기록"], "question");
  try {
    const relation = await page.request.post(`${thinkingApi(project.id)}/relations`, {
      headers: { origin: origin(page) }, data: { fromThoughtId: thought.id, toThoughtId: linked.id, kind: "questions" },
    });
    expect(relation.ok()).toBe(true);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop", options: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
      { name: "split", options: { ...devices["Desktop Chrome"], viewport: { width: 720, height: 900 } } },
      { name: "fold-cover", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } } },
      { name: "fold-main", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } } },
    ];
    for (const { name, options } of profiles) {
      const context = await browser.newContext({ ...options, baseURL: testInfo.project.use.baseURL, storageState, serviceWorkers: "block" });
      try {
        const device = await context.newPage();
        await device.goto(thinkingPage(project.id));
        expect(await device.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(options.viewport);
        const fold = name.startsWith("fold");
        const explorer = device.getByRole("region", named("생각의 관계"));
        await expect(explorer.getByRole("button", { name: new RegExp(title) })).toBeVisible();
        await explorer.getByRole("button", { name: /실험에서 먼저 확인할 질문/ }).click();
        const preview = device.getByRole("region", named("선택한 생각"));
        const openOriginal = preview.getByRole("button", named("원문 열기"));
        const nearby = preview.getByRole("button", named("이 생각 주변 보기"));
        await assertContained(explorer);
        await assertContained(preview);
        await assertContained(openOriginal, preview);
        await assertContained(nearby, preview);
        if (fold) await assertAboveMobileNav(openOriginal);
        await capture(device, testInfo, `thinking-${name}-explorer`);
        const labelLines = await openOriginal.evaluate((button) => {
          const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          let label = walker.nextNode();
          while (label && label.textContent?.trim() !== "원문 열기") label = walker.nextNode();
          if (!label) return 0;
          const range = document.createRange();
          range.selectNodeContents(label);
          return Array.from(range.getClientRects()).filter((line) => line.width > 0).length;
        });
        expect(labelLines).toBe(1);
        await device.getByRole("tab", named("목록")).click();
        const index = device.getByRole("region", named("생각 목록"));
        const item = index.getByRole("button", { name: new RegExp(title) });
        await assertContained(item, index);
        if (name === "fold-cover") await capture(device, testInfo, "thinking-fold-cover-list");
        await item.click();
        const article = detail(device, title);
        await assertContained(article.getByRole("heading", named(title)), article);
        await assertContained(article.getByRole("button", named("원문 편집")), article);
        await expect(article.getByLabel("생각 원문").getByText(first, { exact: true })).toBeVisible();
        const titleBox = await article.getByRole("heading", named(title)).boundingBox();
        const editBox = await article.getByRole("button", named("원문 편집")).boundingBox();
        expect(titleBox!.x + titleBox!.width <= editBox!.x + 1 || titleBox!.y + titleBox!.height <= editBox!.y + 1).toBe(true);
        if (await index.isVisible()) {
          const indexBox = await index.boundingBox();
          const articleBox = await article.boundingBox();
          expect(indexBox!.x + indexBox!.width).toBeLessThanOrEqual(articleBox!.x + 1);
        }
        await capture(device, testInfo, `thinking-${name}-original`);
        if (name === "fold-cover") {
          await article.getByRole("button", named("원문 편집")).click();
          const editor = article.getByRole("textbox", named("문서 본문"));
          await assertContained(editor, article);
          const finish = article.getByRole("button", named("편집 완료"));
          await assertAboveMobileNav(finish);
          await capture(device, testInfo, "thinking-fold-cover-editing");
          await finish.click();
        }
        if (fold) {
          await article.getByRole("tab", { name: /^연결/ }).click();
          await expect(article.getByRole("region", named("생각 사이의 관계")).getByText("실험에서 먼저 확인할 질문")).toBeVisible();
          await assertAboveMobileNav(article.getByRole("button", named("원본을 휴지통으로")));
          await capture(device, testInfo, `thinking-${name}-connections`);
          await article.getByRole("tab", named("이력")).click();
          await expect(article.getByRole("region", named("변경 이력"))).toBeVisible();
          await assertAboveMobileNav(article.getByRole("region", named("AI 제안의 출처")));
          await capture(device, testInfo, `thinking-${name}-history`);
          await article.getByRole("tab", named("원문")).click();
          await mockThinkingConversation(device, project.id);
          const { sheet } = await openAi(device, project.id, article, "full");
          const send = sheet.getByRole("button", named("질문 보내기"));
          await send.scrollIntoViewIfNeeded();
          await assertContained(send, sheet);
          const input = sheet.getByRole("textbox", named("질문"));
          await assertContained(input, sheet);
          await expect.poll(() => input.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          })).toBe(true);
          await expect.poll(() => send.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth;
          })).toBe(true);
          await capture(device, testInfo, `thinking-${name}-ai-preview`);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await removeFixtures(page, [project.id], [thought.id, linked.id]);
  }
});
