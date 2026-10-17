import "server-only";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { externalCalendars, planningApplications, projects, tasks, timeBlocks, users } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getCalendarHealth, listCalendarEvents } from "@/modules/calendar/repository";
import { enqueueTimeBlockInTransaction, lockCalendarIntents } from "@/modules/calendar/mutations";
import { ensureRecurringTasksPrepared } from "@/modules/tasks/read-preparation";
import { buildPlanningProposals, eligiblePlanningTasks, getPlanningPeriod, planningUtcRange } from "./domain";
import { planningFingerprint, signPlanningToken, verifyPlanningToken } from "./token";
import type { PlanningApplyInput } from "./schemas";
import type { PlanningApplication, PlanningMode, PlanningPreview, PlanningProposal } from "./types";
export type ReadOnlyPlanningPreview = Omit<PlanningPreview, "proposals"> & { proposals: Array<PlanningProposal & { beforePlannedOn: string | null }> };
type Database = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
const stale = () => new PublicHttpError(409, "PLANNING_PREVIEW_STALE", "작업, 일정 또는 설정이 바뀌었습니다. 미리보기를 다시 만들어주세요.");

async function readPlanningState(database: Database | Transaction, userId: string, period: ReturnType<typeof getPlanningPeriod>, now: Date) {
  const [user] = await database.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new PublicHttpError(404, "USER_NOT_FOUND", "사용자를 찾을 수 없습니다.");
  const range = planningUtcRange(period, user.timeZone);
  const calendars = await database.select().from(externalCalendars).where(eq(externalCalendars.userId, userId)).orderBy(asc(externalCalendars.id));
  const health = await getCalendarHealth(userId, Promise.resolve(calendars), database, true);
  const taskRows = await database.select().from(tasks).where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt))).orderBy(asc(tasks.id));
  const projectRows = await database.select().from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.id));
  const blocks = await database.select().from(timeBlocks).where(and(eq(timeBlocks.userId, userId), gt(timeBlocks.endsAt, now))).orderBy(asc(timeBlocks.id));
  const events = await listCalendarEvents(userId, range.startsAt, range.endsAt, database);
  const calendar = calendars.find((row) => row.kind === "life_os" && row.isSelected && ["owner", "writer"].includes(row.accessRole) && !row.permissionLostAt);
  const fingerprint = planningFingerprint({
    user: { timeZone: user.timeZone, dayStartTime: user.dayStartTime, dayEndTime: user.dayEndTime },
    calendars: calendars.map((calendar) => ({ id: calendar.id, kind: calendar.kind, accessRole: calendar.accessRole, isSelected: calendar.isSelected, permissionLostAt: calendar.permissionLostAt, timeZone: calendar.timeZone })),
    health: { connected: health.connected, canReadEvents: health.canReadEvents, canScheduleTasks: health.canScheduleTasks },
    tasks: taskRows,
    projects: projectRows.map((project) => ({ id: project.id, status: project.status, deletedAt: project.deletedAt })),
    blocks: blocks.map((block) => ({ id: block.id, taskId: block.taskId, externalCalendarId: block.externalCalendarId, externalEventId: block.externalEventId, startsAt: block.startsAt, endsAt: block.endsAt, timeZone: block.timeZone })),
    events: [...events].sort((a, b) => a.id.localeCompare(b.id)).map((event) => ({ id: event.id, calendarId: event.calendarId, startsAt: event.startsAt, endsAt: event.endsAt, allDay: event.allDay, startDate: event.startDate, endDate: event.endDate, timeZone: event.timeZone, busy: event.busy })),
  });
  const eligibleTaskRows = eligiblePlanningTasks(taskRows, projectRows);
  return { user, calendars, health, taskRows, eligibleTaskRows, projectRows, blocks, events, calendar, fingerprint };
}
function assertScheduling(state: Awaited<ReturnType<typeof readPlanningState>>) {
  if (!state.health.canScheduleTasks || !state.health.canReadEvents || !state.calendar) throw new PublicHttpError(409, "PLANNING_CALENDAR_UNAVAILABLE", state.health.message);
}
export async function previewPlanning(userId: string, mode: PlanningMode, now = new Date()): Promise<PlanningPreview> {
  await ensureRecurringTasksPrepared(userId, now);
  const preview = await buildPlanningPreview(getDb(), userId, mode, now);
  return { ...preview, proposals: preview.proposals.map(({ beforePlannedOn, ...proposal }) => { void beforePlannedOn; return proposal; }) };
}
/** Snapshot-only preview for agents; the read-only transaction forbids hidden preparation writes. */
export async function previewPlanningReadOnly(userId: string, mode: PlanningMode, now = new Date()): Promise<ReadOnlyPlanningPreview> {
  return getDb().transaction((tx) => buildPlanningPreview(tx, userId, mode, now), { isolationLevel: "repeatable read", accessMode: "read only" });
}
async function buildPlanningPreview(database: Database | Transaction, userId: string, mode: PlanningMode, now: Date): Promise<ReadOnlyPlanningPreview> {
  const [user] = await database.select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId));
  if (!user) throw new PublicHttpError(404, "USER_NOT_FOUND", "사용자를 찾을 수 없습니다.");
  const period = getPlanningPeriod(mode, now, user.timeZone);
  const state = await readPlanningState(database, userId, period, now);
  assertScheduling(state);
  const parents = new Map(state.taskRows.map((task) => [task.id, task.parentTaskId]));
  const result = buildPlanningProposals({ tasks: state.eligibleTaskRows, parents, blockedTaskIds: new Set(state.blocks.map((block) => block.taskId)),
    events: [...state.events.filter((event) => event.busy), ...state.blocks.map((block) => ({ id: block.id, startsAt: block.startsAt, endsAt: block.endsAt }))],
    period, timeZone: state.user.timeZone, dayStartTime: state.user.dayStartTime, dayEndTime: state.user.dayEndTime, now });
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
  const token = signPlanningToken({ version: 1, userId, calendarId: state.calendar!.id, fingerprint: state.fingerprint, mode,
    issuedAt: now.toISOString(), expiresAt, timeZone: state.user.timeZone, period, proposals: result.proposals });
  const plannedOn = new Map(state.taskRows.map((task) => [task.id, task.plannedOn]));
  return { token, expiresAt, period, timeZone: state.user.timeZone, ...result, proposals: result.proposals.map((proposal) => ({ ...proposal, beforePlannedOn: plannedOn.get(proposal.taskId) ?? null })) };
}
export async function applyPlanning(userId: string, input: PlanningApplyInput, now = new Date()): Promise<PlanningApplication> {
  const preview = verifyPlanningToken(input.token, userId);
  const selected = [...input.taskIds].sort();
  const inputHash = planningFingerprint({ token: input.token, taskIds: selected });
  return getDb().transaction(async (tx) => {
    // Keep retries durable even after token expiry, and serialize duplicate requests.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`planning-application:${userId}:${input.requestId}`}, 0))`);
    const [existing] = await tx.select().from(planningApplications).where(and(eq(planningApplications.userId, userId), eq(planningApplications.requestId, input.requestId)));
    if (existing) {
      if (existing.inputHash !== inputHash) throw new PublicHttpError(409, "PLANNING_REQUEST_REUSED", "다른 선택에 같은 요청 번호를 사용할 수 없습니다.");
      return { ...existing.result, queued: true as const, replayed: true };
    }
    if (new Date(preview.expiresAt) <= now || new Date(preview.issuedAt) > now) throw new PublicHttpError(409, "PLANNING_PREVIEW_EXPIRED", "미리보기가 만료되었습니다. 다시 만들어주세요.");
    const proposals = preview.proposals.filter((proposal) => selected.includes(proposal.taskId));
    if (proposals.length !== selected.length) throw new PublicHttpError(400, "INVALID_PLANNING_SELECTION", "미리보기에 있는 작업을 선택해주세요.");
    if (proposals.some((proposal) => new Date(proposal.startsAt) < now || new Date(proposal.endsAt) <= new Date(proposal.startsAt))) throw stale();
    // Serialize local changes on every selected calendar before reading conflicts.
    const calendarRows = await tx.select().from(externalCalendars).where(and(eq(externalCalendars.userId, userId), eq(externalCalendars.isSelected, true))).orderBy(asc(externalCalendars.id));
    for (const calendar of calendarRows) await lockCalendarIntents(tx, calendar.id);
    await tx.select({ id: externalCalendars.id }).from(externalCalendars).where(eq(externalCalendars.userId, userId)).orderBy(asc(externalCalendars.id)).for("update");
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const locked = await tx.select({ id: tasks.id, status: tasks.status }).from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, selected), isNull(tasks.deletedAt))).orderBy(asc(tasks.id)).for("update");
    if (locked.length !== selected.length || locked.some((task) => task.status !== "active")) throw stale();
    await tx.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.id)).for("share");
    const state = await readPlanningState(tx, userId, preview.period, now);
    assertScheduling(state);
    if (state.fingerprint !== preview.fingerprint || state.calendar!.id !== preview.calendarId || state.user.timeZone !== preview.timeZone) throw stale();
    const timeBlockIds: string[] = [];
    for (const proposal of proposals) {
      const result = await enqueueTimeBlockInTransaction(tx, userId, state.calendar!, { taskId: proposal.taskId, startsAt: new Date(proposal.startsAt), endsAt: new Date(proposal.endsAt), timeZone: preview.timeZone });
      timeBlockIds.push(result.timeBlockId);
      await tx.update(tasks).set({ plannedOn: proposal.day, updatedAt: now }).where(and(eq(tasks.id, proposal.taskId), eq(tasks.userId, userId)));
    }
    await tx.insert(planningApplications).values({ userId, requestId: input.requestId, inputHash, result: { timeBlockIds } });
    return { timeBlockIds, queued: true as const, replayed: false };
  });
}
