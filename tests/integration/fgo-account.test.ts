import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, games, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { getFgoAccount, saveFgoAccount } from "@/modules/fgo/repository";
import { emptyFgoAccount, newOwnedServant, type FgoAccountData } from "@/modules/fgo/types";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecord, listGameRecordCounts, listGameRecords } from "@/modules/game-hub/repository";
import { migrateKnowledgePages } from "@/modules/knowledge/migration";

const userIds: string[] = [];
async function createUser() {
  const id = randomUUID();
  await getDb().insert(users).values({ id, email: `fgo-account-${id}@life-os.test` });
  userIds.push(id);
  return id;
}
const data = (): FgoAccountData => ({ servants: [newOwnedServant(100100)], equips: [{ id: 930001, level: 30, copies: 2, limitBreak: false }], inventory: { "6501": 12 }, qp: 10_000_000 });
const marker = (region: string) => ({ kind: "game-workspace", version: 2, gameKey: "fate-grand-order", region });

afterAll(async () => {
  for (const id of userIds) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

describe("FGO account snapshots", () => {
  it("returns an empty account without creating any collection, game or document", async () => {
    const owner = await createUser();
    expect(await getFgoAccount(owner, "KR")).toEqual(emptyFgoAccount("KR"));
    expect(await getFgoAccount(owner, "JP")).toEqual(emptyFgoAccount("JP"));
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toEqual([]);
    expect(await getDb().select().from(games).where(eq(games.userId, owner))).toEqual([]);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
  });

  it("reloads independent regional data and isolates user accounts", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const kr = await saveFgoAccount(owner, "KR", data(), null);
    expect(kr).toEqual({ region: "KR", updatedAt: expect.any(String), data: data() });
    expect(await getFgoAccount(owner, "KR")).toEqual(kr);
    await expect(saveFgoAccount(owner, "KR", { ...data(), qp: -1 }, kr.updatedAt)).rejects.toThrow();
    expect(await getFgoAccount(owner, "KR")).toEqual(kr);
    expect(await getFgoAccount(stranger, "KR")).toEqual(emptyFgoAccount("KR"));
    expect(await getFgoAccount(owner, "JP")).toEqual(emptyFgoAccount("JP"));
    const jp = await saveFgoAccount(owner, "JP", { ...data(), qp: 17 }, null);
    const foreign = await saveFgoAccount(stranger, "KR", { ...data(), qp: 29 }, null);
    expect(await getFgoAccount(owner, "KR")).toEqual(kr);
    expect(await getFgoAccount(owner, "JP")).toEqual(jp);
    expect(await getFgoAccount(stranger, "KR")).toEqual(foreign);
    const rows = await getDb().select().from(collections).where(eq(collections.userId, owner));
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.schema)).toEqual(expect.arrayContaining([marker("KR"), marker("JP")]));
    expect(await listGameRecords(owner, "fate-grand-order")).toEqual([]);
    expect(await listGameRecordCounts(owner)).toEqual({});
  });

  it("serializes simultaneous first saves into one snapshot and rejects stale tokens", async () => {
    const owner = await createUser();
    const results = await Promise.allSettled([saveFgoAccount(owner, "KR", data(), null), saveFgoAccount(owner, "KR", { ...data(), qp: 1 }, null)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "FGO_ACCOUNT_CONFLICT" } });
    const rows = await getDb().select().from(collections).where(eq(collections.userId, owner));
    expect(rows).toHaveLength(1);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.collectionId, rows[0].id))).toHaveLength(1);
    const current = await getFgoAccount(owner, "KR");
    await expect(saveFgoAccount(owner, "KR", data(), null)).rejects.toMatchObject({ status: 409 });
    const edits = await Promise.allSettled([saveFgoAccount(owner, "KR", { ...data(), qp: 2 }, current.updatedAt), saveFgoAccount(owner, "KR", { ...data(), qp: 3 }, current.updatedAt)]);
    expect(edits.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(edits.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "FGO_ACCOUNT_CONFLICT" } });
    const latest = await getFgoAccount(owner, "KR");
    expect(latest.updatedAt! > current.updatedAt!).toBe(true);
    await expect(saveFgoAccount(owner, "KR", data(), current.updatedAt)).rejects.toMatchObject({ status: 409 });
    expect(await getFgoAccount(owner, "KR")).toEqual(latest);
    await expect(saveFgoAccount(owner, "JP", data(), latest.updatedAt)).rejects.toMatchObject({ status: 409 });
    expect(await getFgoAccount(owner, "JP")).toEqual(emptyFgoAccount("JP"));
  });

  it("handles database microseconds and keeps updates strictly increasing", async () => {
    const owner = await createUser();
    await saveFgoAccount(owner, "KR", data(), null);
    await getDb().update(collectionRecords).set({ updatedAt: sql`'2027-01-01T00:00:00.123456Z'::timestamptz` }).where(eq(collectionRecords.userId, owner));
    const reloaded = await getFgoAccount(owner, "KR");
    expect(reloaded.updatedAt).toBe("2027-01-01T00:00:00.123Z");
    const updated = await saveFgoAccount(owner, "KR", { ...data(), qp: 123 }, reloaded.updatedAt);
    expect(updated.updatedAt).toBe("2027-01-01T00:00:00.124Z");
    expect(await getFgoAccount(owner, "KR")).toEqual(updated);
  });

  it("requires both collection and record ownership and exact markers", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const rows = await getDb().insert(collections).values([
      { userId: stranger, name: "타인 소유", schema: marker("KR") },
      { userId: owner, name: "잘못된 기록 소유", schema: marker("JP") },
      { userId: owner, name: "추가 마커", schema: { ...marker("KR"), extra: true } },
    ]).returning();
    const misplaced = await getDb().insert(collectionRecords).values([
      { userId: owner, collectionId: rows[0].id, title: "외부 컬렉션", values: data() },
      { userId: stranger, collectionId: rows[1].id, title: "외부 기록", values: data() },
      { userId: owner, collectionId: rows[2].id, title: "다른 마커", values: data() },
    ]).returning();
    expect(await getFgoAccount(owner, "KR")).toEqual(emptyFgoAccount("KR"));
    expect(await getFgoAccount(owner, "JP")).toEqual(emptyFgoAccount("JP"));
    expect(await getFgoAccount(stranger, "KR")).toEqual(emptyFgoAccount("KR"));
    const saved = await saveFgoAccount(owner, "JP", { ...data(), qp: 123 }, null);
    expect(await getFgoAccount(owner, "JP")).toEqual(saved);
    for (const record of misplaced) {
      const [unchanged] = await getDb().select().from(collectionRecords).where(eq(collectionRecords.id, record.id));
      expect(unchanged).toEqual(record);
    }
  });

  it("preserves legacy parties and notes, excludes migration and participates in backup", async () => {
    const owner = await createUser();
    const profile = getGameProfile("fate-grand-order")!;
    const legacy = await createGameRecord(owner, profile.key, { ...createEmptyGameRecord(profile), title: "기존 파티", notes: "오래된 파티와 메모를 유지합니다." });
    const before = await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner));
    const saved = await saveFgoAccount(owner, "KR", data(), null);
    await saveFgoAccount(owner, "KR", { ...data(), qp: 100 }, saved.updatedAt);
    expect(await listGameRecords(owner, profile.key)).toEqual([legacy]);
    expect(await listGameRecordCounts(owner)).toEqual({ "fate-grand-order": 1 });
    const [unchanged] = await getDb().select().from(collectionRecords).where(eq(collectionRecords.id, before[0].id));
    expect(unchanged).toEqual(before[0]);
    expect(await migrateKnowledgePages({ apply: false, userId: owner })).toMatchObject({ collectionsToConvert: 0, recordsToConvert: 0 });
    await migrateKnowledgePages({ apply: true, userId: owner });
    expect(await getFgoAccount(owner, "KR")).toMatchObject({ data: { qp: 100 } });
    const [accountCollection] = await getDb().select().from(collections).where(and(eq(collections.userId, owner), sql`${collections.schema} = ${JSON.stringify(marker("KR"))}::jsonb`));
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ id: accountCollection.id, schema: marker("KR") }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ collectionId: accountCollection.id, values: { ...data(), qp: 100 } }));
    expect(await listGameRecords(owner, profile.key)).toEqual([legacy]);
  });
});
