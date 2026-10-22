import "server-only";

import { createHash } from "node:crypto";
import { addDays, format, parseISO } from "date-fns";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, notInArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, goals, googleConnections, tasks, taskSeries, users } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { startOfZonedDay } from "@/lib/time-zone";
import { getDateKey } from "@/modules/tasks/domain";
import { getNextSeriesOccurrence } from "@/modules/tasks/recurrence-rule";
import { searchPattern } from "@/modules/search/types";
import { agentSearchDomains, agentToolSchemas, type AgentToolName } from "./schemas";
import { readAgentSource, recordAgentTaskSources, searchAgentSources } from "./retrieval";
import { proposeAgentAction } from "@/modules/agent-actions/repository";
import type { AgentFreshness, AgentGoal, AgentTask, AgentToolContext, TodayContext } from "./types";

type Database = ReturnType<typeof getDb>;
type ReadDatabase = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];
const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_TITLE_LENGTH = 160;
const TASK_LIMIT = 30;
const GOAL_LIMIT = 15;
const EVENT_LIMIT = 30;
const SERIES_LIMIT = 100;
const ROOT_LIMIT = 300;
const CALENDAR_LIMIT = 50;
const CALENDAR_MAX_AGE_MS = 30 * 60_000;
const closedStatuses: Array<typeof tasks.$inferSelect.status> = ["done", "canceled", "skipped"];
const taskProjection = {
  id: tasks.id, title: tasks.title, status: tasks.status, priority: tasks.priority,
  dueOn: tasks.dueOn, plannedOn: tasks.plannedOn, durationMinutes: tasks.durationMinutes,
};
const goalProjection = { id: goals.id, title: goals.title, status: goals.status, progressPercent: goals.progressPercent, dueOn: goals.dueOn };
const title = (value: string) => value.slice(0, MAX_TITLE_LENGTH);
const taskDto = (row: Omit<AgentTask, "url">): AgentTask => ({ ...row, title: title(row.title), url: `/tasks?taskId=${row.id}` });
const goalDto = (row: Omit<AgentGoal, "url">): AgentGoal => ({ ...row, title: title(row.title), url: `/goals/${row.id}` });
const nextDate = (date: string) => format(addDays(parseISO(date), 1), "yyyy-MM-dd");
function assertPayload<T>(result: T): T {
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > MAX_PAYLOAD_BYTES) {
    throw new PublicHttpError(422, "AGENT_TOOL_RESULT_TOO_LARGE", "조회 결과가 너무 큽니다. 범위를 줄여주세요.");
  }
  return result;
}
async function getUser(database: ReadDatabase, userId: string) {
  // The ID is supplied by the authenticated server context, never tool arguments.
  const [user] = await database.select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new PublicHttpError(404, "USER_NOT_FOUND", "사용자를 찾을 수 없습니다.");
  return user;
}

/** Check persisted recurrence state without calling preparation or repair routines. */
async function recurringWarnings(database: ReadDatabase, userId: string, now: Date): Promise<string[]> {
  const seriesRows = await database.select({
    id: taskSeries.id, rrule: taskSeries.rrule, startsAt: taskSeries.startsAt,
    timeZone: taskSeries.timeZone, nextOccurrenceAt: taskSeries.nextOccurrenceAt,
    generatedThrough: taskSeries.generatedThrough,
  }).from(taskSeries).where(and(eq(taskSeries.userId, userId), eq(taskSeries.isActive, true)))
    .orderBy(asc(taskSeries.id)).limit(SERIES_LIMIT + 1);
  if (seriesRows.length > SERIES_LIMIT) return ["반복 규칙 조회 한도를 초과해 최신성을 확인할 수 없습니다."];
  if (!seriesRows.length) return [];
  const roots = await database.select({
    seriesId: tasks.seriesId, plannedOn: tasks.plannedOn, seriesOccurrenceAt: tasks.seriesOccurrenceAt,
  }).from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.seriesId, seriesRows.map(({ id }) => id)),
    isNull(tasks.parentTaskId), isNull(tasks.deletedAt), notInArray(tasks.status, closedStatuses)))
    .orderBy(asc(tasks.id)).limit(ROOT_LIMIT + 1);
  if (roots.length > ROOT_LIMIT) return ["저장된 반복 회차 조회 한도를 초과해 최신성을 확인할 수 없습니다."];
  try {
    for (const series of seriesRows) {
      const today = getDateKey(now, series.timeZone);
      const open = roots.filter((root) => root.seriesId === series.id);
      if (open.length > 1 || series.generatedThrough !== null) return ["반복 작업의 정상 갱신이 필요합니다. BASE에서 새로고침한 뒤 다시 요청해주세요."];
      const root = open[0];
      if (!root?.seriesOccurrenceAt) {
        const expected = getNextSeriesOccurrence({ ...series, after: new Date(startOfZonedDay(today, series.timeZone).getTime() - 1) });
        if (series.nextOccurrenceAt || expected) return ["필요한 반복 회차가 저장되지 않았습니다. BASE에서 새로고침한 뒤 다시 요청해주세요."];
        continue;
      }
      const occurrenceOn = getDateKey(root.seriesOccurrenceAt, series.timeZone);
      if (occurrenceOn < today && root.plannedOn !== today) return ["반복 작업의 날짜 갱신이 필요합니다. BASE에서 새로고침한 뒤 다시 요청해주세요."];
      const after = root.plannedOn && root.plannedOn > occurrenceOn
        ? new Date(startOfZonedDay(nextDate(root.plannedOn), series.timeZone).getTime() - 1)
        : root.seriesOccurrenceAt;
      const expectedNext = getNextSeriesOccurrence({ ...series, after });
      if (expectedNext?.getTime() !== series.nextOccurrenceAt?.getTime()) return ["반복 규칙과 저장된 회차가 일치하지 않습니다. BASE에서 새로고침해주세요."];
    }
  } catch {
    return ["반복 규칙의 최신성을 확인할 수 없습니다. BASE에서 반복 설정을 확인해주세요."];
  }
  return [];
}

export async function getTodayContext(userId: string, now = new Date()): Promise<TodayContext> {
  return getDb().transaction(async (database) => {
    const user = await getUser(database, userId);
    const date = getDateKey(now, user.timeZone);
    const startsAt = startOfZonedDay(date, user.timeZone);
    const endsAt = startOfZonedDay(nextDate(date), user.timeZone);
    const taskRows = await database.select(taskProjection).from(tasks).where(and(
      eq(tasks.userId, userId), isNull(tasks.deletedAt), notInArray(tasks.status, closedStatuses),
      or(isNull(tasks.plannedOn), lte(tasks.plannedOn, date), lte(tasks.dueOn, date)),
    )).orderBy(desc(tasks.priority), asc(tasks.dueOn), asc(tasks.id)).limit(TASK_LIMIT + 1);
    const goalRows = await database.select(goalProjection).from(goals).where(and(
      eq(goals.userId, userId), isNull(goals.deletedAt), eq(goals.status, "active"),
    )).orderBy(asc(goals.id)).limit(GOAL_LIMIT + 1);
    const calendars = await database.select({
      id: externalCalendars.id, syncState: externalCalendars.syncState, syncError: externalCalendars.syncError,
      permissionLostAt: externalCalendars.permissionLostAt, lastSyncedAt: externalCalendars.lastSyncedAt,
      accessRole: externalCalendars.accessRole,
    }).from(externalCalendars).where(and(eq(externalCalendars.userId, userId), eq(externalCalendars.isSelected, true)))
      .orderBy(asc(externalCalendars.id)).limit(CALENDAR_LIMIT + 1);
    const eventRows = await database.select({
      id: externalEvents.id, title: externalEvents.title, startsAt: externalEvents.startsAt,
      endsAt: externalEvents.endsAt, syncState: externalEvents.syncState, recoveryRequired: externalEvents.recoveryRequired,
    }).from(externalEvents).innerJoin(externalCalendars, and(
      eq(externalEvents.externalCalendarId, externalCalendars.id), eq(externalCalendars.userId, userId), eq(externalCalendars.isSelected, true),
    )).where(and(eq(externalEvents.userId, userId), isNull(externalEvents.deletedAt),
      lt(externalEvents.startsAt, endsAt), gt(externalEvents.endsAt, startsAt)))
      .orderBy(asc(externalEvents.startsAt), asc(externalEvents.id)).limit(EVENT_LIMIT + 1);
    const [connection] = await database.select({ userId: googleConnections.userId }).from(googleConnections).where(eq(googleConnections.userId, userId)).limit(1);
    const [unresolvedIntent] = await database.select({ id: calendarMutationQueue.id }).from(calendarMutationQueue)
      .where(and(eq(calendarMutationQueue.userId, userId), notInArray(calendarMutationQueue.status, ["succeeded", "canceled"]))).limit(1);
    const warnings = await recurringWarnings(database, userId, now);
    if (!connection) warnings.push("Calendar 연결이 없어 최신 일정을 확인할 수 없습니다.");
    if (unresolvedIntent) warnings.push("아직 반영되지 않은 Calendar 변경이 있습니다. 동기화 상태를 확인해주세요.");
    if (!calendars.length) warnings.push("선택된 Calendar가 없어 오늘 일정의 완전성을 확인할 수 없습니다.");
    if (calendars.length > CALENDAR_LIMIT) warnings.push("Calendar 조회 한도를 초과했습니다.");
    if (calendars.some((calendar) => calendar.syncState !== "synced" || calendar.syncError || calendar.permissionLostAt
      || !["owner", "writer", "reader"].includes(calendar.accessRole)
      || !calendar.lastSyncedAt || calendar.lastSyncedAt.getTime() > now.getTime()
      || now.getTime() - calendar.lastSyncedAt.getTime() > CALENDAR_MAX_AGE_MS)) {
      warnings.push("Calendar 동기화가 지연되었거나 권한 확인이 필요합니다. BASE에서 동기화한 뒤 다시 요청해주세요.");
    }
    if (eventRows.some((event) => event.syncState !== "synced" || event.recoveryRequired)) warnings.push("일부 일정의 동기화 또는 복구 확인이 필요합니다.");
    if (taskRows.length > TASK_LIMIT || goalRows.length > GOAL_LIMIT || eventRows.length > EVENT_LIMIT) warnings.push("조회 한도로 일부 항목이 생략되어 전체 계획을 추천할 수 없습니다.");
    if ([...taskRows, ...goalRows, ...eventRows].some((row) => row.title.length > MAX_TITLE_LENGTH)) warnings.push("긴 제목 일부가 생략되었습니다. 원본 링크에서 내용을 확인해주세요.");
    const data = {
      timeZone: user.timeZone, date,
      freshness: { complete: warnings.length === 0, warnings },
      tasks: taskRows.slice(0, TASK_LIMIT).map(taskDto),
      goals: goalRows.slice(0, GOAL_LIMIT).map(goalDto),
      events: eventRows.slice(0, EVENT_LIMIT).map((row) => ({ id: row.id, title: title(row.title),
        startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), url: `/calendar?view=day&date=${date}&eventId=${row.id}` })),
    };
    // Fingerprint excludes the fetch timestamp so unchanged reads remain comparable.
    return assertPayload({ asOf: now.toISOString(), ...data, fingerprint: createHash("sha256").update(JSON.stringify(data)).digest("hex") });
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function callAgentTool(context: AgentToolContext, name: string, args: unknown): Promise<unknown> {
  if (!Object.hasOwn(agentToolSchemas, name)) throw new PublicHttpError(404, "AGENT_TOOL_NOT_FOUND", "사용할 수 없는 도구입니다.");
  if (context.allowedTools && !context.allowedTools.includes(name)) throw new PublicHttpError(403, "AGENT_TOOL_FORBIDDEN", "허용되지 않은 도구입니다.");
  const toolName = name as AgentToolName;
  const parsed = agentToolSchemas[toolName].safeParse(args);
  if (!parsed.success) throw new PublicHttpError(400, "INVALID_AGENT_TOOL_ARGUMENTS", "도구 입력이 올바르지 않습니다.");
  const userId = context.userId;
  const runBound = Boolean(context.runId && context.generation !== undefined);
  if (!runBound && (toolName === "read_source" || toolName === "propose_action")) throw new PublicHttpError(403, "AGENT_CHAT_RUN_REQUIRED", "이 도구는 BASE 대화에서만 사용할 수 있습니다.");
  if (toolName === "read_source") return readAgentSource(context, agentToolSchemas.read_source.parse(args).sourceId);
  if (toolName === "propose_action") return proposeAgentAction(context, args);
  if (toolName === "get_today_context") {
    const snapshot = await getTodayContext(userId);
    if (!runBound) return snapshot;
    const sources = await recordAgentTaskSources(context, snapshot.tasks.map(({ id }) => id));
    return assertPayload({ ...snapshot, sources: sources.map(({ sourceId, kind, id }) => ({ sourceId, kind, id })) });
  }
  await getUser(getDb(), userId);
  switch (toolName) {
    case "list_tasks": {
      const input = agentToolSchemas.list_tasks.parse(args);
      const pageSize = runBound ? Math.min(30, input.limit) : input.limit;
      const rows = await getDb().select(taskProjection).from(tasks).where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt),
        input.status ? eq(tasks.status, input.status) : undefined,
        input.from && input.to ? or(and(gte(tasks.plannedOn, input.from), lte(tasks.plannedOn, input.to)), and(gte(tasks.dueOn, input.from), lte(tasks.dueOn, input.to))) : undefined,
      )).orderBy(desc(tasks.priority), asc(tasks.id)).limit(pageSize + 1).offset(input.offset);
      const warnings = await recurringWarnings(getDb(), userId, new Date());
      if (rows.length > pageSize) warnings.push("조회 한도로 일부 항목이 생략되었습니다.");
      if (rows.some((row) => row.title.length > MAX_TITLE_LENGTH)) warnings.push("긴 제목 일부가 생략되었습니다.");
      const page = rows.slice(0, pageSize);
      return assertPayload({ tasks: page.map(taskDto), nextOffset: rows.length > pageSize ? input.offset + pageSize : null,
        freshness: { complete: warnings.length === 0, warnings } satisfies AgentFreshness,
        ...(runBound ? { sources: (await recordAgentTaskSources(context, page.map(({ id }) => id))).map(({ sourceId, kind, id }) => ({ sourceId, kind, id })) } : {}) });
    }
    case "list_goals": {
      const input = agentToolSchemas.list_goals.parse(args);
      const rows = await getDb().select(goalProjection).from(goals).where(and(eq(goals.userId, userId), isNull(goals.deletedAt), input.status ? eq(goals.status, input.status) : undefined))
        .orderBy(asc(goals.id)).limit(input.limit + 1).offset(input.offset);
      return assertPayload({ goals: rows.slice(0, input.limit).map(goalDto), nextOffset: rows.length > input.limit ? input.offset + input.limit : null });
    }
    case "search_workspace": {
      const input = agentToolSchemas.search_workspace.parse(args);
      if (runBound) return assertPayload(await searchAgentSources(context, { ...input, domains: args && typeof args === "object" && Object.hasOwn(args, "domains") ? input.domains : [...agentSearchDomains] }));
      if (input.domains.some((domain) => domain !== "tasks" && domain !== "goals")) throw new PublicHttpError(400, "INVALID_AGENT_TOOL_ARGUMENTS", "외부 연동에서 허용되지 않은 검색 영역입니다.");
      const pattern = searchPattern(input.query);
      const taskRows = input.domains.includes("tasks") ? await getDb().select({ id: tasks.id, title: tasks.title }).from(tasks)
        .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), ilike(tasks.title, pattern))).orderBy(asc(tasks.id)).limit(input.limit + 1) : [];
      const goalRows = input.domains.includes("goals") ? await getDb().select({ id: goals.id, title: goals.title }).from(goals)
        .where(and(eq(goals.userId, userId), isNull(goals.deletedAt), ilike(goals.title, pattern))).orderBy(asc(goals.id)).limit(input.limit + 1) : [];
      const results = [
        ...taskRows.map((row) => ({ id: row.id, title: title(row.title), kind: "task" as const, url: `/tasks?taskId=${row.id}` })),
        ...goalRows.map((row) => ({ id: row.id, title: title(row.title), kind: "goal" as const, url: `/goals/${row.id}` })),
      ];
      return assertPayload({ results: results.slice(0, input.limit), truncated: results.length > input.limit });
    }
    case "propose_plan": {
      const input = agentToolSchemas.propose_plan.parse(args);
      const snapshot = await getTodayContext(userId);
      // Re-read owner-scoped evidence even when the caller previously fetched it.
      const rows = await getDb().select(taskProjection).from(tasks).where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt),
        notInArray(tasks.status, closedStatuses), inArray(tasks.id, input.recommendations.map(({ taskId }) => taskId))));
      if (rows.length !== input.recommendations.length) throw new PublicHttpError(400, "INVALID_AGENT_PLAN_EVIDENCE", "추천 근거로 사용할 수 없는 작업이 포함되어 있습니다.");
      if (!snapshot.freshness.complete) return { ...snapshot, recommendations: [], deferred: true };
      const byId = new Map(rows.map((row) => [row.id, row]));
      if (input.recommendations.some(({ taskId }) => !snapshot.tasks.some((task) => task.id === taskId && JSON.stringify(task) === JSON.stringify(taskDto(byId.get(taskId)!))))) {
        throw new PublicHttpError(400, "INVALID_AGENT_PLAN_EVIDENCE", "오늘 조회한 작업만 추천할 수 있습니다.");
      }
      if (runBound) await recordAgentTaskSources(context, input.recommendations.map(({ taskId }) => taskId));
      return assertPayload({ asOf: snapshot.asOf, fingerprint: snapshot.fingerprint, freshness: snapshot.freshness,
        recommendations: input.recommendations.map(({ taskId, reason }) => ({ task: taskDto(byId.get(taskId)!), reason })), deferred: false });
    }
  }
}
