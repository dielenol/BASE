import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { collections, collectionRecords, documents, externalCalendars, externalEvents, games, goals, habits, ledgerEntries, projects, tasks, taskSeries } from "@/db/schema";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";
import { GAME_KEYS } from "@/modules/game-hub/types";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { getAccountingMonthKey } from "@/modules/ledger/domain";
import { getDateKey } from "@/modules/tasks/domain";
import { learningSearchMetadata } from "@/modules/search/learning-metadata";
import { searchPattern, type SearchKind, type SearchPage, type SearchResult } from "@/modules/search/types";

type Options = { type?: SearchKind | "all"; offset?: number; limit?: number; timeZone?: string };
export async function searchWorkspacePage(userId: string, query: string, options: Options = {}): Promise<SearchPage> {
  if (!query.trim()) return { results: [], nextOffset: null };
  const pattern = searchPattern(query);
  const db = getDb();
  const offset = Math.min(10_000, Math.max(0, options.offset ?? 0));
  const limit = Math.min(30, Math.max(1, options.limit ?? 12));
  const wanted = (kind: SearchKind) => !options.type || options.type === "all" || options.type === kind;
  const batches = await Promise.all([
    wanted("task") ? db.select({ id: tasks.id, title: tasks.title }).from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), or(ilike(tasks.title, pattern), ilike(tasks.notes, pattern))))
      .orderBy(desc(tasks.updatedAt), asc(tasks.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.map((row): SearchResult => ({ ...row, kind: "task", href: `/tasks?taskId=${row.id}` }))) : [],
    wanted("project") ? db.select({ id: projects.id, title: projects.name }).from(projects)
      .where(and(eq(projects.userId, userId), isNull(projects.deletedAt), or(ilike(projects.name, pattern), ilike(projects.description, pattern))))
      .orderBy(desc(projects.updatedAt), asc(projects.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.map((row): SearchResult => ({ ...row, kind: "project", href: `/projects/${row.id}` }))) : [],
    wanted("document") ? db.select({ id: documents.id, title: documents.title, gameId: documents.gameId }).from(documents)
      .leftJoin(games, eq(games.id, documents.gameId))
      .where(and(eq(documents.userId, userId), isNull(documents.deletedAt),
        or(isNull(documents.gameId), and(eq(games.userId, userId), isNull(games.archivedAt))),
        or(ilike(documents.title, pattern), ilike(documents.plainText, pattern))))
      .orderBy(desc(documents.updatedAt), asc(documents.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.map((row): SearchResult => ({ id: row.id, title: row.title, kind: "document", href: knowledgeDocumentHref(row) }))) : [],
    wanted("calendar") ? db.select({ id: externalEvents.id, title: externalEvents.title, startsAt: externalEvents.startsAt, startDate: externalEvents.startDate, allDay: externalEvents.allDay, calendar: externalCalendars.name }).from(externalEvents)
      .innerJoin(externalCalendars, eq(externalCalendars.id, externalEvents.externalCalendarId))
      .where(and(eq(externalEvents.userId, userId), eq(externalCalendars.userId, userId), eq(externalCalendars.isSelected, true), isNull(externalCalendars.permissionLostAt), isNull(externalEvents.deletedAt), ne(externalEvents.googleStatus, "cancelled"),
        or(ilike(externalEvents.title, pattern), ilike(externalEvents.description, pattern), ilike(externalEvents.location, pattern))))
      .orderBy(desc(externalEvents.updatedAt), asc(externalEvents.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.map((row): SearchResult => { const date = row.allDay && row.startDate ? row.startDate : getDateKey(row.startsAt, options.timeZone ?? "Asia/Seoul"); return { id: row.id, title: row.title, kind: "calendar", subtitle: `${date} · ${row.calendar}`, href: `/calendar?view=day&date=${date}&eventId=${row.id}` }; })) : [],
    wanted("ledger") ? db.select({ id: ledgerEntries.id, title: ledgerEntries.title, date: ledgerEntries.date, account: ledgerEntries.account }).from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), or(ilike(ledgerEntries.title, pattern), ilike(ledgerEntries.account, pattern), ilike(ledgerEntries.memo, pattern))))
      .orderBy(desc(ledgerEntries.updatedAt), asc(ledgerEntries.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.map((row): SearchResult => ({ id: row.id, title: row.title, kind: "ledger", subtitle: `${row.date} · ${row.account}`, href: `/ledger?month=${getAccountingMonthKey(row.date)}&entryId=${encodeURIComponent(row.id)}` }))) : [],
    wanted("game") ? db.select({ id: collectionRecords.id, title: collectionRecords.title, gameKey: sql<string>`${collections.schema}->>'gameKey'` }).from(collectionRecords)
      .innerJoin(collections, eq(collections.id, collectionRecords.collectionId))
      .where(and(eq(collectionRecords.userId, userId), eq(collections.userId, userId), isNull(collections.gameId),
        inArray(sql<string>`${collections.schema}->>'gameKey'`, [...GAME_KEYS]),
        sql`${collections.schema} = jsonb_build_object('kind', 'game-workspace', 'version', 1, 'gameKey', ${collections.schema}->>'gameKey')`,
        or(ilike(collectionRecords.title, pattern), sql`exists (select 1 from jsonb_each_text(coalesce(${collectionRecords.values}->'fields', '{}'::jsonb)) field where field.value ilike ${pattern})`, sql`${collectionRecords.values}->>'notes' ilike ${pattern}`)))
      .orderBy(desc(collectionRecords.updatedAt), asc(collectionRecords.id)).limit(limit + 1).offset(offset)
      .then((rows) => rows.flatMap((row): SearchResult[] => { const profile = getGameProfile(row.gameKey); return profile ? [{ id: row.id, title: row.title, kind: "game", subtitle: profile.name, href: `/games/workspaces/${profile.key}?recordId=${row.id}` }] : []; })) : [],
    wanted("learning") ? learningSearchMetadata.filter((item) => `${item.title} ${item.summary} ${item.track}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(offset, offset + limit + 1).map((item): SearchResult => ({ id: item.id, title: item.title, kind: "learning", subtitle: item.summary, href: `/learning/learn/${item.slug}` })) : [],
    wanted("goal") ? db.select({ id: goals.id, title: goals.title }).from(goals).where(and(eq(goals.userId, userId), isNull(goals.deletedAt), or(ilike(goals.title, pattern), ilike(goals.description, pattern))))
      .orderBy(desc(goals.updatedAt), asc(goals.id)).limit(limit + 1).offset(offset).then((rows) => rows.map((row): SearchResult => ({ ...row, kind: "goal", href: `/goals/${row.id}` }))) : [],
    wanted("habit") ? db.select({ id: habits.id, title: taskSeries.title }).from(habits).innerJoin(taskSeries, eq(taskSeries.id, habits.seriesId))
      .where(and(eq(habits.userId, userId), eq(taskSeries.userId, userId), isNull(habits.deletedAt), isNull(habits.archivedAt), ilike(taskSeries.title, pattern)))
      .orderBy(desc(habits.updatedAt), asc(habits.id)).limit(limit + 1).offset(offset).then((rows) => rows.map((row): SearchResult => ({ ...row, kind: "habit", href: `/habits?habitId=${row.id}` }))) : [],
  ]);
  return { results: batches.flatMap((batch) => batch.slice(0, limit)), nextOffset: batches.some((batch) => batch.length > limit) && offset + limit <= 10_000 ? offset + limit : null };
}
export async function searchWorkspace(userId: string, query: string): Promise<SearchResult[]> { return (await searchWorkspacePage(userId, query)).results; }
