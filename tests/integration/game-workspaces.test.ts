import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, games, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createGameRecord, deleteGameRecord, listGameRecordCounts, listGameRecords, updateGameRecord } from "@/modules/game-hub/repository";
import type { GameProfile, GameRecordInput } from "@/modules/game-hub/types";
import { migrateKnowledgePages } from "@/modules/knowledge/migration";

const owner = randomUUID();
const stranger = randomUUID();
const concurrentOwner = randomUUID();

beforeAll(async () => {
  await getDb().insert(users).values([owner, stranger, concurrentOwner].map((id) => ({ id, email: `game-workspaces-${id}@life-os.test` })));
});

afterAll(async () => {
  for (const id of [owner, stranger, concurrentOwner]) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

function input(profile: GameProfile, title = "저장한 게임 기록"): GameRecordInput {
  return {
    ...createEmptyGameRecord(profile), title, status: "active",
    fields: Object.fromEntries(profile.fields.map((field) => [field.key, field.initialValue ?? (field.inputType === "number" ? String(field.min ?? 0) : field.options?.[0] ?? `${field.label} 조건`)])),
    tables: Object.fromEntries(profile.tables.map((table) => [table.key, [Object.fromEntries(table.columns.map((column) => [column.key, column.initialValue ?? (column.inputType === "number" ? String(column.min ?? 0) : column.options?.[0] ?? `${column.label} 기록`)]))]])),
    notes: "게임별 표와 옵션을 다시 불러옵니다.",
  };
}

async function workspaceCollection(userId: string, gameKey: string) {
  const rows = await getDb().select().from(collections).where(eq(collections.userId, userId));
  return rows.find((row) => row.schema.gameKey === gameKey)!;
}

describe("specialized game workspace persistence", () => {
  it("does not create collections, games or documents when reading empty workspaces", async () => {
    expect(await listGameRecords(owner, "monster-hunter")).toEqual([]);
    expect(await listGameRecordCounts(owner)).toEqual({});
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toEqual([]);
    expect(await getDb().select().from(games).where(eq(games.userId, owner))).toEqual([]);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
  });

  it("creates one owner/game collection under concurrent initial saves", async () => {
    const profile = GAME_PROFILES[0];
    const records = await Promise.all(Array.from({ length: 4 }, (_, index) => createGameRecord(concurrentOwner, profile.key, input(profile, `동시 저장 ${index}`))));
    expect(new Set(records.map((record) => record.id)).size).toBe(4);
    const rows = await getDb().select().from(collections).where(eq(collections.userId, concurrentOwner));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ gameId: null, schema: { kind: "game-workspace", version: 1, gameKey: profile.key } });
    expect(await listGameRecords(concurrentOwner, profile.key)).toHaveLength(4);
    expect(await listGameRecords(owner, profile.key)).toEqual([]);
    expect(await listGameRecordCounts(concurrentOwner)).toEqual({ "monster-hunter": 4 });
  });

  it.each(GAME_PROFILES)("creates, reloads, updates and deletes $key with stable DTOs", async (profile) => {
    const original = input(profile);
    const created = await createGameRecord(owner, profile.key, original);
    expect(created).toEqual({ ...original, id: expect.any(String), gameKey: profile.key, updatedAt: expect.any(String) });
    expect(new Date(created.updatedAt).toISOString()).toBe(created.updatedAt);
    expect(await listGameRecords(owner, profile.key)).toContainEqual(created);
    const edited = { ...original, title: "수정한 기록", status: "archived" as const, notes: "수정한 메모" };
    const updated = await updateGameRecord(owner, profile.key, created.id, edited, created.updatedAt);
    expect(updated).toMatchObject(edited);
    expect(updated.id).toBe(created.id);
    expect(updated.updatedAt > created.updatedAt).toBe(true);
    expect(await listGameRecords(owner, profile.key)).toContainEqual(updated);
    expect((await listGameRecordCounts(owner))[profile.key]).toBe(1);
    await deleteGameRecord(owner, profile.key, updated.id, updated.updatedAt);
    expect(await listGameRecords(owner, profile.key)).toEqual([]);
    expect((await listGameRecordCounts(owner))[profile.key]).toBeUndefined();
    expect(await getDb().select().from(games).where(eq(games.userId, owner))).toEqual([]);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
  });

  it("denies cross-user/game ids and requires both the collection and record owner", async () => {
    const profile = GAME_PROFILES[0];
    const data = input(profile);
    const record = await createGameRecord(owner, profile.key, data);
    const foreignRecord = await createGameRecord(stranger, profile.key, data);
    for (const [userId, key, id, token] of [
      [stranger, profile.key, record.id, record.updatedAt],
      [owner, "arknights", record.id, record.updatedAt],
      [owner, profile.key, foreignRecord.id, foreignRecord.updatedAt],
    ] as const) {
      await expect(updateGameRecord(userId, key, id, input(GAME_PROFILES.find((game) => game.key === key)!), token)).rejects.toMatchObject({ status: 404, code: "GAME_RECORD_NOT_FOUND" });
      await expect(deleteGameRecord(userId, key, id, token)).rejects.toMatchObject({ status: 404, code: "GAME_RECORD_NOT_FOUND" });
    }
    const ownedCollection = await workspaceCollection(owner, profile.key);
    const foreignCollection = await workspaceCollection(stranger, profile.key);
    const rows = await getDb().insert(collectionRecords).values([
      { userId: owner, collectionId: foreignCollection.id, title: data.title, values: { status: data.status, fields: data.fields, tables: data.tables, notes: data.notes } },
      { userId: stranger, collectionId: ownedCollection.id, title: data.title, values: { status: data.status, fields: data.fields, tables: data.tables, notes: data.notes } },
    ]).returning();
    expect((await listGameRecords(owner, profile.key)).map((item) => item.id)).toEqual([record.id]);
    expect((await listGameRecords(stranger, profile.key)).map((item) => item.id)).toEqual([foreignRecord.id]);
    for (const row of rows) await expect(deleteGameRecord(owner, profile.key, row.id, row.updatedAt.toISOString())).rejects.toMatchObject({ status: 404 });
    expect((await listGameRecordCounts(owner))[profile.key]).toBe(1);
  });

  it("serializes concurrent edits, rejects stale deletes and handles PostgreSQL microseconds", async () => {
    const profile = GAME_PROFILES[1];
    const data = input(profile);
    const record = await createGameRecord(owner, profile.key, data);
    const results = await Promise.allSettled([
      updateGameRecord(owner, profile.key, record.id, { ...data, title: "변경 A" }, record.updatedAt),
      updateGameRecord(owner, profile.key, record.id, { ...data, title: "변경 B" }, record.updatedAt),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "GAME_RECORD_CONFLICT" } });
    await expect(deleteGameRecord(owner, profile.key, record.id, record.updatedAt)).rejects.toMatchObject({ status: 409 });
    expect((await listGameRecords(owner, profile.key)).find((item) => item.id === record.id)).toBeDefined();
    await getDb().update(collectionRecords).set({ updatedAt: sql`'2027-01-01T00:00:00.123456Z'::timestamptz` }).where(eq(collectionRecords.id, record.id));
    const reloaded = (await listGameRecords(owner, profile.key)).find((item) => item.id === record.id)!;
    expect(reloaded.updatedAt).toBe("2027-01-01T00:00:00.123Z");
    const updated = await updateGameRecord(owner, profile.key, record.id, data, reloaded.updatedAt);
    expect(updated.updatedAt).toBe("2027-01-01T00:00:00.124Z");
    await deleteGameRecord(owner, profile.key, record.id, updated.updatedAt);
  });

  it("uses exact collection markers and excludes specialized records from notebook migration", async () => {
    const profile = GAME_PROFILES[2];
    const data = input(profile);
    const record = await createGameRecord(owner, profile.key, data);
    const [wrongVersion] = await getDb().insert(collections).values({ userId: owner, name: "잘못된 버전", schema: { kind: "game-workspace", version: 2, gameKey: profile.key } }).returning();
    const [misplaced] = await getDb().insert(collectionRecords).values({ userId: owner, collectionId: wrongVersion.id, title: data.title, values: { status: data.status, fields: data.fields, tables: data.tables, notes: data.notes } }).returning();
    expect((await listGameRecords(owner, profile.key)).map((item) => item.id)).toEqual([record.id]);
    await expect(deleteGameRecord(owner, profile.key, misplaced.id, misplaced.updatedAt.toISOString())).rejects.toMatchObject({ status: 404 });
    const [legacy] = await getDb().insert(collections).values({ userId: owner, name: "일반 자료", schema: { note: "text" } }).returning();
    await getDb().insert(collectionRecords).values({ userId: owner, collectionId: legacy.id, title: "일반 기록", values: { note: "이전 컬렉션" } });
    expect(await migrateKnowledgePages({ apply: false, userId: owner })).toMatchObject({ collectionsToConvert: 1, recordsToConvert: 1 });
    await migrateKnowledgePages({ apply: true, userId: owner });
    const converted = await getDb().select().from(documents).where(and(eq(documents.userId, owner), eq(documents.sourceType, "legacy_collection")));
    expect(converted).toHaveLength(1);
    expect(converted[0].title).toBe("일반 자료");
    expect(await listGameRecords(owner, profile.key)).toContainEqual(record);
    expect((await workspaceCollection(owner, profile.key)).schema).toEqual({ kind: "game-workspace", version: 1, gameKey: profile.key });
    expect(await migrateKnowledgePages({ apply: false, userId: owner })).toMatchObject({ collectionsToConvert: 0, recordsToConvert: 0 });
  });

  it("includes specialized collections and records in the existing backup envelope", async () => {
    const profile = GAME_PROFILES[3];
    const data = input(profile);
    const record = await createGameRecord(owner, profile.key, data);
    const collection = await workspaceCollection(owner, profile.key);
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ id: collection.id, gameId: null, schema: { kind: "game-workspace", version: 1, gameKey: profile.key } }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ id: record.id, collectionId: collection.id, values: { status: data.status, fields: data.fields, tables: data.tables, notes: data.notes } }));
  });
});
