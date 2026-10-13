import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test("previews next week, applies only selected work and replays a lost-response request", async ({ page }, testInfo) => {
  const name = `배치 작업-${testInfo.project.name}-${randomUUID()}`;
  const projectResponse = await page.request.post("/api/v1/projects", { data: { name: `배치 프로젝트-${randomUUID()}` } });
  expect(projectResponse.status()).toBe(201);
  const project = (await projectResponse.json()).project as { id: string; userId: string };
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
  await client.connect();
  const calendarId = randomUUID();
  let taskId: string | undefined;
  let applyRequest: { token: string; taskIds: string[]; requestId: string } | undefined;
  const priorCalendars = await client.query("select id,is_selected from external_calendars where user_id=$1", [project.userId]);
  const priorConnections = await client.query("select * from google_connections where user_id=$1", [project.userId]);
  try {
    await client.query("update external_calendars set is_selected=false where user_id=$1", [project.userId]);
    // A malformed encrypted fixture token fails before any external HTTP request.
    await client.query("insert into google_connections (user_id,access_token_encrypted,expires_at,scope) values ($1,'deterministic-invalid-token-no-http','2099-01-01','calendar') on conflict (user_id) do update set access_token_encrypted='deterministic-invalid-token-no-http',expires_at='2099-01-01',refresh_token_encrypted=null", [project.userId]);
    await client.query("insert into external_calendars (id,user_id,google_calendar_id,name,kind,access_role,is_selected,sync_state) values ($1,$2,$3,'Planning fixture','life_os','owner',true,'synced')", [calendarId, project.userId, randomUUID()]);
    const taskResponse = await page.request.post("/api/v1/tasks", { data: { title: name, status: "active", projectId: project.id, durationMinutes: 15, priority: 4 } });
    expect(taskResponse.status()).toBe(201); taskId = (await taskResponse.json()).task.id;
    await page.goto("/planning");
    await page.getByLabel("배치 기간", { exact: true }).click();
    await page.getByRole("option", { name: "다음 주", exact: true }).click();
    await page.getByRole("button", { name: "배치 미리보기", exact: true }).click();
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
    const boxes = page.locator('[id^="planning-"][role="checkbox"]');
    for (const box of await boxes.all()) await box.uncheck();
    await page.getByLabel(name, { exact: true }).check();
    const applyResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/planning/apply") && response.request().method() === "POST");
    await page.getByRole("button", { name: "선택한 1개 배치 적용", exact: true }).click();
    const response = await applyResponse;
    expect(response.status()).toBe(201);
    applyRequest = response.request().postDataJSON();
    expect((await response.json()).application).toMatchObject({ queued: true, replayed: false });
    await expect(page.getByRole("status").filter({ hasText: "시간 블록 1개를 만들었습니다." })).toBeVisible();
    expect((await client.query("select id from time_blocks where task_id=$1", [taskId])).rowCount).toBe(1);
    const replay = await page.request.post("/api/v1/planning/apply", { data: applyRequest });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).application.replayed).toBe(true);
    expect((await client.query("select id from time_blocks where task_id=$1", [taskId])).rowCount).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    if (applyRequest) await client.query("delete from planning_applications where user_id=$1 and request_id=$2", [project.userId, applyRequest.requestId]);
    await client.query("delete from external_calendars where id=$1", [calendarId]);
    for (const row of priorCalendars.rows) await client.query("update external_calendars set is_selected=$2 where id=$1", [row.id, row.is_selected]);
    const original = priorConnections.rows[0];
    if (original) await client.query("update google_connections set access_token_encrypted=$2,refresh_token_encrypted=$3,expires_at=$4,scope=$5,token_type=$6,last_refresh_at=$7 where user_id=$1", [project.userId, original.access_token_encrypted, original.refresh_token_encrypted, original.expires_at, original.scope, original.token_type, original.last_refresh_at]);
    else await client.query("delete from google_connections where user_id=$1", [project.userId]);
    await client.end();
    if (taskId) await page.request.delete(`/api/v1/tasks/${taskId}?cascade=true`);
    await page.request.delete(`/api/v1/projects/${project.id}`);
  }
});
