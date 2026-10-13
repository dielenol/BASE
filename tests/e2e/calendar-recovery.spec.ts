import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test("calendar recovery compares versions, confirms and reinspects a changed remote revision", async ({ page }) => {
  const projectResponse = await page.request.post("/api/v1/projects", { data: { name: `Recovery fixture ${randomUUID()}` } });
  expect(projectResponse.ok()).toBe(true);
  const project = (await projectResponse.json()).project as { id: string; userId: string };
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
  await client.connect();
  const calendarId = randomUUID(); const eventId = randomUUID(); const intentId = randomUUID();
  const title = `복구 비교 ${randomUUID()}`;
  const payload = { summary: "로컬 원본", startsAt: "2026-10-13T00:00:00.000Z", endsAt: "2026-10-13T01:00:00.000Z", timeZone: "Asia/Seoul" };
  const updatedAt = "2026-10-13T00:00:00.000Z";
  try {
  await client.query("insert into external_calendars (id,user_id,google_calendar_id,name,access_role,is_selected) values ($1,$2,$3,$4,'owner',false)", [calendarId, project.userId, calendarId, title]);
  await client.query("insert into external_events (id,user_id,external_calendar_id,google_event_id,title,starts_at,ends_at,sync_state) values ($1,$2,$3,$4,$5,$6,$7,'conflict')", [eventId, project.userId, calendarId, eventId, title, payload.startsAt, payload.endsAt]);
  await client.query("insert into calendar_mutation_queue (id,user_id,external_calendar_id,external_event_id,operation,status,payload,updated_at) values ($1,$2,$3,$4,'update_event','conflict',$5,$6)", [intentId, project.userId, calendarId, eventId, JSON.stringify(payload), updatedAt]);
  let inspectionCount = 0; const decisions: Array<{ action: string; remoteEtag: string }> = [];
  await page.route(`**/api/v1/calendar/mutations/${intentId}`, async (route) => {
    if (route.request().method() === "GET") {
      inspectionCount += 1;
      return route.fulfill({ json: { id: intentId, updatedAt, operation: "update_event", payload, remote: { id: eventId, summary: `원격 버전 ${inspectionCount}`, start: { dateTime: payload.startsAt }, end: { dateTime: payload.endsAt } }, remoteEtag: `remote-${inspectionCount}` } });
    }
    decisions.push(route.request().postDataJSON());
    if (decisions.length === 1) return route.fulfill({ status: 409, json: { error: "REMOTE_CHANGED", message: "원격 내용이 변경되었습니다." } });
    await client.query("update calendar_mutation_queue set status='canceled' where id=$1", [intentId]);
    return route.fulfill({ json: { resolved: true, queued: false } });
  });
    await page.goto("/settings/recovery");
    const row = page.locator('div.rounded-lg.border.p-3').filter({ hasText: title });
    await row.getByRole("button", { name: "내용 비교", exact: true }).click();
    const comparison = page.getByRole("region", { name: `${title} 변경 비교` });
    await expect(comparison.getByText("로컬 원본")).toBeVisible();
    await expect(comparison.getByText("원격 버전 1")).toBeVisible();
    await comparison.getByRole("button", { name: "로컬 변경 다시 적용", exact: true }).click();
    expect(decisions).toHaveLength(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "확인하고 적용", exact: true }).click();
    await expect(comparison.getByRole("alert")).toContainText("원격 내용이 변경되었습니다.");
    await expect(comparison.getByRole("button", { name: "로컬 변경 다시 적용", exact: true })).toBeDisabled();
    await comparison.getByRole("button", { name: "최신 원격 상태 다시 확인", exact: true }).click();
    await expect(comparison.getByText("원격 버전 2")).toBeVisible();
    await comparison.getByRole("button", { name: "로컬 변경 다시 적용", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "확인하고 적용", exact: true }).click();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    expect(decisions.map((decision) => decision.remoteEtag)).toEqual(["remote-1", "remote-2"]);
  } finally {
    await client.query("delete from calendar_mutation_queue where id=$1", [intentId]);
    await client.query("delete from external_events where id=$1", [eventId]);
    await client.query("delete from external_calendars where id=$1", [calendarId]);
    await client.end();
    await page.request.delete(`/api/v1/projects/${project.id}`);
  }
});
