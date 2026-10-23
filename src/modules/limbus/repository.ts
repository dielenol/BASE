import "server-only";

import { and, asc, eq, isNull, notExists, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collectionRecords, collections } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { createEmptyLimbusWorkspace, limbusWorkspaceSchema, saveLimbusWorkspaceSchema, type LimbusWorkspace, type LimbusWorkspaceSnapshot } from "@/modules/limbus/workspace";

const marker = { kind: "game-workspace", version: 2, gameKey: "limbus-company" };
const sourceId = "limbus-personal-workspace";
type Reader = Pick<ReturnType<typeof getDb>, "select">;

function collectionScope(userId: string) {
  return and(eq(collections.userId, userId), isNull(collections.gameId), sql`${collections.schema} = ${JSON.stringify(marker)}::jsonb`);
}

async function findWorkspace(db: Reader, userId: string) {
  const rows = await db.select({ record: collectionRecords }).from(collectionRecords)
    .innerJoin(collections, eq(collectionRecords.collectionId, collections.id))
    .where(and(collectionScope(userId), eq(collectionRecords.userId, userId), eq(collectionRecords.sourceId, sourceId)))
    .orderBy(asc(collectionRecords.id)).limit(2);
  if (rows.length > 1) throw new PublicHttpError(409, "LIMBUS_WORKSPACE_DUPLICATE", "중복된 작업 공간이 있습니다. 백업 데이터를 확인하세요.");
  return rows[0]?.record;
}

export async function getLimbusWorkspace(userId: string): Promise<LimbusWorkspaceSnapshot> {
  const row = await findWorkspace(getDb(), userId);
  return row ? { state: limbusWorkspaceSchema.parse(row.values), updatedAt: row.updatedAt.toISOString() } : { state: createEmptyLimbusWorkspace(), updatedAt: null };
}

export async function saveLimbusWorkspace(userId: string, state: LimbusWorkspace, expectedUpdatedAt: string | null): Promise<LimbusWorkspaceSnapshot> {
  const parsed = saveLimbusWorkspaceSchema.parse({ state, expectedUpdatedAt });
  return getDb().transaction(async (tx) => {
    // The lock also covers the absent row, so two initial saves cannot both win.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`limbus-workspace:${userId}`}, 0))`);
    const existing = await findWorkspace(tx, userId);
    if ((existing?.updatedAt.toISOString() ?? null) !== parsed.expectedUpdatedAt) {
      throw new PublicHttpError(409, "LIMBUS_WORKSPACE_CONFLICT", "다른 화면에서 작업 공간이 변경되었습니다. 새로고침 후 다시 시도하세요.");
    }
    const updatedAt = new Date(Math.max(Date.now(), existing ? existing.updatedAt.getTime() + 1 : 0));
    let collectionId = existing?.collectionId;
    if (!collectionId) {
      const occupiedSlot = tx.select({ id: collectionRecords.id }).from(collectionRecords).where(and(eq(collectionRecords.collectionId, collections.id), eq(collectionRecords.sourceId, sourceId)));
      let [collection] = await tx.select({ id: collections.id }).from(collections).where(and(collectionScope(userId), notExists(occupiedSlot))).orderBy(asc(collections.id)).limit(1);
      if (!collection) [collection] = await tx.insert(collections).values({ userId, gameId: null, name: "림버스 개인 작업 공간", schema: marker, createdAt: updatedAt, updatedAt }).returning({ id: collections.id });
      collectionId = collection.id;
    }
    const [row] = existing
      ? await tx.update(collectionRecords).set({ values: parsed.state, updatedAt }).where(and(eq(collectionRecords.id, existing.id), eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, collectionId))).returning()
      : await tx.insert(collectionRecords).values({ userId, collectionId, sourceId, title: "림버스 개인 작업 공간", values: parsed.state, createdAt: updatedAt, updatedAt }).returning();
    await tx.update(collections).set({ updatedAt }).where(and(eq(collections.id, collectionId), collectionScope(userId)));
    return { state: limbusWorkspaceSchema.parse(row.values), updatedAt: row.updatedAt.toISOString() };
  });
}
