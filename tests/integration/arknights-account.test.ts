import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, users } from "@/db/schema";
import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";
import { getArknightsAccount, saveArknightsAccount } from "@/modules/arknights/repository";
import { createEmptyArknightsAccount, createEmptyOperatorProgress } from "@/modules/arknights/state";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecord, getGameRecord, listGameRecordCounts, listGameRecords } from "@/modules/game-hub/repository";
import { migrateKnowledgePages } from "@/modules/knowledge/migration";

const marker = { kind: "game-workspace", version: 1, gameKey: "arknights", scope: "account" };
const operatorId = ARKNIGHTS_CATALOG.operators.find((operator) => operator.rarity === 6)!.id;
const itemId = ARKNIGHTS_CATALOG.items[0].id;
const owners: string[] = [];
async function createOwner() {
  const id = randomUUID();
  await getDb().insert(users).values({ id, email: `arknights-account-${id}@life-os.test` });
  owners.push(id);
  return id;
}

afterAll(async () => {
  for (const id of owners) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

describe("Arknights aggregate persistence", () => {
  it("returns defaults without creating any rows", async () => {
    const owner = await createOwner();
    expect(await getArknightsAccount(owner)).toEqual({ state: createEmptyArknightsAccount(), updatedAt: null });
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toEqual([]);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner))).toEqual([]);
  });

  it("roundtrips the aggregate and keeps owners isolated", async () => {
    const owner = await createOwner();
    const stranger = await createOwner();
    const state = createEmptyArknightsAccount();
    state.roster[operatorId] = createEmptyOperatorProgress();
    state.inventory[itemId] = 27;
    state.goals.push({ id: "goal-1", operatorId, target: { ...createEmptyOperatorProgress(), elite: 2 }, priority: 1 });
    state.plans.push({ id: "plan-1", kind: "banner", title: "계획", date: "2028-02-29", certainty: "estimated", pulls: 120, primeCost: 0 });
    const saved = await saveArknightsAccount(owner, state, null);
    expect(saved).toEqual({ state, updatedAt: expect.any(String) });
    expect(await getArknightsAccount(owner)).toEqual(saved);
    expect((await getArknightsAccount(stranger)).updatedAt).toBeNull();
    await expect(saveArknightsAccount(stranger, state, saved.updatedAt)).rejects.toMatchObject({ status: 409 });
    const updated = await saveArknightsAccount(owner, { ...state, inventory: { [itemId]: 30 } }, saved.updatedAt);
    expect(updated.state.inventory).toEqual({ [itemId]: 30 });
    expect(updated.updatedAt! > saved.updatedAt!).toBe(true);
    const [collection] = await getDb().select().from(collections).where(eq(collections.userId, owner));
    expect(collection).toMatchObject({ gameId: null, schema: marker });
    const records = await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ collectionId: collection.id, sourceId: "arknights-account", values: updated.state });
  });

  it("rejects simultaneous initial saves and stale writes without losing changes", async () => {
    const owner = await createOwner();
    const state = createEmptyArknightsAccount();
    const initial = await Promise.allSettled([
      saveArknightsAccount(owner, { ...state, inventory: { [itemId]: 1 } }, null),
      saveArknightsAccount(owner, { ...state, inventory: { [itemId]: 2 } }, null),
    ]);
    expect(initial.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(initial.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "ARKNIGHTS_ACCOUNT_CONFLICT" } });
    const loaded = await getArknightsAccount(owner);
    const edits = await Promise.allSettled([
      saveArknightsAccount(owner, { ...state, inventory: { [itemId]: 3 } }, loaded.updatedAt),
      saveArknightsAccount(owner, { ...state, inventory: { [itemId]: 4 } }, loaded.updatedAt),
    ]);
    expect(edits.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(edits.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const winner = edits.find((result) => result.status === "fulfilled");
    expect(await getArknightsAccount(owner)).toEqual(winner?.status === "fulfilled" ? winner.value : undefined);
    await expect(saveArknightsAccount(owner, state, null)).rejects.toMatchObject({ status: 409 });
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toHaveLength(1);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner))).toHaveLength(1);
  });

  it("uses monotonic revisions even for future timestamps with PostgreSQL microseconds", async () => {
    const owner = await createOwner();
    const state = createEmptyArknightsAccount();
    await saveArknightsAccount(owner, state, null);
    await getDb().update(collectionRecords).set({ updatedAt: sql`'2037-01-01T00:00:00.123456Z'::timestamptz` }).where(eq(collectionRecords.userId, owner));
    const loaded = await getArknightsAccount(owner);
    expect(loaded.updatedAt).toBe("2037-01-01T00:00:00.123Z");
    expect((await saveArknightsAccount(owner, state, loaded.updatedAt)).updatedAt).toBe("2037-01-01T00:00:00.124Z");
  });

  it("rejects semantic and arithmetic violations before any write and preserves readable saved state", async () => {
    const owner = await createOwner();
    const state = createEmptyArknightsAccount();
    for (const invalid of [
      { ...state, roster: { missing_operator: createEmptyOperatorProgress() } },
      { ...state, inventory: { missing_item: 0 } },
      { ...state, roster: { [operatorId]: { ...createEmptyOperatorProgress(), level: 999 } } },
      { ...state, inventory: { [itemId]: 1_000_000_001 } },
    ]) await expect(saveArknightsAccount(owner, invalid, null)).rejects.toHaveProperty("name", "ZodError");
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toEqual([]);
    await saveArknightsAccount(owner, state, null);
    const historicState = { ...state, roster: { historic_operator: createEmptyOperatorProgress() }, inventory: { [itemId]: 1_000_000_001 } };
    await getDb().update(collectionRecords).set({ values: historicState }).where(eq(collectionRecords.userId, owner));
    expect((await getArknightsAccount(owner)).state).toEqual(historicState);
  });

  it("requires exact markers and both record and collection owners", async () => {
    const owner = await createOwner();
    const stranger = await createOwner();
    const state = createEmptyArknightsAccount();
    const collectionRows = await getDb().insert(collections).values([
      { userId: stranger, name: "외부", schema: marker },
      { userId: owner, name: "버전", schema: { ...marker, version: 2 } },
      { userId: owner, name: "추가 키", schema: { ...marker, extra: true } },
      { userId: owner, name: "다른 범위", schema: { ...marker, scope: "other" } },
    ]).returning();
    for (const collection of collectionRows) await getDb().insert(collectionRecords).values({ userId: owner, collectionId: collection.id, sourceId: "arknights-account", title: "비공개", values: state });
    expect((await getArknightsAccount(owner)).updatedAt).toBeNull();
    expect((await getArknightsAccount(stranger)).updatedAt).toBeNull();
    await saveArknightsAccount(owner, state, null);
    const [ownedCollection] = await getDb().select().from(collections).where(and(eq(collections.userId, owner), sql`${collections.schema} = ${JSON.stringify(marker)}::jsonb`));
    await getDb().update(collectionRecords).set({ userId: stranger }).where(eq(collectionRecords.collectionId, ownedCollection.id));
    expect((await getArknightsAccount(owner)).updatedAt).toBeNull();
    expect((await getArknightsAccount(stranger)).updatedAt).toBeNull();
    await expect(saveArknightsAccount(owner, state, null)).rejects.toMatchObject({ status: 409 });
    expect((await getDb().select().from(collectionRecords).where(eq(collectionRecords.collectionId, ownedCollection.id)))[0].userId).toBe(stranger);
  });

  it("preserves legacy records, excludes aggregate from game counts/migration, and includes it in backups", async () => {
    const owner = await createOwner();
    const profile = getGameProfile("arknights")!;
    const legacy = await createGameRecord(owner, "arknights", { ...createEmptyGameRecord(profile), title: "기존 기록", notes: "그대로 보존" });
    const state = createEmptyArknightsAccount();
    state.dismissedLegacyRecords.push(legacy.id);
    await saveArknightsAccount(owner, state, null);
    expect(await getGameRecord(owner, "arknights", legacy.id)).toEqual(legacy);
    expect(await listGameRecords(owner, "arknights")).toEqual([legacy]);
    expect(await listGameRecordCounts(owner)).toEqual({ arknights: 1 });
    const summary = await migrateKnowledgePages({ apply: true, userId: owner });
    expect(summary.collectionsToConvert).toBe(0);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
    expect(await getGameRecord(owner, "arknights", legacy.id)).toEqual(legacy);
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ schema: marker }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ sourceId: "arknights-account", values: state }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ id: legacy.id }));
  });
});
