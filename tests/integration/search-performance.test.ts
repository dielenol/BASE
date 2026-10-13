import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { collections, collectionRecords, documents, externalCalendars, externalEvents, ledgerEntries, users } from "@/db/schema";
import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { getGameRecord, listGameRecords, listGameRecordSummaries } from "@/modules/game-hub/repository";
import { listKnowledge } from "@/modules/knowledge/repository";
import { searchWorkspacePage } from "@/modules/search/repository";

let ownerId: string;
let strangerId: string;
const token = `search-${randomUUID()}`;
beforeAll(async () => {
  const rows = await getDb().insert(users).values([{ email: `${token}@life-os.local` }, { email: `${token}-private@life-os.local` }]).returning();
  ownerId = rows[0].id; strangerId = rows[1].id;
});
afterAll(async () => {
  if (ownerId) await getDb().delete(users).where(eq(users.id, ownerId));
  if (strangerId) await getDb().delete(users).where(eq(users.id, strangerId));
  await getPool().end();
});

describe("search ownership, links and bounded payloads", () => {
  it("pages knowledge with tied timestamps, filters and trash without skipping or repeating documents", async () => {
    const updatedAt = new Date("2026-10-13T00:00:00.000Z");
    const docs = await getDb().insert(documents).values(Array.from({ length: 65 }, (_, index) => ({ userId: ownerId, title: `${token} page ${index}`, slug: randomUUID(), plainText: "x".repeat(10000), updatedAt }))).returning({ id: documents.id });
    await getDb().insert(documents).values({ userId: strangerId, title: `${token} private`, slug: randomUUID() });
    const first = await listKnowledge(ownerId, { query: token, scope: "general" }, { pageSize: 30, plainText: "preview" });
    const second = await listKnowledge(ownerId, { query: token, scope: "general" }, { pageSize: 30, plainText: "preview", cursor: first.nextCursor! });
    const third = await listKnowledge(ownerId, { query: token, scope: "general" }, { pageSize: 30, plainText: "preview", cursor: second.nextCursor! });
    expect([first.documents.length, second.documents.length, third.documents.length]).toEqual([30, 30, 5]);
    expect([...first.documents, ...second.documents, ...third.documents].map((row) => row.id)).toEqual(docs.map((row) => row.id).sort());
    expect(first.documents.every((row) => row.plainText.length === 280)).toBe(true);
    expect(third.nextCursor).toBeNull();
    await getDb().update(documents).set({ deletedAt: updatedAt }).where(eq(documents.id, docs[0].id));
    expect((await listKnowledge(ownerId, { query: token, trash: true }, { pageSize: 30 })).documents.map((row) => row.id)).toEqual([docs[0].id]);
    expect((await listKnowledge(ownerId, { query: token })).documents).toHaveLength(64);
  });

  it("preserves PostgreSQL microseconds while paging tied document timestamps", async () => {
    const title = `${token} precise`;
    const rows = await getDb().insert(documents).values(Array.from({ length: 65 }, () => ({ userId: ownerId, title, slug: randomUUID() }))).returning({ id: documents.id });
    await getDb().execute(sql`update ${documents} set updated_at = '2026-10-13T00:00:00.123456Z'::timestamptz where ${documents.userId} = ${ownerId} and ${documents.title} = ${title}`);
    const first = await listKnowledge(ownerId, { query: title }, { pageSize: 30, plainText: "preview" });
    const second = await listKnowledge(ownerId, { query: title }, { pageSize: 30, plainText: "preview", cursor: first.nextCursor! });
    const third = await listKnowledge(ownerId, { query: title }, { pageSize: 30, plainText: "preview", cursor: second.nextCursor! });
    expect([first.documents.length, second.documents.length, third.documents.length]).toEqual([30, 30, 5]);
    expect([...first.documents, ...second.documents, ...third.documents].map((row) => row.id)).toEqual(rows.map((row) => row.id).sort());
    expect(first.documents[0]).not.toHaveProperty("cursorUpdatedAt");
  });

  it("searches only owned selected calendar mirrors and builds timezone / accounting-month links", async () => {
    const calendars = await getDb().insert(externalCalendars).values([
      { userId: ownerId, googleCalendarId: `${token}-selected`, name: token, accessRole: "reader", isSelected: true },
      { userId: ownerId, googleCalendarId: `${token}-hidden`, name: token, accessRole: "reader", isSelected: false },
      { userId: strangerId, googleCalendarId: `${token}-foreign`, name: token, accessRole: "reader", isSelected: true },
    ]).returning();
    const eventRows = await getDb().insert(externalEvents).values(calendars.map((calendar) => ({ userId: calendar.userId, externalCalendarId: calendar.id, googleEventId: randomUUID(), title: "시간 경계", description: token, startsAt: new Date("2026-10-13T00:30:00Z"), endsAt: new Date("2026-10-13T01:30:00Z") }))).returning();
    const results = await searchWorkspacePage(ownerId, token, { type: "calendar", timeZone: "America/Los_Angeles" });
    expect(results.results).toHaveLength(1);
    expect(results.results[0].href).toBe(`/calendar?view=day&date=2026-10-12&eventId=${eventRows[0].id}`);
    const entryId = `${token}/legacy id`;
    await getDb().insert(ledgerEntries).values({ userId: ownerId, id: entryId, title: "원장", amount: 100, kind: "expense", cadence: "variable", category: "기타", date: "2026-10-14", repeat: "none", account: token });
    const ledger = await searchWorkspacePage(ownerId, token, { type: "ledger" });
    expect(ledger.results[0].href).toBe(`/ledger?month=2026-11&entryId=${encodeURIComponent(entryId)}`);
  });

  it("scopes game records by exact marker and exposes summary list plus selected detail", async () => {
    const profile = GAME_PROFILES[0];
    const input = { ...createEmptyGameRecord(profile), title: token, notes: "메모 ".repeat(4000) };
    const workspaces = await getDb().insert(collections).values([
      { userId: ownerId, name: token, schema: { kind: "game-workspace", version: 1, gameKey: profile.key } },
      { userId: ownerId, name: token, schema: { kind: "game-workspace", version: 1, gameKey: profile.key, extra: true } },
      { userId: strangerId, name: token, schema: { kind: "game-workspace", version: 1, gameKey: profile.key } },
    ]).returning();
    const rows = await getDb().insert(collectionRecords).values(workspaces.map((collection) => ({ userId: collection.userId, collectionId: collection.id, title: input.title, values: { status: input.status, fields: input.fields, tables: input.tables, notes: input.notes } }))).returning();
    const summaries = await listGameRecordSummaries(ownerId, profile.key);
    expect(summaries.map((row) => row.id)).toEqual([rows[0].id]);
    expect(summaries[0]).not.toHaveProperty("notes");
    expect(summaries[0]).not.toHaveProperty("tables");
    const detail = await getGameRecord(ownerId, profile.key, rows[0].id);
    expect(detail?.notes).toBe(input.notes);
    expect(await getGameRecord(strangerId, profile.key, rows[0].id)).toBeUndefined();
    expect((await listGameRecords(ownerId, profile.key))[0]).toEqual(detail);
    const search = await searchWorkspacePage(ownerId, token, { type: "game" });
    expect(search.results.map((result) => result.id)).toEqual([rows[0].id]);
    expect(search.results[0].href).toBe(`/games/workspaces/${profile.key}?recordId=${rows[0].id}`);
  });
});
