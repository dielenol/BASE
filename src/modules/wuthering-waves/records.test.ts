import { describe, expect, it } from "vitest";

import { createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createWuwaBuild, readWuwaRecords, readWuwaSave, toWuwaRecordInput, updateWuwaField, updateWuwaTable, WUWA_PROFILE, wuwaRecordInputSchema } from "./records";

describe("Wuthering Waves build records", () => {
  it("creates independent defaults and a stable UUID identity", () => {
    const first = createWuwaBuild({ id: "1501", name: "금희" }, "3.8");
    const second = createWuwaBuild();
    expect(first).toMatchObject({ title: "금희 빌드", fields: { resonatorId: "1501", resonator: "금희", version: "3.8", level: "1", targetLevel: "90", phase: "0", targetPhase: "6", weaponLevel: "1", weaponRank: "1" } });
    expect(first.fields.clientId).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
    expect(second.fields.clientId).not.toBe(first.fields.clientId);
    first.tables.echoes[0].echo = "원본 수정";
    expect(second.tables.echoes[0].echo).toBe("");
    expect(wuwaRecordInputSchema.parse(first)).toEqual(first);
  });

  it("preserves existing text, native tables and numeric utility content on edits", () => {
    const legacy = { ...createEmptyGameRecord(WUWA_PROFILE), title: "기존 기록", fields: { resonator: "기존 공명자", weapon: "무기 · 90", chain: "2돌", team: "팀 메모", stats: "기존 목표", weight_critRate: "2" }, tables: { echoes: [{ slot: "1 · 메인", echo: "기존 에코", main: "치명타", sub: "공격력" }], echoCandidates: [{ name: "기존 후보", critRate: "10.5" }], rotation: [{ order: "1", actor: "공명자", action: "교대" }], goals: [{ target: "목표", state: "필요" }] } };
    const edited = updateWuwaTable(updateWuwaField(legacy, "level", "80"), "teamMembers", [{ resonatorId: "1501", role: "주력" }]);
    expect(wuwaRecordInputSchema.parse(edited)).toEqual(edited);
    expect(edited.tables.echoCandidates).toEqual(legacy.tables.echoCandidates);
    expect(edited.fields.chain).toBe("2돌");
    expect(legacy.fields).not.toHaveProperty("level");
    const metadata = { ...edited, id: crypto.randomUUID(), gameKey: "wuthering-waves" as const, updatedAt: "2026-10-28T00:00:00.000Z" };
    expect(toWuwaRecordInput(metadata)).toEqual(edited);
    const copy = toWuwaRecordInput(metadata);
    copy.tables.echoes[0].echo = "다른 에코";
    expect(metadata.tables.echoes[0].echo).toBe("기존 에코");
  });

  it.each([
    ["level", "0"], ["targetLevel", "91"], ["phase", "7"], ["targetPhase", "-1"], ["weaponLevel", "3.5"], ["weaponRank", "6"],
  ])("rejects out-of-range %s=%s", (key, value) => {
    expect(wuwaRecordInputSchema.safeParse(updateWuwaField(createWuwaBuild(), key, value)).success).toBe(false);
  });

  it("enforces equipped, inventory, skill and team bounds", () => {
    const input = createWuwaBuild();
    for (const [key, row, limit] of [
      ["equippedEchoes", { slot: "1", candidateId: "one" }, 5],
      ["trainingInventory", { itemId: "one", owned: "0" }, 300],
      ["teamMembers", { resonatorId: "one", role: "주력" }, 3],
    ] as const) {
      expect(wuwaRecordInputSchema.safeParse(updateWuwaTable(input, key, Array.from({ length: limit }, () => ({ ...row })))).success).toBe(true);
      expect(wuwaRecordInputSchema.safeParse(updateWuwaTable(input, key, Array.from({ length: limit + 1 }, () => ({ ...row })))).success).toBe(false);
    }
    expect(wuwaRecordInputSchema.safeParse(updateWuwaTable(input, "skillTargets", [{ skillId: "normal", current: "0", target: "11" }])).success).toBe(false);
    expect(wuwaRecordInputSchema.safeParse(updateWuwaTable(input, "trainingInventory", [{ itemId: "one", owned: "-1" }])).success).toBe(false);
  });

  it("validates successful response metadata and complete payloads", () => {
    const record = { ...createWuwaBuild(), id: crypto.randomUUID(), gameKey: "wuthering-waves", updatedAt: "2026-10-28T00:00:00.000Z" };
    expect(readWuwaSave({ record })).toEqual(record);
    expect(readWuwaRecords({ records: [record] })).toEqual([record]);
    for (const invalid of [{ ...record, id: "broken" }, { ...record, updatedAt: "yesterday" }, { ...record, gameKey: "arknights" }, { ...record, fields: { level: "999" } }, { ...record, tables: { unknown: [] } }]) {
      expect(() => readWuwaSave({ record: invalid })).toThrow();
    }
  });
});
