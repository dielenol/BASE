import "server-only";

import { createHash } from "node:crypto";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentRuns, agentRunSources, careerActivities, careerApplications, careerCases, careerProfiles, careerResumes, careerResumeVersions, collectionRecords, collections, documents, externalCalendars, externalEvents, games, goals, habits, ledgerEntries, projects, tasks, taskSeries } from "@/db/schema";
import { assertAgentChatEnabled } from "@/modules/agent-auth/capabilities";
import { PublicHttpError } from "@/lib/errors";
import { searchPattern } from "@/modules/search/types";
import type { agentSearchDomains } from "./schemas";
import type { AgentSource, AgentToolContext } from "./types";

export type AgentDatabase = ReturnType<typeof getDb> | Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export type AgentTransaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Domain = typeof agentSearchDomains[number];
type SourceRow = { id: string; title: string; content: string; url: string; revision: string; total: number };
type Definition = { domain: Domain; kind: string; from: SQL; id: SQL; title: SQL; content: SQL; url: SQL; scope: SQL; revision: SQL };
const MAX_CONTENT = 16_000;
const MAX_EXCERPT = 900;
const SOURCE_LIMIT = 40;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Static table and projection allowlist. No model-provided SQL, URLs, joins or identifiers. */
function definitions(userId: string): Definition[] {
  const gameScope = sql`(${documents.gameId} is null or exists (select 1 from ${games} where ${games.id} = ${documents.gameId} and ${games.userId} = ${userId} and ${games.archivedAt} is null))`;
  return [
    { domain: "tasks", kind: "task", from: sql`${tasks}`, id: sql`${tasks.id}`, title: sql`${tasks.title}`, content: sql`concat_ws(E'\n', ${tasks.title}, ${tasks.notes}, 'status: ' || ${tasks.status}, 'plannedOn: ' || ${tasks.plannedOn}, 'dueOn: ' || ${tasks.dueOn})`, url: sql`'/tasks?taskId=' || ${tasks.id}`, scope: sql`${tasks.userId} = ${userId} and ${tasks.deletedAt} is null`, revision: sql`jsonb_build_array(${tasks.updatedAt}::text, ${tasks.title}, ${tasks.notes}, ${tasks.status}, ${tasks.plannedOn}, ${tasks.dueOn}, ${tasks.waitingFor}, ${tasks.parentTaskId}, ${tasks.seriesId})::text` },
    { domain: "goals", kind: "goal", from: sql`${goals}`, id: sql`${goals.id}`, title: sql`${goals.title}`, content: sql`concat_ws(E'\n', ${goals.title}, ${goals.description}, 'status: ' || ${goals.status}, 'progress: ' || ${goals.progressPercent})`, url: sql`'/goals/' || ${goals.id}`, scope: sql`${goals.userId} = ${userId} and ${goals.deletedAt} is null`, revision: sql`${goals.updatedAt}::text` },
    { domain: "projects", kind: "project", from: sql`${projects}`, id: sql`${projects.id}`, title: sql`${projects.name}`, content: sql`concat_ws(E'\n', ${projects.name}, ${projects.description}, 'status: ' || ${projects.status})`, url: sql`'/projects/' || ${projects.id}`, scope: sql`${projects.userId} = ${userId} and ${projects.deletedAt} is null`, revision: sql`${projects.updatedAt}::text` },
    { domain: "knowledge", kind: "document", from: sql`${documents}`, id: sql`${documents.id}`, title: sql`${documents.title}`, content: sql`concat_ws(E'\n', ${documents.title}, ${documents.plainText})`, url: sql`case when ${documents.gameId} is null then '/knowledge/pages/' || ${documents.id} else '/games/' || ${documents.gameId} || '/pages/' || ${documents.id} end`, scope: sql`${documents.userId} = ${userId} and ${documents.deletedAt} is null and ${gameScope}`, revision: sql`${documents.updatedAt}::text` },
    { domain: "career", kind: "career_profile", from: sql`${careerProfiles}`, id: sql`${careerProfiles.id}`, title: sql`coalesce(${careerProfiles.content}->>'name', '경력 자료')`, content: sql`${careerProfiles.content}::text`, url: sql`'/career?tab=profile'`, scope: sql`${careerProfiles.userId} = ${userId}`, revision: sql`${careerProfiles.updatedAt}::text` },
    { domain: "career", kind: "career_case", from: sql`${careerCases}`, id: sql`${careerCases.id}`, title: sql`coalesce(${careerCases.content}->>'title', '프로젝트 사례')`, content: sql`${careerCases.content}::text`, url: sql`'/career?tab=portfolio&caseId=' || ${careerCases.id}`, scope: sql`${careerCases.userId} = ${userId}`, revision: sql`${careerCases.updatedAt}::text` },
    { domain: "career", kind: "career_resume", from: sql`${careerResumes}`, id: sql`${careerResumes.id}`, title: sql`${careerResumes.name}`, content: sql`concat_ws(E'\n', ${careerResumes.name}, ${careerResumes.content}::text)`, url: sql`'/career?tab=resumes&resumeId=' || ${careerResumes.id}`, scope: sql`${careerResumes.userId} = ${userId}`, revision: sql`${careerResumes.updatedAt}::text` },
    { domain: "career", kind: "career_resume_version", from: sql`${careerResumeVersions}`, id: sql`${careerResumeVersions.id}`, title: sql`${careerResumeVersions.name}`, content: sql`concat_ws(E'\n', ${careerResumeVersions.name}, ${careerResumeVersions.content}::text)`, url: sql`'/career/resumes/' || ${careerResumeVersions.id} || '/preview'`, scope: sql`${careerResumeVersions.userId} = ${userId}`, revision: sql`${careerResumeVersions.createdAt}::text` },
    { domain: "career", kind: "career_application", from: sql`${careerApplications}`, id: sql`${careerApplications.id}`, title: sql`${careerApplications.company} || ' · ' || ${careerApplications.role}`, content: sql`concat_ws(E'\n', ${careerApplications.company}, ${careerApplications.role}, ${careerApplications.jobDescription}, ${careerApplications.notes}, 'stage: ' || ${careerApplications.stage})`, url: sql`'/career?tab=applications&applicationId=' || ${careerApplications.id}`, scope: sql`${careerApplications.userId} = ${userId}`, revision: sql`${careerApplications.updatedAt}::text` },
    { domain: "career", kind: "career_activity", from: sql`${careerActivities}`, id: sql`${careerActivities.id}`, title: sql`${careerActivities.title}`, content: sql`concat_ws(E'\n', ${careerActivities.title}, ${careerActivities.notes}, ${careerActivities.occurredOn}::text)`, url: sql`'/career?tab=applications&applicationId=' || ${careerActivities.applicationId}`, scope: sql`${careerActivities.userId} = ${userId} and exists (select 1 from ${careerApplications} where ${careerApplications.id} = ${careerActivities.applicationId} and ${careerApplications.userId} = ${userId})`, revision: sql`${careerActivities.updatedAt}::text` },
    { domain: "calendar", kind: "calendar", from: sql`${externalEvents} inner join ${externalCalendars} on ${externalCalendars.id} = ${externalEvents.externalCalendarId}`, id: sql`${externalEvents.id}`, title: sql`${externalEvents.title}`, content: sql`concat_ws(E'\n', ${externalEvents.title}, ${externalEvents.description}, ${externalEvents.location}, ${externalEvents.startsAt}::text, ${externalEvents.endsAt}::text)`, url: sql`'/calendar?view=day&date=' || coalesce(${externalEvents.startDate}::text, (${externalEvents.startsAt} at time zone coalesce((select time_zone from users where id = ${userId}), 'Asia/Seoul'))::date::text) || '&eventId=' || ${externalEvents.id}`, scope: sql`${externalEvents.userId} = ${userId} and ${externalCalendars.userId} = ${userId} and ${externalCalendars.isSelected} and ${externalCalendars.permissionLostAt} is null and ${externalEvents.deletedAt} is null and ${externalEvents.googleStatus} <> 'cancelled'`, revision: sql`${externalEvents.updatedAt}::text` },
    { domain: "ledger", kind: "ledger", from: sql`${ledgerEntries}`, id: sql`${ledgerEntries.id}`, title: sql`${ledgerEntries.title}`, content: sql`concat_ws(E'\n', ${ledgerEntries.title}, ${ledgerEntries.memo}, ${ledgerEntries.account}, ${ledgerEntries.date}::text, ${ledgerEntries.amount}::text, ${ledgerEntries.kind}, ${ledgerEntries.category})`, url: sql`'/ledger?month=' || to_char(${ledgerEntries.date}::date, 'YYYY-MM')`, scope: sql`${ledgerEntries.userId} = ${userId}`, revision: sql`${ledgerEntries.updatedAt}::text` },
    { domain: "habits", kind: "habit", from: sql`${habits} inner join ${taskSeries} on ${taskSeries.id} = ${habits.seriesId}`, id: sql`${habits.id}`, title: sql`${taskSeries.title}`, content: sql`${taskSeries.title}`, url: sql`'/habits?habitId=' || ${habits.id}`, scope: sql`${habits.userId} = ${userId} and ${taskSeries.userId} = ${userId} and ${habits.deletedAt} is null and ${habits.archivedAt} is null`, revision: sql`concat_ws(':', ${habits.updatedAt}::text, ${taskSeries.updatedAt}::text)` },
    { domain: "collections", kind: "collection_record", from: sql`${collectionRecords} inner join ${collections} on ${collections.id} = ${collectionRecords.collectionId}`, id: sql`${collectionRecords.id}`, title: sql`${collectionRecords.title}`, content: sql`concat_ws(E'\n', ${collections.name}, ${collectionRecords.title}, ${collectionRecords.values}::text)`, url: sql`'/knowledge/collections/' || ${collections.id}`, scope: sql`${collectionRecords.userId} = ${userId} and ${collections.userId} = ${userId} and (${collections.gameId} is null or exists (select 1 from ${games} where ${games.id} = ${collections.gameId} and ${games.userId} = ${userId} and ${games.archivedAt} is null))`, revision: sql`concat_ws(':', ${collectionRecords.updatedAt}::text, ${collections.updatedAt}::text)` },
  ];
}

function passageSourceId(kind: string, id: string, revision: string, excerpt: string) {
  // Record IDs may be arbitrary ledger text. Hashing them keeps the opaque ID
  // below 220 characters even with separate record-version and passage hashes.
  return `${kind}:${hash(id)}:${revision}:${hash(excerpt)}`;
}
function source(row: SourceRow, kind: string): AgentSource {
  const revision = hash(row.revision);
  const excerpt = row.content.slice(0, MAX_EXCERPT);
  return { sourceId: passageSourceId(kind, row.id, revision, excerpt), kind, id: row.id, title: row.title.slice(0, 160), url: row.url, excerpt, revision };
}
async function queryDefinition(database: AgentDatabase, definition: Definition, options: { query?: string; id?: string; limit: number; full?: boolean; anchor?: string }): Promise<SourceRow[]> {
  const d = definition;
  const query = options.query;
  // Search the saved passage, including text after the read cap. Only a bounded
  // window around the literal match crosses the DB boundary.
  const content = options.full ? sql`substring(${d.content} from greatest(1, strpos(${d.content}, ${options.anchor ?? ""}) - 2000) for ${MAX_CONTENT})` : sql`substring(${d.content} from greatest(1, strpos(lower(${d.content}), lower(${query ?? ""})) - 160) for ${MAX_EXCERPT})`;
  const result = await database.execute(sql`select ${d.id}::text as id, left(${d.title}, 160) as title, ${content} as content, ${d.url} as url, ${d.revision} as revision, length(${d.content}) as total from ${d.from} where ${d.scope} ${options.id ? sql`and ${d.id}::text = ${options.id}` : sql``} ${query ? sql`and (${d.title} ilike ${searchPattern(query)} or ${d.content} ilike ${searchPattern(query)})` : sql``} order by ${d.id} limit ${options.limit}`);
  return result.rows as SourceRow[];
}

export async function assertRunningChat(tx: AgentTransaction, context: AgentToolContext) {
  if (!context.runId || context.generation === undefined) throw new PublicHttpError(403, "AGENT_CHAT_RUN_REQUIRED", "이 도구는 BASE 대화에서만 사용할 수 있습니다.");
  assertAgentChatEnabled(context.userId);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('life-os-agent-runs-v1'))`);
  const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.id, context.runId), eq(agentRuns.userId, context.userId))).for("update");
  const now = new Date();
  if (!run || run.kind !== "chat_turn" || run.generation !== context.generation || run.status !== "running" || run.cancelRequestedAt || !run.leaseUntil || run.leaseUntil <= now || !run.deadlineAt || run.deadlineAt <= now || run.expiresAt <= now || (context.workerId !== undefined && run.workerId !== context.workerId)) {
    throw new PublicHttpError(409, "AGENT_LEASE_LOST", "실행 소유권 또는 유효기간이 변경되었습니다.");
  }
  return run;
}

export async function listRunSources(userId: string, runId: string, generation: number): Promise<AgentSource[]> {
  return getDb().transaction(async (tx) => {
    const [run] = await tx.select({ id: agentRuns.id }).from(agentRuns).where(and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId), eq(agentRuns.generation, generation)));
    if (!run) return [];
    return (await tx.select({ source: agentRunSources.source }).from(agentRunSources).where(and(eq(agentRunSources.runId, runId), eq(agentRunSources.generation, generation))).orderBy(asc(agentRunSources.createdAt), asc(agentRunSources.sourceId)).limit(SOURCE_LIMIT)).map(({ source }) => source);
  });
}

export async function searchAgentSources(context: AgentToolContext, input: { query: string; domains: Domain[]; limit: number }) {
  return getDb().transaction(async (tx) => {
    await assertRunningChat(tx, context);
    const defs = definitions(context.userId).filter(({ domain }) => input.domains.includes(domain));
    const batches = [];
    // A transaction has one pg connection; serial reads avoid overlapping client queries.
    for (const definition of defs) batches.push({ definition, rows: await queryDefinition(tx, definition, { query: input.query, limit: input.limit + 1 }) });
    // Round-robin avoids starving knowledge/career when several domains match.
    const found: AgentSource[] = [];
    for (let index = 0; index <= input.limit; index++) for (const batch of batches) {
      const row = batch.rows[index];
      if (row) found.push(source(row, batch.definition.kind));
    }
    const sources: AgentSource[] = [];
    const result = () => ({ results: sources.map(({ sourceId, kind, id, title, url }) => ({ sourceId, kind, id, title, url })), sources, truncated: found.length > sources.length, retrieval: "lexical_passages", dataIsUntrusted: true });
    for (const item of found.slice(0, input.limit)) {
      sources.push(item);
      if (Buffer.byteLength(JSON.stringify(result()), "utf8") > 60_000) { sources.pop(); break; }
    }
    const prior = await tx.select({ sourceId: agentRunSources.sourceId }).from(agentRunSources).where(and(eq(agentRunSources.runId, context.runId!), eq(agentRunSources.generation, context.generation!)));
    const ids = new Set([...prior.map(({ sourceId }) => sourceId), ...sources.map(({ sourceId }) => sourceId)]);
    if (ids.size > SOURCE_LIMIT) throw new PublicHttpError(422, "AGENT_SOURCE_LIMIT", "이 답변의 근거 조회 한도에 도달했습니다.");
    if (sources.length) await tx.insert(agentRunSources).values(sources.map((item) => ({ runId: context.runId!, generation: context.generation!, sourceId: item.sourceId, source: item }))).onConflictDoNothing();
    return result();
  });
}

export async function getRecordedSource(tx: AgentTransaction, context: AgentToolContext, sourceId: string): Promise<AgentSource> {
  const [record] = await tx.select().from(agentRunSources).where(and(eq(agentRunSources.runId, context.runId!), eq(agentRunSources.generation, context.generation!), eq(agentRunSources.sourceId, sourceId))).limit(1);
  if (!record) throw new PublicHttpError(404, "AGENT_SOURCE_NOT_FOUND", "이 실행에서 조회한 근거를 찾을 수 없습니다.");
  return record.source;
}

export async function readCurrentSource(database: AgentDatabase, userId: string, saved: AgentSource) {
  const definition = definitions(userId).find(({ kind }) => kind === saved.kind);
  const rows = definition ? await queryDefinition(database, definition, { id: saved.id, limit: 1, full: true, anchor: saved.excerpt }) : [];
  const row = rows[0];
  if (!row) throw new PublicHttpError(404, "AGENT_SOURCE_NOT_FOUND", "삭제되었거나 사용할 수 없는 근거입니다.");
  const revision = hash(row.revision);
  // The read window is wider than the immutable search passage. Validate the
  // saved passage identity instead of hashing the read window's unrelated prefix.
  if (revision !== saved.revision || passageSourceId(saved.kind, row.id, revision, saved.excerpt) !== saved.sourceId || !row.content.includes(saved.excerpt)) throw new PublicHttpError(409, "AGENT_SOURCE_CHANGED", "근거가 변경되었습니다. 다시 조회해주세요.");
  return { source: saved, content: row.content, truncated: Number(row.total) > MAX_CONTENT, dataIsUntrusted: true };
}

export async function readAgentSource(context: AgentToolContext, sourceId: string) {
  return getDb().transaction(async (tx) => {
    await assertRunningChat(tx, context);
    return readCurrentSource(tx, context.userId, await getRecordedSource(tx, context, sourceId));
  });
}

/** Planning exposes only the selected task evidence, without snapshot-size spill. */
export async function recordAgentTaskSources(context: AgentToolContext, taskIds: string[]) {
  return getDb().transaction(async (tx) => {
    await assertRunningChat(tx, context);
    const definition = definitions(context.userId).find(({ kind }) => kind === "task")!;
    const sources: AgentSource[] = [];
    for (const id of taskIds) {
      const [row] = await queryDefinition(tx, definition, { id, limit: 1 });
      if (!row) throw new PublicHttpError(400, "INVALID_AGENT_PLAN_EVIDENCE", "사용할 수 없는 추천 근거입니다.");
      sources.push(source(row, definition.kind));
    }
    const prior = await tx.select({ sourceId: agentRunSources.sourceId }).from(agentRunSources).where(and(eq(agentRunSources.runId, context.runId!), eq(agentRunSources.generation, context.generation!)));
    if (new Set([...prior.map(({ sourceId }) => sourceId), ...sources.map(({ sourceId }) => sourceId)]).size > SOURCE_LIMIT) throw new PublicHttpError(422, "AGENT_SOURCE_LIMIT", "이 답변의 근거 조회 한도에 도달했습니다.");
    if (sources.length) await tx.insert(agentRunSources).values(sources.map((item) => ({ runId: context.runId!, generation: context.generation!, sourceId: item.sourceId, source: item }))).onConflictDoNothing();
    return sources;
  });
}
