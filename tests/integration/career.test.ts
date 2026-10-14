import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { calendarMutationQueue, careerActivities, careerApplications, careerResumeVersions, externalCalendars, externalEvents, googleConnections, projects, tasks, users } from "@/db/schema";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { createCareerActivityCalendarEvent, createCareerActivityTask, careerCalendarSchema, careerTaskSchema } from "@/modules/career/integrations";
import { createCareerActivity, createCareerApplication, createCareerCase, createCareerResume, createCareerResumeVersion, emptyCareerProfile, getCareerWorkspace, importCareerCase, recordCareerSubmission, saveCareerProfile, updateCareerActivity, updateCareerApplication, updateCareerCase, updateCareerResume } from "@/modules/career/repository";
import { activitySchema, applicationSchema, careerCaseContentSchema, resumeContentSchema, submissionSchema } from "@/modules/career/schemas";

const { remote } = vi.hoisted(() => ({ remote: vi.fn() }));
vi.mock("@/modules/calendar/google-client", () => ({ googleCalendarRequest: remote, calendarPath: (id: string, suffix = "") => `/calendars/${id}${suffix}` }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: vi.fn() }));
let owner: string; let other: string;
beforeAll(async () => {
  const rows = await getDb().insert(users).values([{ email: `career-owner-${randomUUID()}@life-os.local` }, { email: `career-other-${randomUUID()}@life-os.local` }]).returning();
  [owner, other] = rows.map((row) => row.id);
});
afterAll(async () => { await getDb().delete(users).where(inArray(users.id, [owner, other])); await getPool().end(); });
const caseContent = (title: string) => careerCaseContentSchema.parse({ title, slug: `case-${randomUUID().slice(0, 8)}`, summary: "원래 요약", problem: "", role: "", constraints: "", alternatives: "", solution: "", outcome: "", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] });
const resumeContent = (summary: string) => resumeContentSchema.parse({ name: "공개 이름", headline: "엔지니어", summary, publicEmail: "", links: [], skills: [], experiences: [], education: [], projects: [] });
async function application(userId = owner) { return createCareerApplication(userId, applicationSchema.parse({ company: "회사", role: "개발자" })); }
async function activity() { const app = await application(); return createCareerActivity(owner, app.id, activitySchema.parse({ kind: "interview", title: "1차 인터뷰" })); }

describe("private career records and frozen submission", () => {
  it("keeps named versions and submitted resume/portfolio unchanged after edits and rejects overwrite", async () => {
    const entry = await createCareerCase(owner, { content: caseContent("원래 사례") });
    await saveCareerProfile(owner, { content: { ...emptyCareerProfile, name: "공개", privateNotes: "비공개 메모", salaryExpectation: "비공개 연봉" }, featuredCaseIds: [entry.id] });
    const resume = await createCareerResume(owner, { name: "초안", content: resumeContent("원래 이력서") });
    const version = await createCareerResumeVersion(owner, resume.id, "제출본 v1");
    const app = await application();
    const input = submissionSchema.parse({ resumeVersionId: version.id, caseIds: [entry.id], includePortfolio: true });
    const submitted = await recordCareerSubmission(owner, app.id, input);
    expect(submitted.stage).toBe("applied");
    expect(submitted.submission?.portfolio?.profile).not.toHaveProperty("privateNotes");
    expect(submitted.submission?.portfolio?.profile).not.toHaveProperty("salaryExpectation");
    await updateCareerResume(owner, resume.id, { name: "수정 초안", content: resumeContent("수정 이력서") });
    await updateCareerCase(owner, entry.id, { content: { ...entry.content, title: "수정 사례" } });
    await saveCareerProfile(owner, { content: { ...emptyCareerProfile, name: "수정 공개 이름" }, featuredCaseIds: [] });
    const [storedVersion] = await getDb().select().from(careerResumeVersions).where(eq(careerResumeVersions.id, version.id));
    const [storedApp] = await getDb().select().from(careerApplications).where(eq(careerApplications.id, app.id));
    expect(storedVersion.content.summary).toBe("원래 이력서");
    expect(storedApp.submission).toEqual(submitted.submission);
    await expect(recordCareerSubmission(owner, app.id, input)).rejects.toMatchObject({ status: 409, code: "SUBMISSION_ALREADY_RECORDED" });
    expect(await updateCareerApplication(owner, app.id, { stage: "interviewing" })).toMatchObject({ stage: "interviewing", submission: submitted.submission });
  });
  it("enforces stage/outcome and exact version before entering submitted stages", async () => {
    const app = await application();
    await expect(updateCareerApplication(owner, app.id, { stage: "applied" })).rejects.toMatchObject({ code: "SUBMISSION_REQUIRED" });
    await expect(updateCareerApplication(owner, app.id, { outcome: "accepted" })).rejects.toMatchObject({ code: "INVALID_JOB_OUTCOME" });
    await expect(updateCareerApplication(owner, app.id, { stage: "closed" })).rejects.toMatchObject({ code: "INVALID_JOB_OUTCOME" });
    expect(await updateCareerApplication(owner, app.id, { stage: "closed", outcome: "withdrawn" })).toMatchObject({ stage: "closed", outcome: "withdrawn" });
  });
  it("isolates linked sources, cases, versions, tasks, events and application operations by owner", async () => {
    const foreignCase = await createCareerCase(other, { content: caseContent("다른 계정") });
    const foreignResume = await createCareerResume(other, { name: "다른 계정", content: resumeContent("다른 계정") });
    const foreignVersion = await createCareerResumeVersion(other, foreignResume.id, "다른 버전");
    const foreignApp = await application(other); const ownApp = await application();
    const [foreignTask] = await getDb().insert(tasks).values({ userId: other, title: "다른 작업" }).returning();
    const [foreignProject] = await getDb().insert(projects).values({ userId: other, name: "다른 프로젝트" }).returning();
    await expect(updateCareerApplication(owner, foreignApp.id, { notes: "침입" })).rejects.toMatchObject({ status: 404 });
    await expect(updateCareerCase(owner, foreignCase.id, { content: caseContent("침입") })).rejects.toMatchObject({ status: 404 });
    await expect(saveCareerProfile(owner, { content: emptyCareerProfile, featuredCaseIds: [foreignCase.id] })).rejects.toMatchObject({ status: 404 });
    await expect(importCareerCase(owner, { sourceType: "project", sourceId: foreignProject.id })).rejects.toMatchObject({ status: 404 });
    await expect(recordCareerSubmission(owner, ownApp.id, submissionSchema.parse({ resumeVersionId: foreignVersion.id }))).rejects.toMatchObject({ status: 404 });
    await expect(createCareerActivity(owner, ownApp.id, activitySchema.parse({ kind: "note", title: "침입", taskId: foreignTask.id }))).rejects.toMatchObject({ status: 404 });
    const [calendar] = await getDb().insert(externalCalendars).values({ userId: other, googleCalendarId: randomUUID(), name: "다른 캘린더", accessRole: "owner" }).returning();
    const [event] = await getDb().insert(externalEvents).values({ userId: other, externalCalendarId: calendar.id, googleEventId: randomUUID(), title: "다른 일정", startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000) }).returning();
    const ownActivity = await activity();
    await expect(updateCareerActivity(owner, ownActivity.id, { eventId: event.id })).rejects.toMatchObject({ status: 404 });
    const workspace = await getCareerWorkspace(owner);
    expect(workspace.applications.some((row) => row.id === foreignApp.id)).toBe(false);
    expect(workspace.sources.some((row) => row.id === foreignProject.id)).toBe(false);
  });
  it("imports only existing text, retains provenance, and leaves invented outcomes empty", async () => {
    const [project] = await getDb().insert(projects).values({ userId: owner, name: "프로젝트", description: "기존 설명" }).returning();
    const imported = await importCareerCase(owner, { sourceType: "project", sourceId: project.id });
    expect(imported.source).toEqual({ type: "project", id: project.id, title: project.name });
    expect(imported.content).toMatchObject({ title: project.name, summary: project.description, solution: project.description, outcome: "", role: "" });
  });
});

describe("career reuses task and durable calendar integrations", () => {
  it("atomically links one task across concurrent retries while calendar is disconnected", async () => {
    const entry = await activity(); const input = careerTaskSchema.parse({ title: "면접 준비" });
    const results = await Promise.all(Array.from({ length: 4 }, () => createCareerActivityTask(owner, entry.id, input)));
    expect(new Set(results.map((result) => result.task.id)).size).toBe(1);
    const rows = await getDb().select().from(tasks).where(and(eq(tasks.userId, owner), eq(tasks.title, input.title)));
    expect(rows).toHaveLength(1);
    const [stored] = await getDb().select().from(careerActivities).where(eq(careerActivities.id, entry.id));
    expect(stored.taskId).toBe(rows[0].id);
    const [calendar] = await getDb().insert(externalCalendars).values({ userId: owner, googleCalendarId: randomUUID(), name: "연결 안 된 캘린더", accessRole: "owner" }).returning();
    await expect(createCareerActivityCalendarEvent(owner, entry.id, careerCalendarSchema.parse({ calendarId: calendar.id, summary: "면접", startsAt: "2026-11-01T01:00:00Z", endsAt: "2026-11-01T02:00:00Z" }))).rejects.toMatchObject({ code: "CALENDAR_NOT_CONNECTED" });
    expect((await getDb().select().from(careerActivities).where(eq(careerActivities.id, entry.id)))[0].taskId).toBe(rows[0].id);
  });
  it("keeps one local event, link and queue after remote failure and reports durable error on replay", async () => {
    const entry = await activity();
    await getDb().insert(googleConnections).values({ userId: owner, accessTokenEncrypted: "mocked", expiresAt: new Date(Date.now() + 3_600_000), scope: "calendar" }).onConflictDoNothing();
    const [calendar] = await getDb().insert(externalCalendars).values({ userId: owner, googleCalendarId: randomUUID(), name: "면접", accessRole: "owner" }).returning();
    remote.mockRejectedValue(new GoogleCalendarApiError(503, "unavailable"));
    const input = careerCalendarSchema.parse({ calendarId: calendar.id, summary: "면접", startsAt: "2026-11-01T01:00:00Z", endsAt: "2026-11-01T02:00:00Z" });
    const results = await Promise.all(Array.from({ length: 3 }, () => createCareerActivityCalendarEvent(owner, entry.id, input)));
    expect(new Set(results.map((result) => result.event.id)).size).toBe(1);
    const result = await createCareerActivityCalendarEvent(owner, entry.id, input);
    expect(result).toMatchObject({ reused: true, queued: true, queueStatus: "pending" });
    expect(result.queueError).toContain("unavailable");
    expect(result.event.id).not.toBe(result.event.googleEventId);
    const events = await getDb().select().from(externalEvents).where(and(eq(externalEvents.userId, owner), eq(externalEvents.externalCalendarId, calendar.id)));
    expect(events).toHaveLength(1);
    const queues = await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.externalEventId, result.event.id));
    expect(queues).toHaveLength(1);
    expect((await getDb().select().from(careerActivities).where(eq(careerActivities.id, entry.id)))[0].eventId).toBe(result.event.id);
    remote.mockResolvedValue({ id: result.event.googleEventId, etag: "recovered", status: "confirmed", summary: input.summary, start: { dateTime: input.startsAt }, end: { dateTime: input.endsAt } });
    await getDb().update(calendarMutationQueue).set({ availableAt: new Date(0) }).where(eq(calendarMutationQueue.id, queues[0].id));
    expect(await processCalendarMutationQueue(1, owner, queues[0].id)).toEqual([{ id: queues[0].id, status: "completed" }]);
    const recovered = await createCareerActivityCalendarEvent(owner, entry.id, input);
    expect(recovered).toMatchObject({ reused: true, queued: false, queueStatus: "succeeded", queueError: null, event: { id: result.event.id, syncState: "synced" } });
    expect((await getDb().select().from(externalEvents).where(eq(externalEvents.externalCalendarId, calendar.id)))).toHaveLength(1);
  });
});


describe("career workspace linked context beyond candidate limits", () => {
  it("includes old owned links beyond 300 candidates and excludes foreign and deleted task links", async () => {
    const app = await application();
    const [ownCalendar, foreignCalendar] = await getDb().insert(externalCalendars).values([
      { userId: owner, googleCalendarId: randomUUID(), name: "보관 일정", accessRole: "owner" },
      { userId: other, googleCalendarId: randomUUID(), name: "타인 일정", accessRole: "owner" },
    ]).returning();
    const [linkedTask, deletedTask, foreignTask] = await getDb().insert(tasks).values([
      { userId: owner, title: "오래된 연결 준비", updatedAt: new Date("2020-01-01T00:00:00Z") },
      { userId: owner, title: "삭제된 준비", deletedAt: new Date() },
      { userId: other, title: "타인 준비" },
    ]).returning();
    const [linkedEvent, deletedEvent, foreignEvent] = await getDb().insert(externalEvents).values([
      { userId: owner, externalCalendarId: ownCalendar.id, googleEventId: randomUUID(), title: "오래된 면접", startsAt: new Date("2020-01-01T01:00:00Z"), endsAt: new Date("2020-01-01T02:00:00Z"), syncState: "failed", syncError: "복구 필요" },
      { userId: owner, externalCalendarId: ownCalendar.id, googleEventId: randomUUID(), title: "취소된 면접", startsAt: new Date("2020-01-02T01:00:00Z"), endsAt: new Date("2020-01-02T02:00:00Z"), deletedAt: new Date(), googleStatus: "cancelled" },
      { userId: other, externalCalendarId: foreignCalendar.id, googleEventId: randomUUID(), title: "타인 면접", startsAt: new Date("2020-01-03T01:00:00Z"), endsAt: new Date("2020-01-03T02:00:00Z") },
    ]).returning();
    await getDb().insert(tasks).values(Array.from({ length: 301 }, (_, index) => ({ userId: owner, title: `관련 없는 후보 ${index}`, updatedAt: new Date("2040-01-01T00:00:00Z") })));
    await getDb().insert(externalEvents).values(Array.from({ length: 301 }, (_, index) => ({ userId: owner, externalCalendarId: ownCalendar.id, googleEventId: randomUUID(), title: `관련 없는 일정 ${index}`, startsAt: new Date("2040-01-01T01:00:00Z"), endsAt: new Date("2040-01-01T02:00:00Z") })));
    await getDb().insert(careerActivities).values([
      { userId: owner, applicationId: app.id, kind: "interview", title: "기존 연결", taskId: linkedTask.id, eventId: linkedEvent.id },
      { userId: owner, applicationId: app.id, kind: "interview", title: "삭제된 연결", taskId: deletedTask.id, eventId: deletedEvent.id },
      // A corrupted historical link must not bypass the workspace owner boundary.
      { userId: owner, applicationId: app.id, kind: "note", title: "타인 연결", taskId: foreignTask.id, eventId: foreignEvent.id },
    ]);
    const workspace = await getCareerWorkspace(owner);
    expect(workspace.tasks.find((task) => task.id === linkedTask.id)).toMatchObject({ title: linkedTask.title });
    expect(workspace.events.find((event) => event.id === linkedEvent.id)).toMatchObject({ startsAt: linkedEvent.startsAt.toISOString(), syncState: "failed", syncError: "복구 필요" });
    expect(workspace.events.find((event) => event.id === deletedEvent.id)?.deletedAt).toBe(deletedEvent.deletedAt!.toISOString());
    expect(workspace.tasks.some((task) => task.id === deletedTask.id || task.id === foreignTask.id)).toBe(false);
    expect(workspace.events.some((event) => event.id === foreignEvent.id)).toBe(false);
    expect(workspace.tasks.filter((task) => task.title.startsWith("관련 없는 후보"))).toHaveLength(300);
    expect(workspace.events.filter((event) => event.title.startsWith("관련 없는 일정"))).toHaveLength(300);
    expect(new Set(workspace.tasks.map((task) => task.id)).size).toBe(workspace.tasks.length);
    expect(new Set(workspace.events.map((event) => event.id)).size).toBe(workspace.events.length);
  });
});
