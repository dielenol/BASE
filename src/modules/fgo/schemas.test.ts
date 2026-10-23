import { describe, expect, it } from "vitest";

import { fgoAccountDataSchema, saveFgoAccountSchema } from "@/modules/fgo/schemas";
import { createFgoProbabilityDraft } from "./probability-draft";
import { createFgoBattleDraft } from "./battle-draft";
import { emptyFgoAccount, newOwnedServant } from "@/modules/fgo/types";

const data = () => ({ ...emptyFgoAccount("KR").data, servants: [newOwnedServant(100100)], equips: [{ id: 930001, level: 1, copies: 1, limitBreak: false }], inventory: { "6501": 10 } });

describe("FGO account validation", () => {
  it("loads old account and draft payloads with independent empty plans", () => {
    const legacy = { servants: [], equips: [], inventory: {}, qp: 123 };
    const first = saveFgoAccountSchema.parse({ data: legacy, expectedUpdatedAt: null });
    const second = fgoAccountDataSchema.parse(legacy);
    expect(first.data).toEqual({ ...emptyFgoAccount("KR").data, qp: 123 });
    first.data.summonPlanning.wallet.quartz = 900;
    expect(second.summonPlanning.wallet.quartz).toBe(0);
    expect(legacy).not.toHaveProperty("summonPlanning");
  });

  it.each(["http://example.com", "javascript:alert(1)", "https://user:secret@example.com", "not a URL"])("rejects unsafe or malformed manual sources %s", (sourceUrl) => {
    const input = data();
    input.summonPlanning.schedules.push({ id: "00000000-0000-4000-8000-000000000001", title: "예상 픽업", kind: "pickup", startDate: "2026-10-23", endDate: "2026-10-30", confidence: "estimated", sourceUrl, note: "" });
    expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
  });

  it("accepts a complete snapshot and an explicit first-save token", () => {
    expect(saveFgoAccountSchema.parse({ data: data(), expectedUpdatedAt: null })).toEqual({ data: data(), expectedUpdatedAt: null });
    expect(saveFgoAccountSchema.safeParse({ data: data(), expectedUpdatedAt: "2026-10-23T00:00:00.001Z" }).success).toBe(true);
  });

  it.each([0, -1, 1.5, NaN, Infinity, 2_000_000_001])("rejects invalid entity ID %s", (id) => {
    const input = data();
    input.servants[0].id = id;
    expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
    input.servants = [];
    input.equips[0].id = id;
    expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
  });

  it("rejects duplicate servants and equips", () => {
    const servants = data();
    servants.servants.push(newOwnedServant(servants.servants[0].id));
    expect(fgoAccountDataSchema.safeParse(servants).success).toBe(false);
    const equips = data();
    equips.equips.push({ ...equips.equips[0] });
    expect(fgoAccountDataSchema.safeParse(equips).success).toBe(false);
  });

  it.each(["-1", "0", "01", "abc", "1.5", "2000000001", "__proto__"])("rejects invalid inventory key %s", (id) => {
    expect(fgoAccountDataSchema.safeParse({ ...data(), inventory: { [id]: 1 } }).success).toBe(false);
  });

  it.each([-1, 1.5, NaN, Infinity, 2_000_000_001])("rejects invalid inventory and QP amount %s", (amount) => {
    expect(fgoAccountDataSchema.safeParse({ ...data(), qp: amount }).success).toBe(false);
    expect(fgoAccountDataSchema.safeParse({ ...data(), inventory: { "6501": amount } }).success).toBe(false);
  });

  it("requires exact skill slots and bounded integer progression", () => {
    for (const field of ["current", "target"] as const) {
      for (const patch of [{ ascension: -1 }, { ascension: 5 }, { skills: [1, 1] }, { skills: [1, 1, 11] }, { skills: [0, 1, 1] }, { appendSkills: [0, 0, 0] }, { appendSkills: [0, 0, 0, 0, 11] }]) {
        const input = data();
        Object.assign(input.servants[0][field], patch);
        expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
      }
    }
    for (const patch of [{ level: 0 }, { level: 121 }, { npLevel: 0 }, { npLevel: 6 }]) {
      const input = data();
      Object.assign(input.servants[0], patch);
      expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
    }
    for (const patch of [{ level: 0 }, { level: 101 }, { copies: 0 }, { copies: 1000 }]) {
      const input = data();
      Object.assign(input.equips[0], patch);
      expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
    }
  });

  it("rejects goals below current ascension and any skill slot", () => {
    const input = data();
    input.servants[0].current.ascension = 1;
    expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
    input.servants[0].target.ascension = 1;
    for (const key of ["skills", "appendSkills"] as const) {
      for (let index = 0; index < input.servants[0].current[key].length; index++) {
        input.servants[0].current[key][index] += 1;
        expect(fgoAccountDataSchema.safeParse(input).success).toBe(false);
        input.servants[0].target[key][index] += 1;
      }
    }
    expect(fgoAccountDataSchema.safeParse(input).success).toBe(true);
  });

  it("rejects unexpected fields at every object boundary and requires the save token", () => {
    const input = data();
    for (const invalid of [
      { ...input, userId: "forged" },
      { ...input, servants: [{ ...input.servants[0], owner: "forged" }] },
      { ...input, servants: [{ ...input.servants[0], current: { ...input.servants[0].current, secret: true } }] },
      { ...input, equips: [{ ...input.equips[0], owner: "forged" }] },
    ]) expect(fgoAccountDataSchema.safeParse(invalid).success).toBe(false);
    expect(saveFgoAccountSchema.safeParse({ data: input }).success).toBe(false);
    expect(saveFgoAccountSchema.safeParse({ data: input, expectedUpdatedAt: null, userId: "forged" }).success).toBe(false);
    expect(saveFgoAccountSchema.safeParse({ data: input, expectedUpdatedAt: "bad-token" }).success).toBe(false);
  });
  it("persists bounded unfinished calculator inputs and rejects malformed nested state", () => {
    const snapshot = data();
    snapshot.calculators.probability = createFgoProbabilityDraft("KR");
    snapshot.calculators.probability.rawInputs["ordinary:quartz"] = { value: 300, text: "-" };
    snapshot.calculators.battle = createFgoBattleDraft(100100);
    expect(fgoAccountDataSchema.parse(snapshot)).toEqual(snapshot);
    const malformed = structuredClone(snapshot);
    malformed.calculators.probability!.rawInputs["ordinary:quartz"].text = "0".repeat(65);
    expect(fgoAccountDataSchema.safeParse(malformed).success).toBe(false);
    malformed.calculators = structuredClone(snapshot.calculators);
    malformed.calculators.battle!.turns[0].enemies[0].breakBars = [-1];
    expect(fgoAccountDataSchema.safeParse(malformed).success).toBe(false);
    expect(fgoAccountDataSchema.safeParse({ ...snapshot, calculators: { ...snapshot.calculators, owner: "forged" } }).success).toBe(false);
  });

});
