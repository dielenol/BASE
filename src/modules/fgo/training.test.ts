import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import fixture from "./fixtures/training.json";
import { normalizeFgoDetail } from "./atlas";
import { calculateFgoEquipTraining, calculateFgoServantTraining } from "./training";
import { defaultFgoEquipTraining, defaultFgoServantTraining } from "./training-types";
import { emptyFgoAccount, newOwnedServant, type FgoOwnedEquip } from "./types";
import { calculateFgoPlan } from "./domain";
import { fgoAccountDataSchema } from "./schemas";

const servant = normalizeFgoDetail(fixture.servant, "servant", fixture.grailCosts);
const equip = normalizeFgoDetail(fixture.equip, "equip");
const ownedServant = () => ({ ...newOwnedServant(servant.id), targetLevel: 2, training: defaultFgoServantTraining() });
const ownedEquip = (): FgoOwnedEquip => ({ id: equip.id, level: 1, targetLevel: 20, copies: 1, limitBreak: false, training: defaultFgoEquipTraining() });

describe("actual Atlas training data", () => {
  it("normalizes actual EXP curves, ascension caps and server grail costs without a manufactured growth formula", () => {
    expect(servant.training?.expGrowth).toHaveLength(120);
    expect(servant.training?.expGrowth[119]).toBe(426541500);
    expect(servant.training?.ascensionMaxLevels).toEqual({ "0": 50, "1": 60, "2": 70, "3": 80, "4": 90 });
    expect(servant.training?.grailCosts?.["1"]).toEqual({ qp: 9000000, addLvMax: 2 });
    expect(equip.training?.ascensionMaxLevels).toEqual({ "0": 20, "1": 40, "2": 60, "3": 80, "4": 100 });
  });
  it("uses partial current EXP and chosen class bonus/card rarity", () => {
    const owned = ownedServant();
    owned.targetLevel = 20;
    owned.training.expProgress = 50;
    const same = calculateFgoServantTraining(owned, servant);
    expect(same).toMatchObject({ exp: 132950, cards: 2, levelingQp: 1200, grails: 0, coins: 0 });
    owned.training.sameClass = false;
    owned.targetLevel = 19;
    expect(calculateFgoServantTraining(owned, servant).cards).toBe(2);
    owned.training.cardRarity = 4;
    expect(calculateFgoServantTraining(owned, servant).cards).toBe(5);
  });
  it("charges material batches at their starting level and discards overflow at ascension caps", () => {
    const owned = ownedServant(); owned.targetLevel = 60; owned.target.ascension = 1;
    const together = calculateFgoServantTraining(owned, servant);
    owned.training.batchSize = 1;
    const individually = calculateFgoServantTraining(owned, servant);
    expect(together.error).toBeUndefined();
    expect(together.cards).toBe(38);
    expect(individually.cards).toBe(together.cards);
    expect(individually.levelingQp!).toBeGreaterThan(together.levelingQp!);
  });
  it("charges every additional grail above 100 and 30 servant coins per two levels", () => {
    const owned = ownedServant(); owned.level = 100; owned.targetLevel = 120; owned.current.ascension = owned.target.ascension = 4; owned.training.grails = 5;
    expect(calculateFgoServantTraining(owned, servant)).toMatchObject({ exp: 406230000, grails: 10, coins: 300, grailQp: 150000000 });
    owned.targetLevel = 101;
    expect(calculateFgoServantTraining(owned, servant)).toMatchObject({ grails: 1, coins: 30 });
    owned.training.grails = 6;
    expect(calculateFgoServantTraining(owned, servant)).toMatchObject({ grails: 0, coins: 0 });
  });
  it("rejects unsupported caps, missing coin costs, downgraded levels, and impossible partial EXP without showing zero", () => {
    const owned = ownedServant(); owned.targetLevel = 51;
    expect(calculateFgoServantTraining(owned, servant)).toMatchObject({ exp: null, levelingQp: null, error: expect.any(String) });
    owned.targetLevel = 2; owned.training.expProgress = 100;
    expect(calculateFgoServantTraining(owned, servant).error).toContain("EXP");
    owned.training.expProgress = 0; owned.level = 3;
    expect(calculateFgoServantTraining(owned, servant).error).toBeTruthy();
    owned.level = 100; owned.targetLevel = 102; owned.current.ascension = owned.target.ascension = 4; owned.training.grails = 5;
    expect(calculateFgoServantTraining(owned, { ...servant, coin: undefined }).error).toContain("코인");
    expect(calculateFgoServantTraining(owned).exp).toBeNull();
  });
  it("computes CE EXP and material count but keeps unknown QP unknown until explicitly configured", () => {
    const owned = ownedEquip();
    expect(calculateFgoEquipTraining(owned, equip)).toMatchObject({ exp: 133000, cards: 8, levelingQp: null, estimated: true });
    owned.training!.qpPerFeed = 500;
    expect(calculateFgoEquipTraining(owned, equip).levelingQp).toBe(4000);
    owned.targetLevel = 100;
    expect(calculateFgoEquipTraining(owned, equip).error).toContain("해방");
    owned.limitBreak = true; owned.training!.limitBreakCount = 4;
    expect(calculateFgoEquipTraining(owned, equip)).toMatchObject({ exp: 16665000, cards: 926 });
    owned.training!.expProgress = 99;
    expect(calculateFgoEquipTraining(owned, equip).exp).toBe(16664901);
  });
  it("treats a no-op CE goal as a verified zero expense even without an assumed QP rate", () => {
    const data = emptyFgoAccount("KR").data;
    const owned = ownedEquip(); owned.targetLevel = owned.level;
    data.equips = [owned];
    expect(calculateFgoEquipTraining(owned, equip)).toMatchObject({ exp: 0, cards: 0, levelingQp: 0 });
    expect(calculateFgoPlan(data, [equip]).incompleteIds).toEqual([]);
  });
  it("rejects unsafe individual CE QP and unsafe aggregate estimates without turning unknown costs into zero", () => {
    const owned = ownedEquip(); owned.targetLevel = 100; owned.limitBreak = true; owned.training = { ...defaultFgoEquipTraining(true), materialExp: 1, qpPerFeed: 2_000_000_000 };
    expect(calculateFgoEquipTraining(owned, equip)).toMatchObject({ levelingQp: null, error: expect.stringContaining("범위") });
    owned.training.materialExp = 10;
    const data = emptyFgoAccount("KR").data;
    data.equips = [0, 1, 2].map((index) => ({ ...owned, id: equip.id + index }));
    const plan = calculateFgoPlan(data, [0, 1, 2].map((index) => ({ ...equip, id: equip.id + index })));
    expect(Number.isSafeInteger(plan.estimatedQp)).toBe(true);
    expect(plan.incompleteIds).toEqual([equip.id + 2]);
    expect(plan.training?.[2]).toMatchObject({ levelingQp: null, error: expect.stringContaining("합계") });
  });
  it("aggregates grails/coins with normal material inventory and includes explicitly estimated CE QP once", () => {
    const data = emptyFgoAccount("KR").data;
    const owned = ownedServant(); owned.level = 100; owned.targetLevel = 102; owned.current.ascension = owned.target.ascension = 4; owned.training.grails = 5;
    data.servants = [owned]; const ce = ownedEquip(); ce.training!.qpPerFeed = 500; data.equips = [ce];
    data.inventory["7999"] = 1; data.inventory[String(servant.coin!.id)] = 10;
    const plan = calculateFgoPlan(data, [servant, equip]);
    expect(plan.materials.find((need) => need.item.id === 7999)).toMatchObject({ required: 1, missing: 0 });
    expect(plan.materials.find((need) => need.item.id === servant.coin!.id)).toMatchObject({ required: 30, missing: 20 });
    expect(plan.estimatedQp).toBe(4000);
    expect(plan.qp).toBe(plan.training![0].levelingQp! + 15000000);
    expect(plan.incompleteIds).toEqual([]);
    expect(plan.training).toHaveLength(2);
  });
  it("keeps old snapshots unchanged and validates all new saved training settings", () => {
    const data = emptyFgoAccount("KR").data; data.servants = [newOwnedServant(1)];
    expect(fgoAccountDataSchema.parse(data)).toEqual(data);
    data.servants = [ownedServant()]; data.equips = [ownedEquip()];
    expect(fgoAccountDataSchema.parse(data)).toEqual(data);
    for (const patch of [{ expProgress: -1 }, { grails: 21 }, { cardRarity: 3 }, { batchSize: 0 }]) {
      expect(fgoAccountDataSchema.safeParse({ ...data, servants: [{ ...data.servants[0], training: { ...data.servants[0].training, ...patch } }] }).success).toBe(false);
    }
    for (const patch of [{ materialExp: 0 }, { limitBreakCount: 4 }, { qpPerFeed: -1 }, { expProgress: 1.5 }]) {
      expect(fgoAccountDataSchema.safeParse({ ...data, equips: [{ ...data.equips[0], training: { ...data.equips[0].training, ...patch } }] }).success).toBe(false);
    }
    expect(fgoAccountDataSchema.safeParse({ ...data, servants: [{ ...data.servants[0], level: 3, targetLevel: 2 }] }).success).toBe(false);
  });
});
