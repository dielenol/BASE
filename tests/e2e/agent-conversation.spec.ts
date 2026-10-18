import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });
const viewports = [{ name: "desktop", width: 1280, height: 900 }, { name: "fold-cover", width: 344, height: 882 }, { name: "fold-main", width: 690, height: 829 }];
async function assertClear(target: Locator) {
  await expect(target).toBeVisible();
  await expect.poll(() => target.evaluate((element) => {
    const errors: string[] = [];
    for (const rect of Array.from(element.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0 || rect.left < 12 || rect.top < 12 || rect.right > innerWidth - 12 || rect.bottom > innerHeight - 12) { errors.push("outside viewport safe area"); continue; }
      const inset = Math.min(3, rect.width / 4, rect.height / 4);
      const points = [[rect.left + inset, rect.top + rect.height / 2], [rect.right - inset, rect.top + rect.height / 2], [rect.left + rect.width / 2, rect.top + inset], [rect.left + rect.width / 2, rect.bottom - inset]];
      for (const x of [0.25, 0.5, 0.75]) for (const y of [0.25, 0.5, 0.75]) points.push([rect.left + rect.width * x, rect.top + rect.height * y]);
      for (const [x, y] of points) { const hit = document.elementFromPoint(x, y); if (!hit || !element.contains(hit)) errors.push("fixed UI obscures evidence target"); }
    }
    return errors;
  })).toEqual([]);
}
async function capture(page: Page, testInfo: TestInfo, name: string, target: Locator, controls: Locator[] = []) {
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
    if (name === "long-answer-input") {
      await page.screenshot({ path: testInfo.outputPath(`conversation-long-answer-overview-${viewport.name}.png`), fullPage: true });
    }
    await target.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    await assertClear(target);
    for (const control of controls) await assertClear(control);
    await page.screenshot({ path: testInfo.outputPath(`conversation-${name}-${viewport.name}.png`), fullPage: false });
  }
}
const timestamp = "2026-10-18T01:00:00Z";
function conversation() { return { id: randomUUID(), title: "오늘 일정 이야기", createdAt: timestamp, updatedAt: timestamp }; }
function run(id: string, conversationId: string, prompt: string, status = "running") {
  return { id, conversationId, kind: "chat_turn", prompt, status, createdAt: timestamp, context: { timeZone: "Asia/Seoul", asOf: timestamp, tasks: [] as Array<{ id: string; title: string; url: string }> }, result: null as null | { summary: string; recommendations: Array<{ taskId: string; reason: string }>; safetyWarnings: string[] } };
}

test("creates an empty conversation, sends once, cancels and restores the saved conversation", async ({ page }, testInfo) => {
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
  await page.goto("/today");
  const card = page.locator("#agent-conversation");
  await expect(card.getByText("아직 대화가 없습니다.", { exact: false })).toBeVisible();
  await card.getByRole("button", { name: "새 대화", exact: true }).click();
  await expect(card.getByText("이 대화의 첫 질문을 남겨보세요.")).toBeVisible();
  await capture(page, testInfo, "empty", card);
  const prompt = "오늘 일정 사이에 중요한 할 일을 어떻게 나누면 좋을까요?";
  await card.getByLabel("질문", { exact: true }).fill(prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(card.getByLabel("질문", { exact: true })).toHaveValue("");
  expect(sends).toBe(1);
  await expect(card.getByText(prompt, { exact: true })).toBeVisible();
  const cancel = card.getByRole("button", { name: "답변 취소" });
  await capture(page, testInfo, "running-cancel", cancel.locator(".."), [cancel]);
  await cancel.click();
  await expect(card.getByText("취소됨", { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByText(prompt, { exact: true })).toBeVisible();
  await expect(card.getByText("취소됨", { exact: true })).toBeVisible();
  await expect(card.getByLabel("질문", { exact: true })).toBeEnabled();
});

test("restores long answers and links while preserving an unaccepted follow-up for retry", async ({ page }, testInfo) => {
  const current = conversation();
  const taskId = randomUUID();
  const saved = run(randomUUID(), current.id, "다음 주까지 해야 할 작업의 순서를 이유와 함께 알려주세요. ".repeat(8), "succeeded");
  saved.context.tasks = [{ id: taskId, title: "원본에서 자세히 확인할 긴 작업 제목과 검토할 내용", url: `/tasks?taskId=${taskId}` }];
  saved.result = { summary: "먼저 마감이 가까운 작업을 확인하고, 남은 시간과 집중력을 고려해 작은 단계로 나누세요. ".repeat(10), recommendations: [{ taskId, reason: "오늘의 일정과 연결된 우선 작업입니다. ".repeat(5) }], safetyWarnings: [] };
  const requests: Array<{ requestId: string; prompt: string }> = [];
  await page.route("**/api/v1/agent/conversations", (route) => route.fulfill({ json: { conversations: [current], enabled: true } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}`, (route) => route.fulfill({ json: { conversation: current, runs: [saved] } }));
  await page.route(`**/api/v1/agent/conversations/${current.id}/turns`, async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await route.fulfill({ status: 503, json: { error: "AGENT_UNAVAILABLE", message: "잠시 후 다시 요청해주세요." } });
    else await route.fulfill({ status: 202, json: { run: run(randomUUID(), current.id, requests[1].prompt, "queued") } });
  });
  await page.goto("/today");
  const card = page.locator("#agent-conversation");
  await expect(card.getByText(saved.result.summary, { exact: true })).toBeVisible();
  await expect(card.getByRole("link", { name: saved.context.tasks[0].title })).toHaveAttribute("href", `/tasks?taskId=${taskId}`);
  await capture(page, testInfo, "long-answer-body", card.getByText(saved.result.summary, { exact: true }));
  const input = card.getByLabel("질문", { exact: true });
  const prompt = "이 계획을 하루 중 언제 시작하면 좋을지 구체적으로 설명해주세요. ".repeat(20);
  await input.fill(prompt);
  await capture(page, testInfo, "long-answer-input", card.locator("form"), [input, card.getByRole("button", { name: "질문 보내기" })]);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(input).toHaveValue(prompt);
  await card.getByRole("button", { name: "질문 보내기" }).click();
  await expect(input).toHaveValue("");
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
});
