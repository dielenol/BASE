import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collectionRecords, collections } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { fgoAccountDataSchema, fgoRegionSchema, saveFgoAccountSchema } from "@/modules/fgo/schemas";
import { emptyFgoAccount, type FgoAccount, type FgoAccountData, type FgoRegion } from "@/modules/fgo/types";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type RecordRow = typeof collectionRecords.$inferSelect;

function marker(region: FgoRegion) {
  return { kind: "game-workspace", version: 2, gameKey: "fate-grand-order", region };
}

function collectionScope(userId: string, region: FgoRegion) {
  return and(eq(collections.userId, userId), isNull(collections.gameId), sql`${collections.schema} = ${JSON.stringify(marker(region))}::jsonb`);
}

function snapshotQuery(db: ReturnType<typeof getDb> | Transaction, userId: string, region: FgoRegion) {
  return db.select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId, region), eq(collectionRecords.userId, userId)))
    .orderBy(asc(collectionRecords.id)).limit(1);
}

function toAccount(row: RecordRow, region: FgoRegion): FgoAccount {
  return { region, updatedAt: row.updatedAt.toISOString(), data: fgoAccountDataSchema.parse(row.values) };
}

export async function getFgoAccount(userId: string, region: FgoRegion): Promise<FgoAccount> {
  const parsedRegion = fgoRegionSchema.parse(region);
  const [row] = await snapshotQuery(getDb(), userId, parsedRegion);
  return row ? toAccount(row.record, parsedRegion) : emptyFgoAccount(parsedRegion);
}

export async function saveFgoAccount(userId: string, region: FgoRegion, data: FgoAccountData, expectedUpdatedAt: string | null): Promise<FgoAccount> {
  const parsedRegion = fgoRegionSchema.parse(region);
  const parsed = saveFgoAccountSchema.parse({ data, expectedUpdatedAt });
  return getDb().transaction(async (tx) => {
    // The region-scoped transaction lock also serializes the first snapshot creation.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`fgo-account:${userId}:${parsedRegion}`}, 0))`);
    const [existing] = await snapshotQuery(tx, userId, parsedRegion).for("update", { of: collectionRecords });
    if ((existing?.record.updatedAt.toISOString() ?? null) !== parsed.expectedUpdatedAt) {
      throw new PublicHttpError(409, "FGO_ACCOUNT_CONFLICT", "다른 화면에서 계정이 변경되었습니다. 새로고침 후 다시 시도하세요.");
    }
    const updatedAt = new Date(Math.max(Date.now(), existing ? existing.record.updatedAt.getTime() + 1 : 0));
    if (existing) {
      const [row] = await tx.update(collectionRecords).set({ values: parsed.data, updatedAt })
        .where(and(eq(collectionRecords.id, existing.record.id), eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, existing.record.collectionId))).returning();
      await tx.update(collections).set({ updatedAt }).where(and(collectionScope(userId, parsedRegion), eq(collections.id, existing.record.collectionId)));
      return toAccount(row, parsedRegion);
    }
    let [collection] = await tx.select({ id: collections.id }).from(collections).where(collectionScope(userId, parsedRegion)).orderBy(asc(collections.id)).limit(1);
    if (!collection) {
      [collection] = await tx.insert(collections).values({ userId, gameId: null, name: `Fate/Grand Order ${parsedRegion}`, schema: marker(parsedRegion), createdAt: updatedAt, updatedAt }).returning({ id: collections.id });
    }
    const [row] = await tx.insert(collectionRecords).values({ userId, collectionId: collection.id, title: "계정 스냅샷", values: parsed.data, createdAt: updatedAt, updatedAt }).returning();
    await tx.update(collections).set({ updatedAt }).where(and(collectionScope(userId, parsedRegion), eq(collections.id, collection.id)));
    return toAccount(row, parsedRegion);
  });
}
