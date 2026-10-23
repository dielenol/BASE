import { randomUUID } from "node:crypto";

import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, games, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecord, listGameRecords } from "@/modules/game-hub/repository";
import { migrateKnowledgePages } from "@/modules/knowledge/migration";
import { createLunacyPlan } from "@/modules/limbus/lunacy";
import { getLimbusWorkspace, saveLimbusWorkspace } from "@/modules/limbus/repository";
import { createEmptyLimbusWorkspace } from "@/modules/limbus/workspace";

const owner = randomUUID();
const stranger = randomUUID();
const concurrentOwner = randomUUID();
const emptyOwner = randomUUID();
const marker = { kind: "game-workspace", version: 2, gameKey: "limbus-company" };

beforeAll(async () => {
  await getDb().insert(users).values([owner, stranger, concurrentOwner, emptyOwner].map((id) => ({ id, email: `limbus-workspace-${id}@life-os.test` })));
});

afterAll(async () => {
  for (const id of [owner, stranger, concurrentOwner, emptyOwner]) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

async function typedCollection(userId: string) {
  // Ownership tests deliberately leave exact-marker collections containing only
  // another user's records. Resolve the canonical owned record, not an arbitrary
  // collection whose physical row order can change after an update.
  const rows = await getDb().select({ collection: collections }).from(collections)
    .innerJoin(collectionRecords, eq(collectionRecords.collectionId, collections.id))
    .where(and(eq(collections.userId, userId), isNull(collections.gameId), eq(collectionRecords.userId, userId), eq(collectionRecords.sourceId, "limbus-personal-workspace"), sql`${collections.schema} = ${JSON.stringify(marker)}::jsonb`));
  expect(rows).toHaveLength(1);
  return rows[0].collection;
}

describe("Limbus typed personal workspace persistence", () => {
  it("reads defaults without creating any collections, games, documents or records", async () => {
    expect(await getLimbusWorkspace(emptyOwner)).toEqual({ state: createEmptyLimbusWorkspace(), updatedAt: null });
    expect(await getDb().select().from(collections).where(eq(collections.userId, emptyOwner))).toEqual([]);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, emptyOwner))).toEqual([]);
    expect(await getDb().select().from(games).where(eq(games.userId, emptyOwner))).toEqual([]);
    expect(await getDb().select().from(documents).where(eq(documents.userId, emptyOwner))).toEqual([]);
  });

  it("serializes concurrent initial saves so only one succeeds", async () => {
    const results = await Promise.allSettled(Array.from({ length: 4 }, (_, index) => {
      const state = createEmptyLimbusWorkspace();
      state.resources.thread = index + 1;
      return saveLimbusWorkspace(concurrentOwner, state, null);
    }));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    for (const result of results.filter((result) => result.status === "rejected")) expect(result).toMatchObject({ reason: { status: 409, code: "LIMBUS_WORKSPACE_CONFLICT" } });
    const saved = results.find((result) => result.status === "fulfilled");
    expect(await getLimbusWorkspace(concurrentOwner)).toEqual(saved?.status === "fulfilled" ? saved.value : undefined);
    const rows = await getDb().select().from(collections).where(eq(collections.userId, concurrentOwner));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ gameId: null, schema: marker });
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.collectionId, rows[0].id))).toHaveLength(1);
  });

  it("preserves every legacy v1 record while persisting typed state in a separate collection", async () => {
    const profile = getGameProfile("limbus-company")!;
    const legacy = await Promise.all(["이전 덱 A", "이전 덱 B"].map((title) => createGameRecord(owner, profile.key, { ...createEmptyGameRecord(profile), title })));
    const state = createEmptyLimbusWorkspace();
    state.resources = { ...state.resources, thread: 200, shards: { "1": 150 }, spinchains: 2 };
    state.decks = [{ id: "deck-1", name: "마이그레이션 미리보기", keyword: "bleed", notes: "원본은 보존", members: [{ sinnerId: 1, identityId: "identity-1", egoIds: ["ego-1"], active: true }], legacyRecordId: legacy[0].id }];
    state.selectedDeckId = "deck-1";
    state.ownedIdentities = { "identity-1": { level: 65, uptie: 4 } };
    state.ownedEgos = { "ego-1": { threadspin: 5 } };
    state.goals = [{ id: "goal-1", kind: "ego", targetId: "ego-1", level: 1, uptie: 5 }];
    state.run = { id: "run-1", deckId: "deck-1", difficulty: "hard", floor: 2, targetGiftIds: ["gift-1"], ownedGiftIds: [], floorPacks: { "2": "pack-1" }, notes: "진행 상태" };
    const saved = await saveLimbusWorkspace(owner, state, null);
    expect(saved).toEqual({ state, updatedAt: expect.any(String) });
    expect(await getLimbusWorkspace(owner)).toEqual(saved);
    expect(await listGameRecords(owner, "limbus-company")).toEqual(expect.arrayContaining(legacy));
    expect(await listGameRecords(owner, "limbus-company")).toHaveLength(2);
    const rows = await getDb().select().from(collections).where(eq(collections.userId, owner));
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.schema.version).sort()).toEqual([1, 2]);
  });

  it("isolates both collection and record ownership, exact marker and game linkage", async () => {
    const saved = await getLimbusWorkspace(owner);
    expect(await getLimbusWorkspace(stranger)).toEqual({ state: createEmptyLimbusWorkspace(), updatedAt: null });
    await expect(saveLimbusWorkspace(stranger, saved.state, saved.updatedAt)).rejects.toMatchObject({ status: 409 });
    const ownedCollection = await typedCollection(owner);
    const [linkedGame] = await getDb().insert(games).values({ userId: owner, name: "일반 노트북", slug: `limbus-linked-${owner}` }).returning();
    const [foreignCollection, extraMarkerCollection, linkedCollection] = await getDb().insert(collections).values([
      { userId: stranger, name: "다른 소유자", schema: marker },
      { userId: owner, name: "유사 마커", schema: { ...marker, extra: true } },
      { userId: owner, gameId: linkedGame.id, name: "일반 게임에 연결된 마커", schema: marker },
    ]).returning();
    await getDb().insert(collectionRecords).values([
      { userId: owner, collectionId: foreignCollection.id, title: "잘못된 소유권", sourceId: "limbus-personal-workspace", values: createEmptyLimbusWorkspace() },
      { userId: stranger, collectionId: ownedCollection.id, title: "외부 기록 소유자", sourceId: "foreign-source", values: createEmptyLimbusWorkspace() },
      { userId: owner, collectionId: extraMarkerCollection.id, title: "유사 마커", sourceId: "limbus-personal-workspace", values: createEmptyLimbusWorkspace() },
      { userId: owner, collectionId: linkedCollection.id, title: "게임 연결 마커", sourceId: "limbus-personal-workspace", values: createEmptyLimbusWorkspace() },
    ]);
    // Use the same canonical source ID for a forged record owned by another user.
    const [mismatchedCollection] = await getDb().insert(collections).values({ userId: owner, name: "소유권 불일치", schema: marker }).returning();
    await getDb().insert(collectionRecords).values({ userId: stranger, collectionId: mismatchedCollection.id, title: "외부 기록", sourceId: "limbus-personal-workspace", values: createEmptyLimbusWorkspace() });
    expect(await getLimbusWorkspace(owner)).toEqual(saved);
    expect((await getLimbusWorkspace(stranger)).updatedAt).toBeNull();
    const strangerSaved = await saveLimbusWorkspace(stranger, createEmptyLimbusWorkspace(), null);
    expect(strangerSaved.updatedAt).not.toBeNull();
    expect(await getLimbusWorkspace(owner)).toEqual(saved);
  });

  it("rejects stale and simultaneous edits while preserving the winning snapshot", async () => {
    const initial = await getLimbusWorkspace(owner);
    const results = await Promise.allSettled(["A", "B"].map((name) => saveLimbusWorkspace(owner, { ...initial.state, weekly: { ...initial.state.weekly, weekKey: name } }, initial.updatedAt)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "LIMBUS_WORKSPACE_CONFLICT" } });
    await expect(saveLimbusWorkspace(owner, createEmptyLimbusWorkspace(), initial.updatedAt)).rejects.toMatchObject({ status: 409 });
    const winner = results.find((result) => result.status === "fulfilled");
    expect(await getLimbusWorkspace(owner)).toEqual(winner?.status === "fulfilled" ? winner.value : undefined);
    const collection = await typedCollection(owner);
    const [futureRow] = await getDb().update(collectionRecords).set({ updatedAt: sql`'2027-01-01T00:00:00.123456Z'::timestamptz` }).where(and(eq(collectionRecords.collectionId, collection.id), eq(collectionRecords.userId, owner))).returning();
    expect(futureRow.updatedAt.toISOString()).toBe("2027-01-01T00:00:00.123Z");
    const microseconds = await getLimbusWorkspace(owner);
    expect(microseconds.updatedAt).toBe("2027-01-01T00:00:00.123Z");
    const updated = await saveLimbusWorkspace(owner, microseconds.state, microseconds.updatedAt);
    expect(updated.updatedAt).toBe("2027-01-01T00:00:00.124Z");
  });

  it("excludes v2 state from notebook migration and includes it alongside v1 in backups", async () => {
    expect(await migrateKnowledgePages({ apply: false, userId: concurrentOwner })).toMatchObject({ collectionsToConvert: 0, recordsToConvert: 0 });
    await migrateKnowledgePages({ apply: true, userId: concurrentOwner });
    const snapshot = await getLimbusWorkspace(concurrentOwner);
    const collection = await typedCollection(concurrentOwner);
    const backup = await buildBackupEnvelope(concurrentOwner);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ id: collection.id, gameId: null, schema: marker }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ collectionId: collection.id, values: snapshot.state, sourceId: "limbus-personal-workspace" }));
    const ownerBackup = await buildBackupEnvelope(owner);
    expect(ownerBackup.data.collections).toContainEqual(expect.objectContaining({ schema: { ...marker, version: 1 } }));
    expect(ownerBackup.data.collections).toContainEqual(expect.objectContaining({ schema: marker }));
    expect(await listGameRecords(owner, "limbus-company")).toHaveLength(2);
  });

  it("upgrades stored pre-planner JSON and persists the date schedule in backups", async () => {
    const current = await getLimbusWorkspace(concurrentOwner);
    const collection = await typedCollection(concurrentOwner);
    const oldValues: Partial<typeof current.state> = { ...current.state };
    delete oldValues.lunacyPlan;
    await getDb().update(collectionRecords).set({ values: oldValues }).where(and(eq(collectionRecords.collectionId, collection.id), eq(collectionRecords.userId, concurrentOwner)));
    const legacy = await getLimbusWorkspace(concurrentOwner);
    expect(legacy.state.lunacyPlan).toBeNull();
    const plan = { ...createLunacyPlan("2026-10-23", 1300), entries: [{ id: "weekly", name: "주간 수입", kind: "income" as const, amount: 750, frequency: "weekly" as const, startDate: "2026-10-29", endDate: null }] };
    const saved = await saveLimbusWorkspace(concurrentOwner, { ...legacy.state, lunacyPlan: plan }, legacy.updatedAt);
    expect((await getLimbusWorkspace(concurrentOwner)).state.lunacyPlan).toEqual(plan);
    expect(saved.state.resources).toEqual(legacy.state.resources);
    const backup = await buildBackupEnvelope(concurrentOwner);
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ collectionId: collection.id, values: saved.state }));
  });
});
