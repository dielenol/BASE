import "server-only";

import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collectionRecords, collections } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getGameProfile, isGameKey } from "@/modules/game-hub/catalog";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";
import type { GameKey, GameRecord, GameRecordInput, GameRecordSummary, GameRecordStatus } from "@/modules/game-hub/types";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type RecordRow = typeof collectionRecords.$inferSelect;

function marker(gameKey: GameKey) {
  return { kind: "game-workspace", version: 1, gameKey };
}

function collectionScope(userId: string, gameKey: GameKey) {
  return and(
    eq(collections.userId, userId),
    isNull(collections.gameId),
    sql`${collections.schema} = ${JSON.stringify(marker(gameKey))}::jsonb`,
  );
}

function inputSchema(gameKey: GameKey) {
  const profile = getGameProfile(gameKey);
  if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
  return createGameRecordSchema(profile);
}

function toRecord(row: RecordRow, gameKey: GameKey, schema = inputSchema(gameKey)): GameRecord {
  const input = schema.parse({ ...row.values, title: row.title });
  return { ...input, id: row.id, gameKey, updatedAt: row.updatedAt.toISOString() };
}

function values(input: GameRecordInput) {
  const { status, fields, tables, notes } = input;
  return { status, fields, tables, notes };
}

async function lockWorkspace(tx: Transaction, userId: string, gameKey: GameKey) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`game-workspace:${userId}:${gameKey}`}, 0))`);
}

async function findRecord(tx: Transaction, userId: string, gameKey: GameKey, id: string, expectedUpdatedAt: string) {
  const [result] = await tx.select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId, gameKey), eq(collectionRecords.userId, userId), eq(collectionRecords.id, id)))
    .for("update", { of: collectionRecords });
  if (!result) throw new PublicHttpError(404, "GAME_RECORD_NOT_FOUND", "기록을 찾을 수 없습니다.");
  if (result.record.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new PublicHttpError(409, "GAME_RECORD_CONFLICT", "다른 화면에서 기록이 변경되었습니다. 새로고침 후 다시 시도하세요.");
  }
  return result.record;
}

export async function listGameRecords(userId: string, gameKey: GameKey): Promise<GameRecord[]> {
  const schema = inputSchema(gameKey);
  const rows = await getDb().select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId, gameKey), eq(collectionRecords.userId, userId)))
    .orderBy(desc(collectionRecords.updatedAt), asc(collectionRecords.id));
  return rows.map(({ record }) => toRecord(record, gameKey, schema));
}

export async function listGameRecordSummaries(userId: string, gameKey: GameKey): Promise<GameRecordSummary[]> {
  if (!getGameProfile(gameKey)) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
  const rows = await getDb().select({ id: collectionRecords.id, title: collectionRecords.title,
    updatedAt: collectionRecords.updatedAt,
    status: sql<GameRecordStatus>`${collectionRecords.values}->>'status'`,
    searchText: sql<string>`coalesce((select string_agg(value, ' ') from jsonb_each_text(coalesce(${collectionRecords.values}->'fields', '{}'::jsonb))), '')`,
    goalCount: sql<number>`(select count(*)::int from jsonb_array_elements(coalesce(${collectionRecords.values}->'tables'->'goals', '[]'::jsonb)) goal where btrim(coalesce(goal->>'target', '')) <> '')`,
    completedGoalCount: sql<number>`(select count(*)::int from jsonb_array_elements(coalesce(${collectionRecords.values}->'tables'->'goals', '[]'::jsonb)) goal where btrim(coalesce(goal->>'target', '')) <> '' and goal->>'state' = '완료')`,
  }).from(collectionRecords).innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId, gameKey), eq(collectionRecords.userId, userId)))
    .orderBy(desc(collectionRecords.updatedAt), asc(collectionRecords.id));
  return rows.map((row) => ({ ...row, gameKey, updatedAt: row.updatedAt.toISOString() }));
}

export async function getGameRecord(userId: string, gameKey: GameKey, id: string): Promise<GameRecord | undefined> {
  const schema = inputSchema(gameKey);
  const [row] = await getDb().select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId, gameKey), eq(collectionRecords.userId, userId), eq(collectionRecords.id, id))).limit(1);
  return row ? toRecord(row.record, gameKey, schema) : undefined;
}

export async function listGameRecordCounts(userId: string): Promise<Partial<Record<GameKey, number>>> {
  const rows = await getDb().select({ schema: collections.schema, count: count() }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(eq(collections.userId, userId), eq(collectionRecords.userId, userId), isNull(collections.gameId)))
    .groupBy(collections.schema);
  const result: Partial<Record<GameKey, number>> = {};
  for (const row of rows) {
    const gameKey = row.schema.gameKey;
    if (typeof gameKey === "string" && isGameKey(gameKey) && Object.keys(row.schema).length === 3 && row.schema.kind === "game-workspace" && row.schema.version === 1) {
      result[gameKey] = Number(row.count);
    }
  }
  return result;
}

export async function createGameRecord(userId: string, gameKey: GameKey, input: GameRecordInput): Promise<GameRecord> {
  const parsed = inputSchema(gameKey).parse(input);
  return getDb().transaction(async (tx) => {
    await lockWorkspace(tx, userId, gameKey);
    let [collection] = await tx.select({ id: collections.id }).from(collections).where(collectionScope(userId, gameKey)).orderBy(asc(collections.id)).limit(1);
    const now = new Date();
    if (!collection) {
      [collection] = await tx.insert(collections).values({ userId, gameId: null, name: getGameProfile(gameKey)!.name, schema: marker(gameKey), createdAt: now, updatedAt: now }).returning({ id: collections.id });
    }
    const [row] = await tx.insert(collectionRecords).values({ userId, collectionId: collection.id, title: parsed.title, values: values(parsed), createdAt: now, updatedAt: now }).returning();
    await tx.update(collections).set({ updatedAt: now }).where(and(eq(collections.id, collection.id), collectionScope(userId, gameKey)));
    return toRecord(row, gameKey);
  });
}

export async function updateGameRecord(userId: string, gameKey: GameKey, id: string, input: GameRecordInput, expectedUpdatedAt: string): Promise<GameRecord> {
  const parsed = inputSchema(gameKey).parse(input);
  return getDb().transaction(async (tx) => {
    await lockWorkspace(tx, userId, gameKey);
    const existing = await findRecord(tx, userId, gameKey, id, expectedUpdatedAt);
    const updatedAt = new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1));
    const [row] = await tx.update(collectionRecords).set({ title: parsed.title, values: values(parsed), updatedAt })
      .where(and(eq(collectionRecords.id, id), eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, existing.collectionId))).returning();
    await tx.update(collections).set({ updatedAt }).where(and(eq(collections.id, existing.collectionId), collectionScope(userId, gameKey)));
    return toRecord(row, gameKey);
  });
}

export async function deleteGameRecord(userId: string, gameKey: GameKey, id: string, expectedUpdatedAt: string): Promise<void> {
  inputSchema(gameKey);
  await getDb().transaction(async (tx) => {
    await lockWorkspace(tx, userId, gameKey);
    const existing = await findRecord(tx, userId, gameKey, id, expectedUpdatedAt);
    await tx.delete(collectionRecords).where(and(eq(collectionRecords.id, id), eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, existing.collectionId)));
    await tx.update(collections).set({ updatedAt: new Date() }).where(and(eq(collections.id, existing.collectionId), collectionScope(userId, gameKey)));
  });
}
