import { describe, expect, it } from "vitest";
import type { GameRecord } from "@/modules/game-hub/types";
import { ARKNIGHTS_CATALOG as catalog } from "./catalog";
import { assessLegacySquad, importLegacyRoster } from "./legacy";
import { createEmptyArknightsAccount, createEmptyOperatorProgress } from "./state";

const exusiai = catalog.operators.find((operator) => operator.id === "char_103_angel")!;
const record = (tables: GameRecord["tables"]): GameRecord => ({ id: "old", gameKey: "arknights", title: "옛 공략", status: "active", updatedAt: "2026-10-01T00:00:00Z", fields: {}, notes: "원본 메모", tables });
const owned = { operator: "ＥＸＵＳＩＡＩ", owned: "보유", elite: "2", level: "60", mastery: "3", module: "2" };
const requirement = { operator: "엑 시 아", skill: "S3", requiredElite: "2", requiredLevel: "60", requiredMastery: "3", requiredModule: "0" };

describe("safe legacy Arknights migration", () => {
  it("matches normalized KR/English names, imports only E/level, and preserves source/account", () => {
    const state = createEmptyArknightsAccount();
    const source = record({ roster: [owned] });
    const before = structuredClone(source);
    const result = importLegacyRoster(catalog, state, source);
    expect(result.imported).toBe(1);
    expect(result.state.roster[exusiai.id]).toEqual({ ...createEmptyOperatorProgress(), elite: 2, level: 60 });
    expect(result.skipped).toHaveLength(2);
    expect(state.roster).toEqual({});
    expect(source).toEqual(before);
  });

  it("never overwrites existing progression, including repeated imports", () => {
    const state = createEmptyArknightsAccount();
    state.roster[exusiai.id] = { ...createEmptyOperatorProgress(), elite: 1, level: 20 };
    const result = importLegacyRoster(catalog, state, record({ roster: [owned] }));
    expect(result.imported).toBe(0);
    expect(result.state.roster).toEqual(state.roster);
    const initial = importLegacyRoster(catalog, createEmptyArknightsAccount(), record({ roster: [owned] }));
    expect(importLegacyRoster(catalog, initial.state, record({ roster: [owned] })).imported).toBe(0);
  });

  it("rejects ambiguous duplicates, missing ownership, malformed and impossible progress", () => {
    for (const rows of [
      [owned, { ...owned, operator: "엑시아" }], [{ ...owned, owned: "미보유" }], [{ ...owned, owned: "" }],
      [{ ...owned, elite: "0", level: "90" }], [{ ...owned, elite: "-1" }], [{ ...owned, level: "60.5" }],
      [{ ...owned, level: "" }], [{ ...owned, mastery: "M3" }], [{ ...owned, operator: "unknown" }],
    ]) expect(importLegacyRoster(catalog, createEmptyArknightsAccount(), record({ roster: rows })).imported).toBe(0);
    expect(importLegacyRoster(catalog, createEmptyArknightsAccount(), { ...record({ roster: [owned] }), gameKey: "rimworld" }).imported).toBe(0);
  });

  it("maps explicit S3 mastery to S3 and reports training/ready against the common roster", () => {
    const state = createEmptyArknightsAccount();
    state.roster[exusiai.id] = { ...createEmptyOperatorProgress(), elite: 2, level: 60 };
    const source = record({ squad: [requirement] });
    const result = assessLegacySquad(catalog, state, source)[0];
    expect(result.status).toBe("training");
    expect(result.target?.masteries).toEqual({ [exusiai.skills[2].id]: 3 });
    expect(result.target?.skillLevel).toBe(7);
    expect(state.roster[exusiai.id].masteries).toEqual({});
    state.roster[exusiai.id] = result.target!;
    expect(assessLegacySquad(catalog, state, source)[0].status).toBe("ready");
  });

  it("does not invent skill or module identity and offers no invalid target", () => {
    const state = createEmptyArknightsAccount();
    for (const row of [
      { ...requirement, skill: "" }, { ...requirement, skill: "공격 스킬" },
      { ...requirement, requiredModule: "1", module: "1" },
      { ...requirement, requiredElite: "1" }, { ...requirement, requiredLevel: "10", requiredModule: "1", module: exusiai.modules[0].id },
      { ...requirement, requiredMastery: "" }, { ...requirement, requiredLevel: "100" },
    ]) {
      const result = assessLegacySquad(catalog, state, record({ squad: [row] }))[0];
      expect(result.status).toBe("unknown");
      expect(result.target).toBeUndefined();
    }
  });

  it("accepts an explicit module ID, handles unowned operators, and respects promotion resets", () => {
    const state = createEmptyArknightsAccount();
    const moduleRow = { ...requirement, requiredModule: "2", module: exusiai.modules[0].id };
    const result = assessLegacySquad(catalog, state, record({ squad: [moduleRow] }))[0];
    expect(result.status).toBe("unowned");
    expect(result.target?.modules).toEqual({ [exusiai.modules[0].id]: 2 });
    state.roster[exusiai.id] = { ...createEmptyOperatorProgress(), elite: 2, level: 1 };
    const lower = { ...requirement, requiredElite: "1", requiredLevel: "80", requiredMastery: "0" };
    expect(assessLegacySquad(catalog, state, record({ squad: [lower] }))[0].status).toBe("ready");
    expect(assessLegacySquad(catalog, state, record({ squad: [{ ...requirement, operator: "unknown" }] }))[0].operatorId).toBeNull();
    expect(assessLegacySquad(catalog, state, record({ squad: [{}] }))).toEqual([]);
  });
});
