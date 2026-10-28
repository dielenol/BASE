import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test, type Locator, type Page } from "@playwright/test";

function todayAgentCard(page: Page) {
  // Streamed HTML can retain an inert copy outside the displayed main content.
  return page.getByRole("main").locator("#today-agent").filter({ visible: true });
}

/** Use ordinary document scrolling; never alter layout or hide fixed UI for evidence. */
async function centerForEvidence(target: Locator) {
  await target.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
  await assertSafeAndUnobstructed(target);
}

async function assertSafeAndUnobstructed(target: Locator) {
  await expect(target).toBeVisible();
  await expect.poll(() => target.evaluate((element) => {
    const errors: string[] = [];
    const margin = 12;
    // Inline links can wrap, so inspect every client rect rather than their union.
    for (const rect of Array.from(element.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) { errors.push("empty client rect"); continue; }
      if (rect.left < margin || rect.top < margin || rect.right > innerWidth - margin || rect.bottom > innerHeight - margin) {
        errors.push("target extends beyond the viewport safe area");
        continue;
      }
      const inset = Math.min(3, rect.width / 4, rect.height / 4);
      // Rounded corners are unpainted; inspect the four edge midpoints and
      // the inner 25/50/75% grid, including the center and label area.
      const points: Array<[number, number]> = [
        [rect.left + inset, rect.top + rect.height / 2],
        [rect.right - inset, rect.top + rect.height / 2],
        [rect.left + rect.width / 2, rect.top + inset],
        [rect.left + rect.width / 2, rect.bottom - inset],
      ];
      for (const xRatio of [0.25, 0.5, 0.75]) {
        for (const yRatio of [0.25, 0.5, 0.75]) {
          points.push([rect.left + rect.width * xRatio, rect.top + rect.height * yRatio]);
        }
      }
      for (const [x, y] of points) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || !element.contains(hit)) errors.push(`obstructed at ${Math.round(x)},${Math.round(y)} by ${hit?.tagName ?? "nothing"}`);
      }
    }
    return errors;
  }), { message: "The complete evidence target must be inside the viewport and unobstructed by fixed UI" }).toEqual([]);
}

test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });
test("restores saved agent recommendations without invoking a model", async ({ page }, testInfo) => {
  const title = `오늘 추천 ${testInfo.project.name} ${randomUUID()}`;
  const projectResponse = await page.request.post("/api/v1/projects", { data: { name: `Agent fixture ${randomUUID()}` } });
  expect(projectResponse.status()).toBe(201);
  const project = (await projectResponse.json()).project as { id: string; userId: string };
  const taskResponse = await page.request.post("/api/v1/tasks", { data: { title, status: "active", projectId: project.id, durationMinutes: 30 } });
  expect(taskResponse.status()).toBe(201);
  const task = (await taskResponse.json()).task as { id: string };
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
  await client.connect();
  const runId = randomUUID();
  try {
    const now = new Date().toISOString();
    const context = { asOf: now, timeZone: "Asia/Seoul", date: now.slice(0, 10), fingerprint: "a".repeat(64), freshness: { complete: true, warnings: [] },
      tasks: [{ id: task.id, title, status: "active", priority: 0, dueOn: null, plannedOn: null, durationMinutes: 30, url: `/tasks?taskId=${task.id}` }], goals: [], events: [] };
    const result = { summary: "저장한 오늘 정리 결과", recommendations: [{ taskId: task.id, reason: "남은 시간 안에 마칠 수 있는 작업입니다." }], safetyWarnings: [] };
    await client.query("insert into agent_runs (id,user_id,request_id,status,context,result,expires_at,finished_at) values ($1,$2,$3,'succeeded',$4,$5,now()+interval '1 day',now())", [runId, project.userId, randomUUID(), JSON.stringify(context), JSON.stringify(result)]);
    await page.goto("/today");
    const card = todayAgentCard(page);
    await expect(card).toHaveCount(1);
    await expect(card.getByText("저장한 오늘 정리 결과")).toBeVisible();
    await expect(card.getByRole("link", { name: title, exact: true })).toBeVisible();
    await expect(card.getByText("남은 시간 안에 마칠 수 있는 작업입니다.")).toBeVisible();
    await expect(card.getByRole("button", { name: "일정 배치 미리보기" })).toBeVisible();
    const bounds = await card.boundingBox();
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
    await page.reload();
    await expect(card.getByText("저장한 오늘 정리 결과")).toBeVisible();
  } finally {
    await client.query("delete from agent_runs where id=$1", [runId]);
    await client.end();
    await page.request.delete(`/api/v1/tasks/${task.id}?cascade=true`);
    await page.request.delete(`/api/v1/projects/${project.id}`);
  }
});

test("shows deferred wake feedback without automatic resubmission and reuses the Today request on retry", async ({ page }, testInfo) => {
  const requests: Array<{ requestId: string }> = [];
  const savedRuns = new Map<string, ReturnType<typeof pollingRun>>();
  await page.clock.install();
  await page.route("**/api/v1/agent/runs", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { runs: [], enabled: true } });
    const body = route.request().postDataJSON() as { requestId: string };
    requests.push(body);
    let saved = savedRuns.get(body.requestId);
    if (!saved) { saved = pollingRun("succeeded"); savedRuns.set(body.requestId, saved); }
    if (requests.length === 1) return route.fulfill({
      status: 503, headers: { "Retry-After": "60" },
      json: { error: "AGENT_WAKE_DEFERRED", message: "실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요.", details: { runId: saved.id, requestId: body.requestId, delivery: "deferred" } },
    });
    return route.fulfill({ status: 202, json: { run: saved } });
  });
  await page.route("**/api/v1/agent/runs/*/plan", (route) => route.fulfill({ json: { proposals: [] } }));
  await page.goto("/today");
  const card = todayAgentCard(page);
  const start = card.getByRole("button", { name: "오늘 정리", exact: true });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(card.getByRole("alert")).toHaveText("실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요.");
  await expect(start).toBeEnabled();
  await centerForEvidence(card.getByRole("alert"));
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  await testInfo.attach("wake-deferred-viewport", { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath("today-wake-deferred.png"), fullPage: false });
  expect(requests).toHaveLength(1);
  expect(requests[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
  await page.clock.fastForward(120_001);
  expect(requests).toHaveLength(1);
  await start.click();
  await expect(card.getByText("저장한 오늘 정리 결과", { exact: true })).toBeVisible();
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(savedRuns.size).toBe(1);
});

test("shows the read-only integration settings and wraps the connection address", async ({ page }) => {
  await page.goto("/settings#settings-agent");
  const card = page.getByRole("main").locator("#settings-agent");
  await expect(card.getByLabel("연결 이름")).toBeVisible();
  await expect(card.getByRole("button", { name: "연결 주소 복사" })).toBeEnabled();
  await expect(card.getByText("Codex는 할 일·목표·일정을 읽고 추천합니다.", { exact: false })).toBeVisible();
  const address = card.locator("p.break-all");
  const addressBounds = await address.boundingBox();
  const cardBounds = await card.boundingBox();
  expect(addressBounds!.x + addressBounds!.width).toBeLessThanOrEqual(cardBounds!.x + cardBounds!.width);
});

const evidenceViewports = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "fold-cover", width: 344, height: 882 },
  { name: "fold-main", width: 690, height: 829 },
];

function pollingRun(status: "queued" | "succeeded") {
  const now = new Date().toISOString();
  return {
    id: randomUUID(), status, context: { asOf: now, timeZone: "Asia/Seoul", tasks: [] },
    result: status === "succeeded" ? { summary: "저장한 오늘 정리 결과", recommendations: [], safetyWarnings: [] } : null,
  };
}

async function emulateDocumentVisibility(page: Page, visibility: "visible" | "hidden") {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visibility);
}

test("bounds active-run polling after ten minutes and lets the user check again", async ({ page }, testInfo) => {
  const run = pollingRun("queued");
  let reads = 0;
  let complete = false;
  const viewport = evidenceViewports[testInfo.project.name === "mobile-chromium" ? 1 : 0];
  await page.setViewportSize(viewport);
  await page.clock.install();
  await page.route("**/api/v1/agent/runs", (route) => route.fulfill({ json: { runs: [run], enabled: true } }));
  await page.route(`**/api/v1/agent/runs/${run.id}`, (route) => {
    reads++;
    // A failed read cannot trigger the server's expiry recovery. The client
    // must still stop automatically, without declaring the execution failed.
    return route.fulfill(complete
      ? { json: { run: { ...run, status: "cancelled" } } }
      : { status: 503, json: { message: "일시적으로 상태를 확인할 수 없습니다." } });
  });
  await page.goto("/today");
  const card = todayAgentCard(page);
  await expect(card.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await page.clock.runFor(2_100);
  await expect.poll(() => reads).toBeGreaterThan(0);
  await page.clock.fastForward(600_000);
  const retry = card.getByRole("button", { name: "실행 상태 다시 확인" });
  await expect(retry).toBeEnabled();
  await expect(card.getByText("자동 상태 확인을 잠시 멈췄습니다. 실행은 계속될 수 있으니 나중에 다시 확인해주세요.")).toBeVisible();
  const stoppedReads = reads;
  await page.clock.fastForward(600_000);
  expect(reads).toBe(stoppedReads);
  expect(reads).toBeLessThan(25);
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
  await centerForEvidence(retry.locator(".."));
  await retry.focus();
  await expect(retry).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath(`today-run-polling-paused-${viewport.name}.png`), fullPage: false });
  complete = true;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await page.clock.runFor(2_100);
  await expect(card.getByText("실행을 취소했습니다.", { exact: true })).toBeVisible();
  expect(reads).toBe(stoppedReads + 1);
  await page.clock.fastForward(600_000);
  expect(reads).toBe(stoppedReads + 1);
});

test("bounds pending Calendar sync polling after two minutes and lets the user check again", async ({ page }, testInfo) => {
  const run = pollingRun("succeeded");
  const proposal = {
    id: randomUUID(), runId: run.id, status: "applied", payloadHash: "a".repeat(64), expiresAt: "2099-01-01T00:00:00Z",
    preview: { period: { start: "2026-10-28", end: "2026-11-01" }, timeZone: "Asia/Seoul", proposals: [], skipped: [] },
    selectedTaskIds: [], applicationResult: { timeBlockIds: [randomUUID()], queued: true, replayed: false }, syncStatus: "pending",
  };
  let reads = 0;
  const viewport = evidenceViewports[testInfo.project.name === "mobile-chromium" ? 1 : 0];
  await page.setViewportSize(viewport);
  await page.clock.install();
  await page.route("**/api/v1/agent/runs", (route) => route.fulfill({ json: { runs: [run], enabled: true } }));
  await page.route(`**/api/v1/agent/runs/${run.id}/plan`, (route) => {
    reads++;
    return route.fulfill({ json: { proposals: [proposal] } });
  });
  await page.goto("/today");
  const card = todayAgentCard(page);
  await expect(card.getByText(/Google Calendar 동기화 중입니다/)).toBeVisible();
  await page.clock.runFor(2_100);
  await expect.poll(() => reads).toBeGreaterThan(1);
  await page.clock.fastForward(120_000);
  const retry = card.getByRole("button", { name: "동기화 상태 다시 확인" });
  await expect(retry).toBeEnabled();
  await expect(card.getByText("자동 상태 확인을 잠시 멈췄습니다. 동기화는 계속될 수 있으니 나중에 다시 확인해주세요.")).toBeVisible();
  const stoppedReads = reads;
  await page.clock.fastForward(120_000);
  expect(reads).toBe(stoppedReads);
  expect(reads).toBeLessThanOrEqual(7);
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
  await centerForEvidence(retry.locator(".."));
  await retry.focus();
  await expect(retry).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath(`today-sync-polling-paused-${viewport.name}.png`), fullPage: false });
  proposal.syncStatus = "synced";
  await retry.click();
  await expect(retry).toHaveCount(0);
  await page.clock.runFor(2_100);
  await expect(card.getByText(/Google Calendar 동기화 완료/)).toBeVisible();
  expect(reads).toBe(stoppedReads + 1);
  await page.clock.fastForward(120_000);
  expect(reads).toBe(stoppedReads + 1);
});

test("pauses polling while hidden, resumes within budget and expires while still hidden", async ({ page }) => {
  const run = pollingRun("queued");
  let reads = 0;
  await page.clock.install();
  await page.route("**/api/v1/agent/runs", (route) => route.fulfill({ json: { runs: [run], enabled: true } }));
  await page.route(`**/api/v1/agent/runs/${run.id}`, (route) => {
    reads++;
    return route.fulfill({ json: { run } });
  });
  await page.goto("/today");
  const card = todayAgentCard(page);
  await expect(card.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await page.clock.runFor(2_100);
  await expect.poll(() => reads).toBe(1);
  await emulateDocumentVisibility(page, "hidden");
  await page.clock.runFor(60_000);
  expect(reads).toBe(1);
  await emulateDocumentVisibility(page, "visible");
  await page.clock.runFor(1);
  await expect.poll(() => reads).toBe(2);
  await emulateDocumentVisibility(page, "hidden");
  await page.clock.fastForward(600_000);
  expect(reads).toBe(2);
  await emulateDocumentVisibility(page, "visible");
  await page.clock.runFor(30_000);
  expect(reads).toBe(2);
  await expect(card.getByRole("button", { name: "실행 상태 다시 확인" })).toBeVisible();
});

test.describe("one-time token lifecycle", () => {
 test("issues a token once, hides it across reload and revokes the real integration", async ({ page }, testInfo) => {
  // The server creates a real integration, but the raw credential never reaches
  // the browser, including Playwright's automatic ARIA failure context.
  await page.route("**/api/v1/agent/integrations", async (route) => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    const response = await route.fetch();
    const payload = await response.json();
    payload.token = "display-only-e2e-not-a-credential";
    await route.fulfill({ response, json: payload });
  });
  await page.goto("/settings#settings-agent");
  // Streamed hidden copies outside the main content can retain the same ID.
  const card = page.getByRole("main").locator("#settings-agent");
  const name = `연동 검증 ${randomUUID()}`;
  await card.getByLabel("연결 이름").fill(name);
  const created = page.waitForResponse((response) => response.url().endsWith("/api/v1/agent/integrations") && response.request().method() === "POST");
  await card.getByRole("button", { name: "읽기 전용 토큰 발급" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const payload = await response.json();
  const id = payload.integration.id as string;
  try {
    await expect(card.locator("code")).toHaveText("display-only-e2e-not-a-credential");
    for (const viewport of evidenceViewports) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`settings-visible-token-${viewport.name}.png`), fullPage: true });
      await centerForEvidence(card.getByRole("button", { name: "토큰 복사" }).locator(".."));
      await assertSafeAndUnobstructed(card.locator("code"));
      await page.screenshot({ path: testInfo.outputPath(`settings-visible-token-controls-${viewport.name}.png`), fullPage: false });
    }
    await card.getByRole("button", { name: "토큰 숨기기" }).click();
    await expect(card.locator("code")).toHaveCount(0);
    await page.reload();
    await expect(card.getByRole("button", { name: `${name} 토큰 폐기` })).toBeVisible();
    await expect(card.locator("code")).toHaveCount(0);
    for (const viewport of evidenceViewports) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`settings-hidden-${viewport.name}.png`), fullPage: true });
      await centerForEvidence(card.getByRole("button", { name: "읽기 전용 토큰 발급" }));
      await page.screenshot({ path: testInfo.outputPath(`settings-hidden-issue-controls-${viewport.name}.png`), fullPage: false });
      await centerForEvidence(card.getByRole("button", { name: `${name} 토큰 폐기` }));
      await page.screenshot({ path: testInfo.outputPath(`settings-hidden-revoke-controls-${viewport.name}.png`), fullPage: false });
    }
    const revoked = page.waitForResponse((item) => item.url().endsWith(`/api/v1/agent/integrations/${id}`) && item.request().method() === "DELETE");
    await card.getByRole("button", { name: `${name} 토큰 폐기` }).click();
    expect((await revoked).ok()).toBe(true);
    const list = await page.request.get("/api/v1/agent/integrations");
    expect((await list.json()).integrations.find((item: { id: string }) => item.id === id).revokedAt).toBeTruthy();
  } finally {
    const cleanup = await page.request.delete(`/api/v1/agent/integrations/${id}`, { headers: { origin: new URL(page.url()).origin } });
    expect(cleanup.ok()).toBe(true);
  }
});

});

test("previews long recommendations, validates the selected approval and shows sync states", async ({ page }, testInfo) => {
  const taskId = randomUUID();
  const secondId = randomUUID();
  const runId = randomUUID();
  const proposalId = randomUUID();
  const name = "긴 작업 제목과 연속된 설명이 좁은 화면에서도 읽히는지 확인하는 오늘의 집중 작업";
  const now = new Date().toISOString();
  const snapshotTask = { id: taskId, title: name, url: `/tasks?taskId=${taskId}`, plannedOn: "2026-10-01" };
  const run = { id: runId, status: "succeeded", createdAt: now, errorCode: null, context: { asOf: now, timeZone: "Asia/Seoul", tasks: [snapshotTask, { ...snapshotTask, id: secondId, title: "두 번째 추천 작업" }] }, result: { summary: "일정과 마감일을 함께 살펴 오늘 집중할 작업을 정리했습니다. ".repeat(4), recommendations: [{ taskId, reason: "마감일과 집중할 수 있는 남은 시간을 고려한 추천 이유입니다. ".repeat(4) }, { taskId: secondId, reason: "두 번째 작업은 이번에는 선택하지 않습니다." }], safetyWarnings: [] } };
  let proposal = { id: proposalId, runId, status: "pending", payloadHash: "a".repeat(64), expiresAt: "2099-01-01T00:00:00Z", syncStatus: null as string | null, selectedTaskIds: null as string[] | null, applicationResult: null as { timeBlockIds: string[]; queued: boolean; replayed: boolean } | null, preview: { period: { start: "2026-10-16", end: "2026-10-18", days: ["2026-10-16"] }, timeZone: "Asia/Seoul", skipped: [], proposals: [taskId, secondId].map((id, index) => ({ taskId: id, title: index ? "두 번째 추천 작업" : name, day: "2026-10-16", startsAt: "2026-10-16T01:00:00Z", endsAt: "2026-10-16T01:30:00Z", durationMinutes: 30, dueOn: null, beforePlannedOn: "2026-10-15" })) } };
  let stale = true;
  await page.route("**/api/v1/agent/runs", (route) => route.fulfill({ json: { runs: [run], enabled: true } }));
  await page.route(`**/api/v1/agent/runs/${runId}/plan`, (route) => route.fulfill({ json: route.request().method() === "GET" ? { proposals: [] } : { proposal } }));
  await page.route(`**/api/v1/agent/proposals/${proposalId}/approve`, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ taskIds: [taskId], expectedHash: proposal.payloadHash });
    if (stale) { stale = false; await route.fulfill({ status: 409, json: { error: "AGENT_PLAN_STALE", message: "새 미리보기가 필요합니다." } }); }
    else { proposal = { ...proposal, status: "applied", syncStatus: "pending", selectedTaskIds: [taskId], applicationResult: { timeBlockIds: [randomUUID()], queued: true, replayed: false } }; await route.fulfill({ json: { proposal, application: proposal.applicationResult } }); }
  });
  await page.goto("/today");
  const card = todayAgentCard(page);
  await expect(card).toHaveCount(1);
  await expect(card.getByText(run.result.summary)).toBeVisible();
  await card.getByRole("button", { name: "일정 배치 미리보기" }).click();
  await expect(card.getByText("현재 계획일: 2026-10-15", { exact: false })).toHaveCount(2);
  for (const viewport of evidenceViewports) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`today-result-preview-${viewport.name}.png`), fullPage: true });
    const controls = card.getByRole("button", { name: "선택한 일정 반영" });
    await centerForEvidence(controls.locator(".."));
    await assertSafeAndUnobstructed(controls);
    await assertSafeAndUnobstructed(card.getByRole("button", { name: "제안 거절" }));
    await page.screenshot({ path: testInfo.outputPath(`today-preview-apply-reject-controls-${viewport.name}.png`), fullPage: false });
    const box = await controls.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  await card.getByLabel("두 번째 추천 작업", { exact: true }).uncheck();
  await card.getByRole("button", { name: "선택한 일정 반영" }).click();
  await expect(card.getByRole("alert")).toContainText("새 미리보기");
  await card.getByRole("button", { name: "일정 배치 미리보기" }).click();
  await card.getByLabel("두 번째 추천 작업", { exact: true }).uncheck();
  await card.getByRole("button", { name: "선택한 일정 반영" }).click();
  await expect(card.getByRole("status")).toContainText("Google Calendar 동기화 중");
  for (const [syncStatus, text] of [["synced", "동기화 완료"], ["failed", "동기화 실패"], ["unknown", "상태를 확인할 수 없습니다"]]) {
    proposal = { ...proposal, syncStatus };
    await page.unroute(`**/api/v1/agent/runs/${runId}/plan`);
    await page.route(`**/api/v1/agent/runs/${runId}/plan`, (route) => route.fulfill({ json: { proposals: [proposal] } }));
    await page.reload();
    await expect(card).toHaveCount(1);
    await expect(card.getByRole("status")).toContainText(text);
    if (syncStatus === "failed") {
      for (const viewport of evidenceViewports) {
        await page.setViewportSize(viewport);
        expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`today-sync-failed-${viewport.name}.png`), fullPage: true });
        await centerForEvidence(card.getByRole("status"));
        await assertSafeAndUnobstructed(card.getByRole("link", { name: "동기화 복구 확인" }));
        await page.screenshot({ path: testInfo.outputPath(`today-sync-failed-recovery-control-${viewport.name}.png`), fullPage: false });
      }
    }
  }
});

test("explains the empty state when the execution service is not connected", async ({ page }, testInfo) => {
  await page.route("**/api/v1/agent/runs", (route) => route.fulfill({ json: { runs: [], enabled: false } }));
  await page.goto("/today");
  const card = todayAgentCard(page);
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("button", { name: "오늘 정리", exact: true })).toBeDisabled();
  await expect(card.getByRole("link", { name: "연결 설정 확인" })).toHaveAttribute("href", "/settings#settings-agent");
  await expect(card.getByText("아직 정리한 결과가 없습니다.", { exact: false })).toBeVisible();
  for (const viewport of evidenceViewports.filter(({ name }) => name !== "fold-main")) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`today-disconnected-empty-${viewport.name}.png`), fullPage: false });
  }
});
