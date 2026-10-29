import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collectionRecords, collections } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { wuwaInventoryStateSchema, updateWuwaInventorySchema } from "@/modules/wuthering-waves/inventory-schemas";
import { createEmptyWuwaInventory, type WuwaInventory, type WuwaInventoryState } from "@/modules/wuthering-waves/inventory-state";

const ACCOUNT_MARKER = { kind: "game-workspace", version: 1, gameKey: "wuthering-waves", scope: "echo-inventory" };
const ACCOUNT_SOURCE_ID = "wuthering-waves-echo-inventory";
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type RecordRow = typeof collectionRecords.$inferSelect;

function collectionScope(userId: string) {
  return and(
    eq(collections.userId, userId),
    isNull(collections.gameId),
    sql`${collections.schema} = ${JSON.stringify(ACCOUNT_MARKER)}::jsonb`,
  );
}

function accountScope(userId: string) {
  return and(collectionScope(userId), eq(collectionRecords.userId, userId), eq(collectionRecords.sourceId, ACCOUNT_SOURCE_ID));
}

function toAccount(row: RecordRow): WuwaInventory {
  return { state: wuwaInventoryStateSchema.parse(row.values), updatedAt: row.updatedAt.toISOString() };
}

function conflict(): never {
  throw new PublicHttpError(409, "WUWA_INVENTORY_CONFLICT", "다른 화면에서 에코 보관함이 변경되었습니다. 저장한 내용을 불러와 비교하세요.");
}

async function findAccount(db: ReturnType<typeof getDb> | Transaction, userId: string) {
  const [row] = await db.select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(accountScope(userId)).orderBy(asc(collections.id)).limit(1);
  return row?.record;
}

export async function getWuwaInventory(userId: string): Promise<WuwaInventory> {
  const row = await findAccount(getDb(), userId);
  return row ? toAccount(row) : { state: createEmptyWuwaInventory(), updatedAt: null };
}

export async function saveWuwaInventory(userId: string, state: WuwaInventoryState, expectedUpdatedAt: string | null): Promise<WuwaInventory> {
  const parsed = updateWuwaInventorySchema.parse({ state, expectedUpdatedAt });
  return getDb().transaction(async (tx) => {
    // Serialize initial creation as well as edits; a null revision is valid only once.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wuthering-waves-echo-inventory:${userId}`}, 0))`);
    const existing = await findAccount(tx, userId);
    if ((existing?.updatedAt.toISOString() ?? null) !== parsed.expectedUpdatedAt) conflict();
    const updatedAt = new Date(Math.max(Date.now(), existing ? existing.updatedAt.getTime() + 1 : 0));
    if (existing) {
      const [row] = await tx.update(collectionRecords).set({ values: parsed.state, updatedAt })
        .where(and(eq(collectionRecords.id, existing.id), eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, existing.collectionId))).returning();
      await tx.update(collections).set({ updatedAt }).where(and(eq(collections.id, existing.collectionId), collectionScope(userId)));
      return toAccount(row);
    }

    let [collection] = await tx.select({ id: collections.id }).from(collections)
      .where(collectionScope(userId)).orderBy(asc(collections.id)).limit(1);
    if (!collection) {
      [collection] = await tx.insert(collections).values({ userId, gameId: null, name: "명조 에코 보관함", schema: ACCOUNT_MARKER, createdAt: updatedAt, updatedAt }).returning({ id: collections.id });
    } else {
      // Inconsistent foreign-owned records must never be adopted or overwritten.
      const [occupied] = await tx.select({ id: collectionRecords.id }).from(collectionRecords)
        .where(and(eq(collectionRecords.collectionId, collection.id), eq(collectionRecords.sourceId, ACCOUNT_SOURCE_ID))).limit(1);
      if (occupied) conflict();
    }
    const [row] = await tx.insert(collectionRecords).values({
      userId, collectionId: collection.id, sourceId: ACCOUNT_SOURCE_ID, title: "명조 에코 보관함",
      values: parsed.state, createdAt: updatedAt, updatedAt,
    }).returning();
    await tx.update(collections).set({ updatedAt }).where(and(eq(collections.id, collection.id), collectionScope(userId)));
    return toAccount(row);
  });
}
