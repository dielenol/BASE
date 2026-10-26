import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, games, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { createFgoProbabilityDraft } from "@/modules/fgo/probability-draft";
import { createFgoBattleDraft } from "@/modules/fgo/battle-draft";
import { createFgoEventDraft, createFgoEventPlanDraft } from "@/modules/fgo/event-draft";
import { defaultFgoEquipTraining, defaultFgoServantTraining } from "@/modules/fgo/training-types";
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
const data = (): FgoAccountData => ({ ...emptyFgoAccount("KR").data, servants: [newOwnedServant(100100)], equips: [{ id: 930001, level: 30, copies: 2, limitBreak: false }], inventory: { "6501": 12 }, qp: 10_000_000 });
const plannedData = (): FgoAccountData => ({
  ...data(),
  summonPlanning: {
    wallet: { asOfDate: "2026-10-23", quartz: 870, tickets: 12, fragments: 6 },
    income: [{ id: "00000000-0000-4000-8000-000000000001", title: "매주 로그인", date: "2026-10-24", frequency: "weekly", until: "2026-12-31", quartz: 3, tickets: 1, fragments: 7 }],
    targets: [{ id: "00000000-0000-4000-8000-000000000002", title: "단테 목표", date: "2026-11-01", sourceId: "pickup:50030851", quartz: 900, tickets: 10, bonusProgress: 9, pityProgress: 17, ratePercent: 0.8, guarantee: true }],
    schedules: [{ id: "00000000-0000-4000-8000-000000000003", title: "직접 입력한 예상 픽업", kind: "pickup", startDate: "2026-11-01", endDate: "2026-11-07", confidence: "estimated", sourceUrl: "https://api.atlasacademy.io/nice/JP/gacha/50044001", note: "JP 공개 일정을 참고한 개인 예상이며 KR 확정 일정이 아닙니다." }],
  },
});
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

  it("defaults legacy raw snapshots on read without rewriting them and upgrades the same snapshot on save", async () => {
    const owner = await createUser();
    const legacyData = { servants: [newOwnedServant(100100)], equips: [], inventory: { "6501": 8 }, qp: 23 };
    const [collection] = await getDb().insert(collections).values({ userId: owner, name: "기존 FGO 계정", schema: marker("KR") }).returning();
    const [record] = await getDb().insert(collectionRecords).values({ userId: owner, collectionId: collection.id, title: "계정 스냅샷", values: legacyData }).returning();

    const loaded = await getFgoAccount(owner, "KR");
    expect(loaded).toEqual({ region: "KR", updatedAt: record.updatedAt.toISOString(), data: { ...emptyFgoAccount("KR").data, ...legacyData } });
    expect(await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner))).toEqual([record]);
    expect(await getDb().select().from(collections).where(eq(collections.userId, owner))).toEqual([collection]);
    expect(await getFgoAccount(owner, "JP")).toEqual(emptyFgoAccount("JP"));

    const upgradedData = { ...loaded.data, summonPlanning: plannedData().summonPlanning };
    const saved = await saveFgoAccount(owner, "KR", upgradedData, loaded.updatedAt);
    expect(saved.data).toEqual(upgradedData);
    expect(saved.updatedAt! > loaded.updatedAt!).toBe(true);
    expect(await getFgoAccount(owner, "KR")).toEqual(saved);
    const records = await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ id: record.id, collectionId: collection.id, values: upgradedData });
  });

  it("persists complete summon plans per region and preserves them after a stale planning save", async () => {
    const owner = await createUser();
    const krData = plannedData();
    const jpData = plannedData();
    jpData.summonPlanning.wallet = { asOfDate: "2026-10-24", quartz: 42, tickets: 1, fragments: 0 };
    jpData.summonPlanning.income = [];
    jpData.summonPlanning.targets[0] = { ...jpData.summonPlanning.targets[0], title: "일본 계정 목표", bonusProgress: 0, pityProgress: 329, guarantee: false };
    jpData.summonPlanning.schedules[0] = { ...jpData.summonPlanning.schedules[0], title: "일본 개인 메모", confidence: "confirmed" };
    const kr = await saveFgoAccount(owner, "KR", krData, null);
    const jp = await saveFgoAccount(owner, "JP", jpData, null);
    expect((await getFgoAccount(owner, "KR")).data.summonPlanning).toEqual(krData.summonPlanning);
    expect((await getFgoAccount(owner, "JP")).data.summonPlanning).toEqual(jpData.summonPlanning);

    const changed = { ...krData, summonPlanning: { ...krData.summonPlanning, wallet: { ...krData.summonPlanning.wallet, quartz: 903 } } };
    const latest = await saveFgoAccount(owner, "KR", changed, kr.updatedAt);
    await expect(saveFgoAccount(owner, "KR", krData, kr.updatedAt)).rejects.toMatchObject({ status: 409, code: "FGO_ACCOUNT_CONFLICT" });
    expect(await getFgoAccount(owner, "KR")).toEqual(latest);
    expect(await getFgoAccount(owner, "JP")).toEqual(jp);
    const records = await getDb().select().from(collectionRecords).where(eq(collectionRecords.userId, owner));
    expect(records).toHaveLength(2);
    expect(records.map((record) => record.values)).toEqual(expect.arrayContaining([changed, jpData]));
  });


  it("round-trips calculator inputs including unfinished text with regional and conflict isolation", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const snapshot = data();
    snapshot.servants[0].level = 100;
    snapshot.servants[0].targetLevel = 102;
    snapshot.servants[0].training = { ...defaultFgoServantTraining(), expProgress: 100, grails: 5 };
    snapshot.servants[0].current.ascension = 4;
    snapshot.servants[0].target.ascension = 4;
    snapshot.equips[0].targetLevel = 100;
    snapshot.equips[0].training = { ...defaultFgoEquipTraining(true), qpPerFeed: 500 };
    snapshot.equips[0].limitBreak = true;
    const probability = createFgoProbabilityDraft("KR");
    probability.rawInputs["ordinary:quartz"] = { value: 300, text: "-" };
    probability.mode = "eleven";
    probability.values.guaranteedDraws = 2;
    probability.extraGuaranteedSlots = [{ id: "different-pool", rateText: "12.5" }, { id: "unfinished-pool", rateText: "" }];
    const battle = createFgoBattleDraft(100100);
    battle.turns[0].enemies[0].breakBars = [200000, 300000];
    battle.turns[0].enemies[0].guts = [1000];
    battle.turns[0].actions = [{ kind: "np", target: 0, critical: false }, { kind: "arts", target: 0, critical: true }];
    battle.skillUses = [{ skillId: 101, level: 10, turn: 1 }];
    battle.replacement = { servantId: 200100, equipId: 9400310, level: 80, ceLevel: 100, npLevel: 2, npId: 200101, fou: 1000, attackBonus: 0, overcharge: 1, initialGauge: 100, automaticEffects: true, ceLimit: 4, skillUses: [] };
    battle.turns[1].attacker = 1;
    const event = createFgoEventDraft();
    event.eventId = 80520;
    event.plans["80520"] = { ...createFgoEventPlanDraft(48), purchases: { "1": 7 }, pointTargets: { "94024004": 100000 }, pointBase: { "94024004": 100 }, percentageBonuses: { "94024004": 60 }, apDiscount: 50, effectiveAp: 13 };
    snapshot.calculators = { battle, event, probability };
    const saved = await saveFgoAccount(owner, "KR", snapshot, null);
    expect((await getFgoAccount(owner, "KR")).data.calculators).toEqual(snapshot.calculators);
    expect((await getFgoAccount(owner, "KR")).data.servants).toEqual(snapshot.servants);
    expect((await getFgoAccount(owner, "KR")).data.equips).toEqual(snapshot.equips);
    expect((await getFgoAccount(owner, "JP")).data.calculators).toEqual(emptyFgoAccount("JP").data.calculators);
    expect((await getFgoAccount(stranger, "KR")).data.calculators).toEqual(emptyFgoAccount("KR").data.calculators);
    await expect(saveFgoAccount(owner, "KR", data(), null)).rejects.toMatchObject({ status: 409 });
    expect(await getFgoAccount(owner, "KR")).toEqual(saved);
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ values: snapshot }));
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
    const accountData = plannedData();
    const saved = await saveFgoAccount(owner, "KR", accountData, null);
    await saveFgoAccount(owner, "KR", { ...accountData, qp: 100 }, saved.updatedAt);
    expect(await listGameRecords(owner, profile.key)).toEqual([legacy]);
    expect(await listGameRecordCounts(owner)).toEqual({ "fate-grand-order": 1 });
    const [unchanged] = await getDb().select().from(collectionRecords).where(eq(collectionRecords.id, before[0].id));
    expect(unchanged).toEqual(before[0]);
    expect(await migrateKnowledgePages({ apply: false, userId: owner })).toMatchObject({ collectionsToConvert: 0, recordsToConvert: 0 });
    await migrateKnowledgePages({ apply: true, userId: owner });
    expect(await getFgoAccount(owner, "KR")).toMatchObject({ data: { qp: 100, summonPlanning: accountData.summonPlanning } });
    const [accountCollection] = await getDb().select().from(collections).where(and(eq(collections.userId, owner), sql`${collections.schema} = ${JSON.stringify(marker("KR"))}::jsonb`));
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.collections).toContainEqual(expect.objectContaining({ id: accountCollection.id, schema: marker("KR") }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ collectionId: accountCollection.id, values: { ...accountData, qp: 100 } }));
    expect(await listGameRecords(owner, profile.key)).toEqual([legacy]);
  });
});
