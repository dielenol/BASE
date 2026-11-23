import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecord, getGameRecord, listGameRecordCounts, listGameRecords } from "@/modules/game-hub/repository";
import { wuwaCatalog } from "@/modules/wuthering-waves/catalog";
import { getWuwaInventory, saveWuwaInventory } from "@/modules/wuthering-waves/inventory-repository";
import { createEmptyWuwaInventory, type WuwaInventoryState } from "@/modules/wuthering-waves/inventory-state";

const marker = { kind: "game-workspace", version: 1, gameKey: "wuthering-waves", scope: "echo-inventory" };
const sourceId = "wuthering-waves-echo-inventory";
const entry = wuwaCatalog.echoes.find((echo) => echo.sonataIds.length)!;
const state: WuwaInventoryState = { version: 1, echoes: [{ id: "owned-1", echoId: entry.id, setId: entry.sonataIds[0], name: "에코", main: "공격력", role: "딜러", level: 25, tuned: 5, locked: true, stats: { critRate: 10.5 } }] };
const owners: string[] = [];
async function owner() {
  const id = randomUUID();
  await getDb().insert(users).values({ id, email: `wuwa-inventory-${id}@life-os.test` }); owners.push(id); return id;
}
afterAll(async () => { for (const id of owners) await getDb().delete(users).where(eq(users.id, id)); await getPool().end(); });

describe("Wuthering Waves account-wide echo persistence", () => {
  it("reads defaults without creating collections or records", async () => {
    const id = await owner(); expect(await getWuwaInventory(id)).toEqual({ state: createEmptyWuwaInventory(), updatedAt: null });
    expect(await getDb().select().from(collections).where(eq(collections.userId, id))).toEqual([]);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, id))).toEqual([]);
  });
  it("roundtrips user-scoped records, validates catalog references and advances revisions", async () => {
    const id = await owner(); const stranger = await owner(); const saved = await saveWuwaInventory(id, state, null);
    expect(saved.state).toEqual(state); expect(await getWuwaInventory(id)).toEqual(saved);
    expect((await getWuwaInventory(stranger)).updatedAt).toBeNull();
    await expect(saveWuwaInventory(stranger, state, saved.updatedAt)).rejects.toMatchObject({ status: 409 });
    const updated = await saveWuwaInventory(id, { ...state, echoes: [{ ...state.echoes[0], name: "수정" }] }, saved.updatedAt);
    expect(updated.updatedAt! > saved.updatedAt!).toBe(true);
    const [collection] = await getDb().select().from(collections).where(eq(collections.userId, id));
    expect(collection).toMatchObject({ gameId: null, schema: marker });
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, id))).toEqual([expect.objectContaining({ collectionId: collection.id, sourceId, values: updated.state })]);
    for (const invalid of [
      { ...state, echoes: [state.echoes[0], state.echoes[0]] },
      { ...state, echoes: [{ ...state.echoes[0], echoId: "missing" }] },
      { ...state, echoes: [{ ...state.echoes[0], setId: "missing" }] },
      { ...state, echoes: [{ ...state.echoes[0], level: 0, tuned: 1 }] },
    ]) await expect(saveWuwaInventory(id, invalid, updated.updatedAt)).rejects.toHaveProperty("name", "ZodError");
    expect(await getWuwaInventory(id)).toEqual(updated);
    const historic = { ...state, echoes: [{ ...state.echoes[0], echoId: "obsolete", setId: "obsolete" }] };
    await getDb().update(collectionRecords).set({ values: historic }).where(eq(collectionRecords.userId, id));
    expect((await getWuwaInventory(id)).state).toEqual(historic);
  });
  it("serializes initial races and stale CAS without losing winning changes", async () => {
    const id = await owner();
    const initial = await Promise.allSettled([saveWuwaInventory(id, state, null), saveWuwaInventory(id, createEmptyWuwaInventory(), null)]);
    expect(initial.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(initial.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "WUWA_INVENTORY_CONFLICT" } });
    const loaded = await getWuwaInventory(id);
    const writes = await Promise.allSettled([saveWuwaInventory(id, state, loaded.updatedAt), saveWuwaInventory(id, createEmptyWuwaInventory(), loaded.updatedAt)]);
    expect(writes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(writes.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const winner = writes.find((result) => result.status === "fulfilled");
    expect(await getWuwaInventory(id)).toEqual(winner?.status === "fulfilled" ? winner.value : undefined);
    await expect(saveWuwaInventory(id, state, null)).rejects.toMatchObject({ status: 409 });
    expect(await getDb().select().from(collections).where(eq(collections.userId, id))).toHaveLength(1);
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, id))).toHaveLength(1);
  });
  it("advances future microsecond timestamps monotonically", async () => {
    const id = await owner(); await saveWuwaInventory(id, state, null);
    await getDb().update(collectionRecords).set({ updatedAt: sql`'2037-01-01T00:00:00.123456Z'::timestamptz` }).where(eq(collectionRecords.userId, id));
    const loaded = await getWuwaInventory(id); expect(loaded.updatedAt).toBe("2037-01-01T00:00:00.123Z");
    expect((await saveWuwaInventory(id, state, loaded.updatedAt)).updatedAt).toBe("2037-01-01T00:00:00.124Z");
  });
  it("requires the exact marker and both record/collection owners, refusing foreign-owned occupied records", async () => {
    const id = await owner(); const stranger = await owner();
    const rows = await getDb().insert(collections).values([
      { userId: stranger, name: "외부", schema: marker },
      { userId: id, name: "다른 범위", schema: { ...marker, scope: "account" } },
      { userId: id, name: "추가 속성", schema: { ...marker, extra: true } },
    ]).returning();
    for (const collection of rows) await getDb().insert(collectionRecords).values({ userId: id, collectionId: collection.id, sourceId, title: "외부", values: { ...state } });
    expect((await getWuwaInventory(id)).updatedAt).toBeNull(); expect((await getWuwaInventory(stranger)).updatedAt).toBeNull();
    await saveWuwaInventory(id, state, null);
    const [collection] = await getDb().select().from(collections).where(and(eq(collections.userId, id), sql`${collections.schema} = ${JSON.stringify(marker)}::jsonb`));
    await getDb().update(collectionRecords).set({ userId: stranger }).where(eq(collectionRecords.collectionId, collection.id));
    expect((await getWuwaInventory(id)).updatedAt).toBeNull(); expect((await getWuwaInventory(stranger)).updatedAt).toBeNull();
    await expect(saveWuwaInventory(id, state, null)).rejects.toMatchObject({ status: 409 });
    expect((await getDb().select().from(collectionRecords).where(eq(collectionRecords.collectionId, collection.id)))[0].userId).toBe(stranger);
  });
  it("keeps build records independent and includes inventory in backups without inflating build counts", async () => {
    const id = await owner(); const profile = getGameProfile("wuthering-waves")!;
    const build = await createGameRecord(id, "wuthering-waves", { ...createEmptyGameRecord(profile), title: "독립 빌드" });
    await saveWuwaInventory(id, state, null);
    expect(await getGameRecord(id, "wuthering-waves", build.id)).toEqual(build);
    expect(await listGameRecords(id, "wuthering-waves")).toEqual([build]); expect(await listGameRecordCounts(id)).toEqual({ "wuthering-waves": 1 });
    const backup = await buildBackupEnvelope(id);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ schema: marker }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ sourceId, values: state }));
  });
});
