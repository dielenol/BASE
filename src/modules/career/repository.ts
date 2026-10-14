import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { careerAssets, careerActivities, careerApplications, careerCases, careerProfiles, careerResumes, careerResumeVersions, documents, externalCalendars, externalEvents, googleConnections, learningCareerStories, projects, tasks, users } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { projectPublicCase, projectPublicProfile, projectPublicResume } from "@/modules/career/publication";
import { assertJobOutcome, immutableSnapshot } from "@/modules/career/domain";
import type { CareerCaseContent, CareerProfileContent, PublicCareerProfile } from "@/modules/career/types";
import type { ActivityInput, ApplicationInput, CaseInput, ProfileInput, ResumeInput, SubmissionInput, UpdateActivityInput, UpdateApplicationInput } from "@/modules/career/schemas";

export type CareerTransaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type CareerDatabase = ReturnType<typeof getDb> | CareerTransaction;
const notFound = () => new PublicHttpError(404, "CAREER_NOT_FOUND", "커리어 기록을 찾을 수 없습니다.");
export const emptyPublicProfile: PublicCareerProfile = { name: "", headline: "", summary: "", publicEmail: "", links: [], skills: [] };
export const emptyCareerProfile: CareerProfileContent = { ...emptyPublicProfile, experiences: [], education: [], targetRole: "", workPreference: "", salaryExpectation: "", privateNotes: "" };
export function publicProfile(content: CareerProfileContent): PublicCareerProfile {
  const { name, headline, summary, publicEmail, links, skills } = content;
  return projectPublicProfile({ name, headline, summary, publicEmail, links, skills });
}
export async function assertOwnedCareerImages(db: CareerDatabase, userId: string, imageIds: string[]) {
  if (!imageIds.length) return;
  const rows = await db.select({ id: careerAssets.id, pathname: careerAssets.pathname, contentType: careerAssets.contentType }).from(careerAssets).where(and(eq(careerAssets.userId, userId), inArray(careerAssets.id, imageIds)));
  if (rows.length !== new Set(imageIds).size || rows.some((row) => !row.pathname.startsWith(`career/${userId}/`) || !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(row.contentType))) {
    throw new PublicHttpError(400, "INVALID_CAREER_IMAGE", "소유한 커리어 이미지만 사용할 수 있습니다.");
  }
}
export async function ownedCases(db: CareerDatabase, userId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select().from(careerCases).where(and(eq(careerCases.userId, userId), inArray(careerCases.id, ids)));
  if (rows.length !== new Set(ids).size) throw notFound();
  return ids.map((id) => rows.find((row) => row.id === id)!);
}
export async function getOwnedApplication(db: CareerDatabase, userId: string, id: string, lock = false) {
  const query = db.select().from(careerApplications).where(and(eq(careerApplications.userId, userId), eq(careerApplications.id, id)));
  const [row] = lock ? await query.for("update") : await query;
  if (!row) throw notFound();
  return row;
}
export async function getOwnedActivity(db: CareerDatabase, userId: string, id: string, lock = false) {
  const query = db.select().from(careerActivities).where(and(eq(careerActivities.userId, userId), eq(careerActivities.id, id)));
  const [row] = lock ? await query.for("update") : await query;
  if (!row) throw notFound();
  await getOwnedApplication(db, userId, row.applicationId);
  return row;
}
async function assertActivityLinks(db: CareerDatabase, userId: string, input: { taskId?: string | null; eventId?: string | null }) {
  if (input.taskId) {
    const [task] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.id, input.taskId), isNull(tasks.deletedAt)));
    if (!task) throw notFound();
  }
  if (input.eventId) {
    const [event] = await db.select({ id: externalEvents.id }).from(externalEvents).innerJoin(externalCalendars, eq(externalEvents.externalCalendarId, externalCalendars.id)).where(and(eq(externalEvents.userId, userId), eq(externalCalendars.userId, userId), eq(externalEvents.id, input.eventId), isNull(externalEvents.deletedAt), eq(externalEvents.googleStatus, "confirmed")));
    if (!event) throw notFound();
  }
}
export async function getCareerWorkspace(userId: string) {
  const db = getDb();
  const taskSelection = { id: tasks.id, title: tasks.title, status: tasks.status };
  const eventSelection = {
    id: externalEvents.id, title: externalEvents.title,
    startsAt: externalEvents.startsAt, endsAt: externalEvents.endsAt,
    syncState: externalEvents.syncState, syncError: externalEvents.syncError,
    deletedAt: externalEvents.deletedAt,
  };
  const [profileRows, cases, resumes, versions, applications, activities, taskRows, events, calendars, projectRows, documentRows, stories, connections] = await Promise.all([
    db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)),
    db.select().from(careerCases).where(eq(careerCases.userId, userId)).orderBy(desc(careerCases.updatedAt)),
    db.select().from(careerResumes).where(eq(careerResumes.userId, userId)).orderBy(desc(careerResumes.updatedAt)),
    db.select().from(careerResumeVersions).where(eq(careerResumeVersions.userId, userId)).orderBy(desc(careerResumeVersions.createdAt)),
    db.select().from(careerApplications).where(eq(careerApplications.userId, userId)).orderBy(desc(careerApplications.updatedAt)),
    db.select().from(careerActivities).where(eq(careerActivities.userId, userId)).orderBy(desc(careerActivities.createdAt)),
    db.select(taskSelection).from(tasks).where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt))).orderBy(desc(tasks.updatedAt)).limit(300),
    db.select(eventSelection).from(externalEvents).where(eq(externalEvents.userId, userId)).orderBy(desc(externalEvents.startsAt)).limit(300),
    db.select({ id: externalCalendars.id, name: externalCalendars.name, accessRole: externalCalendars.accessRole, timeZone: externalCalendars.timeZone, permissionLostAt: externalCalendars.permissionLostAt }).from(externalCalendars).where(eq(externalCalendars.userId, userId)).orderBy(asc(externalCalendars.name)),
    db.select({ id: projects.id, title: projects.name }).from(projects).where(and(eq(projects.userId, userId), isNull(projects.deletedAt))).limit(300),
    db.select({ id: documents.id, title: documents.title }).from(documents).where(and(eq(documents.userId, userId), isNull(documents.deletedAt))).limit(300),
    db.select({ id: learningCareerStories.id, title: learningCareerStories.promptId }).from(learningCareerStories).where(eq(learningCareerStories.userId, userId)).limit(300),
    db.select({ userId: googleConnections.userId }).from(googleConnections).where(eq(googleConnections.userId, userId)),
  ]);
  // Candidate lists stay bounded, while existing links retain their action and sync context.
  const candidateTaskIds = new Set(taskRows.map((task) => task.id));
  const candidateEventIds = new Set(events.map((event) => event.id));
  const linkedTaskIds = [...new Set(activities.flatMap((activity) =>
    activity.taskId && !candidateTaskIds.has(activity.taskId) ? [activity.taskId] : []))];
  const linkedEventIds = [...new Set(activities.flatMap((activity) =>
    activity.eventId && !candidateEventIds.has(activity.eventId) ? [activity.eventId] : []))];
  const [linkedTasks, linkedEvents] = await Promise.all([
    linkedTaskIds.length
      ? db.select(taskSelection).from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, linkedTaskIds), isNull(tasks.deletedAt)))
      : Promise.resolve([]),
    linkedEventIds.length
      ? db.select(eventSelection).from(externalEvents).where(and(eq(externalEvents.userId, userId), inArray(externalEvents.id, linkedEventIds)))
      : Promise.resolve([]),
  ]);
  taskRows.push(...linkedTasks);
  events.push(...linkedEvents);
  const result = { profile: profileRows[0] ?? { id: null, content: emptyCareerProfile, featuredCaseIds: [] }, cases, resumes, versions, applications, activities, tasks: taskRows, events, calendars, googleConnected: connections.length > 0, sources: [...projectRows.map((row) => ({ ...row, type: "project" as const })), ...documentRows.map((row) => ({ ...row, type: "document" as const })), ...stories.map((row) => ({ ...row, type: "learning_story" as const }))] };
  return JSON.parse(JSON.stringify(result)) as Serialized<typeof result>;
}
type Serialized<T> = T extends Date ? string : T extends readonly (infer U)[] ? Serialized<U>[] : T extends object ? { [K in keyof T]: Serialized<T[K]> } : T;
export type CareerWorkspace = Awaited<ReturnType<typeof getCareerWorkspace>>;
export async function saveCareerProfile(userId: string, input: ProfileInput) {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    await ownedCases(tx, userId, input.featuredCaseIds);
    const [row] = await tx.insert(careerProfiles).values({ userId, ...input }).onConflictDoUpdate({ target: careerProfiles.userId, set: { ...input, updatedAt: new Date() } }).returning();
    return row;
  });
}
export async function createCareerCase(userId: string, input: CaseInput) {
  return getDb().transaction(async (tx) => {
    await assertOwnedCareerImages(tx, userId, input.content.imageIds);
    const [row] = await tx.insert(careerCases).values({ userId, ...input }).returning(); return row;
  });
}
export async function updateCareerCase(userId: string, id: string, input: CaseInput) {
  return getDb().transaction(async (tx) => {
    await ownedCases(tx, userId, [id]); await assertOwnedCareerImages(tx, userId, input.content.imageIds);
    const [row] = await tx.update(careerCases).set({ ...input, updatedAt: new Date() }).where(and(eq(careerCases.userId, userId), eq(careerCases.id, id))).returning(); return row;
  });
}
export async function deleteCareerCase(userId: string, id: string) {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [row] = await tx.delete(careerCases).where(and(eq(careerCases.userId, userId), eq(careerCases.id, id))).returning();
    if (!row) throw notFound();
    const [profile] = await tx.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)).for("update");
    if (profile?.featuredCaseIds.includes(id)) await tx.update(careerProfiles).set({ featuredCaseIds: profile.featuredCaseIds.filter((caseId) => caseId !== id), updatedAt: new Date() }).where(eq(careerProfiles.id, profile.id));
    return row;
  });
}
export async function importCareerCase(userId: string, input: { sourceType: "project" | "document" | "learning_story"; sourceId: string }) {
  const db = getDb(); let title: string; let body = ""; let story: typeof learningCareerStories.$inferSelect | undefined;
  if (input.sourceType === "project") {
    const [source] = await db.select().from(projects).where(and(eq(projects.userId, userId), eq(projects.id, input.sourceId), isNull(projects.deletedAt))); if (!source) throw notFound(); title = source.name; body = source.description ?? "";
  } else if (input.sourceType === "document") {
    const [source] = await db.select().from(documents).where(and(eq(documents.userId, userId), eq(documents.id, input.sourceId), isNull(documents.deletedAt))); if (!source) throw notFound(); title = source.title; body = source.plainText;
  } else {
    [story] = await db.select().from(learningCareerStories).where(and(eq(learningCareerStories.userId, userId), eq(learningCareerStories.id, input.sourceId))); if (!story) throw notFound(); title = story.promptId;
  }
  const content: CareerCaseContent = { title: title.slice(0, 240) || "가져온 사례", slug: `case-${randomUUID().slice(0, 8)}`, summary: body.slice(0, 2_000), problem: story?.situation.slice(0, 10_000) ?? "", role: "", constraints: "", alternatives: story?.alternatives.slice(0, 10_000) ?? "", solution: story ? [story.decision, story.evidence ? `근거\n${story.evidence}` : "", story.remainingRisk ? `남은 위험\n${story.remainingRisk}` : "", story.sourceNote ? `출처 메모\n${story.sourceNote}` : ""].filter(Boolean).join("\n\n").slice(0, 20_000) : body.slice(0, 20_000), outcome: story?.outcome.slice(0, 10_000) ?? "", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] };
  const [row] = await db.insert(careerCases).values({ userId, content, source: { type: input.sourceType, id: input.sourceId, title } }).returning(); return row;
}
export async function createCareerResume(userId: string, input: ResumeInput) { const [row] = await getDb().insert(careerResumes).values({ userId, ...input }).returning(); return row; }
export async function updateCareerResume(userId: string, id: string, input: ResumeInput) {
  const [row] = await getDb().update(careerResumes).set({ ...input, updatedAt: new Date() }).where(and(eq(careerResumes.userId, userId), eq(careerResumes.id, id))).returning(); if (!row) throw notFound(); return row;
}
export async function copyCareerResume(userId: string, id: string, name: string) {
  const [row] = await getDb().select().from(careerResumes).where(and(eq(careerResumes.userId, userId), eq(careerResumes.id, id))); if (!row) throw notFound();
  return createCareerResume(userId, { name, content: immutableSnapshot(row.content) });
}
export async function createCareerResumeVersion(userId: string, id: string, name: string) {
  return getDb().transaction(async (tx) => {
    const [resume] = await tx.select().from(careerResumes).where(and(eq(careerResumes.userId, userId), eq(careerResumes.id, id))).for("update"); if (!resume) throw notFound();
    const [row] = await tx.insert(careerResumeVersions).values({ userId, resumeId: id, name, content: immutableSnapshot(resume.content) }).returning(); return row;
  });
}
export async function createCareerApplication(userId: string, input: ApplicationInput) {
  assertJobOutcome(input.stage, input.outcome);
  assertSubmissionStage(input.stage, false);
  const [row] = await getDb().insert(careerApplications).values({ userId, ...input }).returning(); return row;
}
export async function updateCareerApplication(userId: string, id: string, input: UpdateApplicationInput) {
  return getDb().transaction(async (tx) => {
    const current = await getOwnedApplication(tx, userId, id, true);
    assertJobOutcome(input.stage ?? current.stage, input.outcome === undefined ? current.outcome : input.outcome);
    assertSubmissionStage(input.stage ?? current.stage, Boolean(current.submission));
    const [row] = await tx.update(careerApplications).set({ ...input, updatedAt: new Date() }).where(eq(careerApplications.id, current.id)).returning(); return row;
  });
}
export async function recordCareerSubmission(userId: string, id: string, input: SubmissionInput) {
  return getDb().transaction(async (tx) => {
    const application = await getOwnedApplication(tx, userId, id, true);
    if (application.submission) throw new PublicHttpError(409, "SUBMISSION_ALREADY_RECORDED", "이미 제출본이 저장되어 있습니다. 새로운 지원 기록에 제출본을 저장하세요.");
    const [version] = await tx.select().from(careerResumeVersions).where(and(eq(careerResumeVersions.userId, userId), eq(careerResumeVersions.id, input.resumeVersionId))); if (!version) throw notFound();
    const cases = await ownedCases(tx, userId, input.caseIds);
    for (const row of cases) await assertOwnedCareerImages(tx, userId, row.content.imageIds);
    const [profile] = await tx.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
    const submission = immutableSnapshot({ submittedAt: new Date().toISOString(), resumeVersionId: version.id, resumeName: version.name, resume: projectPublicResume(version.content), portfolio: input.includePortfolio ? { kind: "portfolio" as const, profile: publicProfile(profile?.content ?? emptyCareerProfile), cases: cases.map((row) => projectPublicCase(row.content)) } : null, submittedUrl: input.submittedUrl, fileName: input.fileName });
    const [row] = await tx.update(careerApplications).set({ submission, stage: ["saved", "preparing"].includes(application.stage) ? "applied" : application.stage, updatedAt: new Date() }).where(eq(careerApplications.id, application.id)).returning(); return row;
  });
}
export async function createCareerActivity(userId: string, applicationId: string, input: ActivityInput) {
  return getDb().transaction(async (tx) => {
    await getOwnedApplication(tx, userId, applicationId); await assertActivityLinks(tx, userId, input);
    const [row] = await tx.insert(careerActivities).values({ userId, applicationId, ...input }).returning(); return row;
  });
}
export async function updateCareerActivity(userId: string, id: string, input: UpdateActivityInput) {
  return getDb().transaction(async (tx) => {
    const current = await getOwnedActivity(tx, userId, id, true); await assertActivityLinks(tx, userId, input);
    const [row] = await tx.update(careerActivities).set({ ...input, updatedAt: new Date() }).where(eq(careerActivities.id, current.id)).returning(); return row;
  });
}

function assertSubmissionStage(stage: string, submitted: boolean) {
  if (!submitted && ["applied", "interviewing", "offer"].includes(stage)) throw new PublicHttpError(400, "SUBMISSION_REQUIRED", "제출본을 먼저 기록한 뒤 지원 단계를 변경하세요.");
}
