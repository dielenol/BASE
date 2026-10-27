import { describe, expect, it } from "vitest";

import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createGameRecordSchema, createGameRecordUpdateSchema, deleteGameRecordSchema } from "@/modules/game-hub/schemas";
import type { GameField, GameProfile, GameRecordInput } from "@/modules/game-hub/types";

const profile = GAME_PROFILES[0];
const input = () => ({ ...createEmptyGameRecord(profile), title: "나의 장비" });
const numericTargets = GAME_PROFILES.flatMap((game) => [
  ...game.fields.filter((field) => field.inputType === "number").map((field) => ({ game, field, tableKey: undefined as string | undefined, name: `${game.key}.${field.key}` })),
  ...game.tables.flatMap((table) => table.columns.filter((field) => field.inputType === "number").map((field) => ({ game, field, tableKey: table.key as string | undefined, name: `${game.key}.${table.key}.${field.key}` }))),
]);

function numericInput(game: GameProfile, field: GameField, tableKey: string | undefined, value: string): GameRecordInput {
  return {
    title: "숫자 경계", status: "planned", notes: "",
    fields: tableKey ? {} : { [field.key]: value },
    tables: tableKey ? { [tableKey]: [{ [field.key]: value }] } : {},
  };
}

describe("game workspace input boundary", () => {
  it.each(GAME_PROFILES)("accepts optional empty fields and native rows for $key", (game) => {
    const schema = createGameRecordSchema(game);
    expect(schema.parse({ ...createEmptyGameRecord(game), title: "  저장한 기록  " }).title).toBe("저장한 기록");
    expect(schema.parse({ title: "최소 기록", status: "planned", fields: {}, tables: {}, notes: "" })).toMatchObject({ fields: {}, tables: {} });
  });

  it("rejects owner injection and keys from another game's fields, tables and rows", () => {
    const schema = createGameRecordSchema(profile);
    expect(schema.safeParse({ ...input(), userId: "someone" }).success).toBe(false);
    expect(schema.safeParse({ ...input(), fields: { stage: "EX-8" } }).success).toBe(false);
    expect(schema.safeParse({ ...input(), tables: { party: [] } }).success).toBe(false);
    expect(schema.safeParse({ ...input(), tables: { equipment: [{ slot: "무기", userId: "someone" }] } }).success).toBe(false);
  });

  it("rejects invalid options, status, blank titles and oversized cells or tables", () => {
    const schema = createGameRecordSchema(profile);
    for (const invalid of [
      { ...input(), title: "   " },
      { ...input(), title: "x".repeat(121) },
      { ...input(), status: "deleted" },
      { ...input(), fields: { weapon: "x".repeat(4_001) } },
      { ...input(), notes: "x".repeat(20_001) },
      { ...input(), tables: { equipment: [{ slot: "invalid" }] } },
      { ...input(), tables: { equipment: [{ item: "x".repeat(4_001) }] } },
      { ...input(), tables: { combos: Array.from({ length: 41 }, () => ({})) } },
      { ...input(), tables: { combos: Array.from({ length: 40 }, () => ({ input: "x".repeat(4_000) })) } },
    ]) expect(schema.safeParse(invalid).success).toBe(false);
  });

  it("requires version tokens for update and delete and rejects extra delete keys", () => {
    const expectedUpdatedAt = "2026-10-10T00:00:00.001Z";
    const update = createGameRecordUpdateSchema(profile);
    expect(update.safeParse(input()).success).toBe(false);
    expect(update.safeParse({ ...input(), expectedUpdatedAt: "not-a-date" }).success).toBe(false);
    expect(update.parse({ ...input(), expectedUpdatedAt }).expectedUpdatedAt).toBe(expectedUpdatedAt);
    expect(deleteGameRecordSchema.safeParse({}).success).toBe(false);
    expect(deleteGameRecordSchema.safeParse({ expectedUpdatedAt, userId: "someone" }).success).toBe(false);
    expect(deleteGameRecordSchema.parse({ expectedUpdatedAt })).toEqual({ expectedUpdatedAt });
  });

  it.each(numericTargets)("validates declared min/max/step and optional blanks for $name", ({ game, field, tableKey }) => {
    const schema = createGameRecordSchema(game);
    const accepts = (value: string) => schema.safeParse(numericInput(game, field, tableKey, value)).success;
    const min = field.min ?? 0;
    const max = field.max ?? 1_000_000_000;
    expect(accepts(String(min))).toBe(true);
    expect(accepts(String(max))).toBe(true);
    expect(accepts(String(min - 1))).toBe(false);
    expect(accepts(String(max + 1))).toBe(false);
    for (const blank of ["", " "]) expect(accepts(blank)).toBe(true);
    for (const malformed of ["unknown", "12개", "0x10", "NaN", "Infinity", "1e2", "1,000", "--1"]) expect(accepts(malformed)).toBe(false);
    expect(accepts(String(min + (field.step === "any" ? 0.5 : (field.step ?? 1) / 2)))).toBe(field.step === "any");
  });

  it("honors fractional steps relative to the declared minimum", () => {
    const game: GameProfile = { ...profile, fields: [{ key: "fraction", label: "분수 단위", inputType: "number", min: 0.25, max: 1.25, step: 0.25 }], tables: [] };
    const schema = createGameRecordSchema(game);
    for (const value of ["0.25", "0.5", "0.75", "1.25"]) expect(schema.safeParse(numericInput(game, game.fields[0], undefined, value)).success).toBe(true);
    for (const value of ["0", "0.3", "1.5"]) expect(schema.safeParse(numericInput(game, game.fields[0], undefined, value)).success).toBe(false);
  });

  it.each(GAME_PROFILES)("preserves old $key records without adding utility defaults or reading prose as numbers", (game) => {
    const primary = game.tables.find((table) => table.key === game.primaryTable)!;
    const oldTextColumn = primary.columns.find((column) => !column.options && column.inputType !== "number")!;
    const legacy: GameRecordInput = {
      title: "기존 기록", status: "active", notes: "추가 계산값이 없는 이전 기록",
      fields: { [game.fields[0].key]: "기존 자유 서술" },
      tables: { [game.primaryTable]: [{ [oldTextColumn.key]: "기존 자유 서술" }] },
    };
    const schema = createGameRecordSchema(game);
    expect(schema.parse(legacy)).toEqual(legacy);
    if (game.key === "arknights") {
      legacy.tables.squad = [{ operator: "엑시아 · 정예2 레벨60", skill: "S3", mastery: "M3", module: "X 2단계" }];
      expect(schema.parse(legacy).tables.squad).toEqual(legacy.tables.squad);
    }
  });

  it("preserves retired RimWorld data when loading and editing a mod configuration", () => {
    const game = GAME_PROFILES.find((game) => game.key === "rimworld")!;
    const oldRecord: GameRecordInput = {
      title: "이전 콜로니", status: "archived", notes: "기존 운영 메모",
      fields: { version: "1.5", dlc: "Royalty", seed: "숲 / 123", difficulty: "커스텀 철인", storyteller: "Cassandra / 부유한 탐험가" },
      tables: {
        mods: [{ name: "기존 모드", version: "1.5", order: "1", notes: "패키지 ID가 없는 이전 모드" }],
        journal: [{ day: "1년 봄 5일", event: "습격", action: "방어 성공" }],
        colonists: [{ name: "민", role: "의료", skills: "의료 12", condition: "오른팔 부상" }],
        goals: [{ target: "식량 확보", state: "완료" }],
      },
    };
    const loaded = createGameRecordSchema(game).parse(oldRecord);
    expect(loaded).toEqual(oldRecord);
    const changed = { ...loaded, fields: { ...loaded.fields, version: "1.6", dlc: "Royalty, Biotech" }, tables: { ...loaded.tables, mods: [{ packageId: "author.new", name: "새 모드" }] } };
    const edited = createGameRecordUpdateSchema(game).parse({ ...changed, expectedUpdatedAt: "2026-10-10T00:00:00.001Z" });
    expect(edited).toEqual({ ...changed, expectedUpdatedAt: "2026-10-10T00:00:00.001Z" });
    for (const key of ["seed", "difficulty", "storyteller"]) expect(edited.fields[key]).toBe(oldRecord.fields[key]);
    for (const key of ["journal", "colonists", "goals"]) expect(edited.tables[key]).toEqual(oldRecord.tables[key]);
    expect(edited.notes).toBe(oldRecord.notes);
    expect(edited.status).toBe(oldRecord.status);
    expect(oldRecord.fields.version).toBe("1.5");
  });

  it("retains strict limits and rejects unknown RimWorld legacy fields, tables and row keys", () => {
    const game = GAME_PROFILES.find((game) => game.key === "rimworld")!;
    const record = { ...createEmptyGameRecord(game), title: "기존 기록" };
    const schema = createGameRecordSchema(game);
    for (const invalid of [
      { ...record, fields: { unknown: "추가" } },
      { ...record, fields: { seed: "x".repeat(4001) } },
      { ...record, fields: { difficulty: 1 } },
      { ...record, tables: { retiredUnknown: [] } },
      { ...record, tables: { journal: [{ event: "습격", unknown: "추가" }] } },
      { ...record, tables: { colonists: [{ skills: "x".repeat(4001) }] } },
      { ...record, tables: { goals: [{ target: "식량", state: "invalid" }] } },
      ...["journal", "colonists", "goals"].map((key) => ({ ...record, tables: { [key]: Array.from({ length: 41 }, () => ({})) } })),
    ]) expect(schema.safeParse(invalid).success).toBe(false);
    const ordinary = createGameRecordSchema(profile);
    expect(ordinary.safeParse({ ...input(), fields: { seed: "RimWorld 전용" } }).success).toBe(false);
    expect(ordinary.safeParse({ ...input(), tables: { journal: [] } }).success).toBe(false);
  });

  it("accepts 500 RimWorld mods and rejects 501 without relaxing ordinary table limits", () => {
    const game = GAME_PROFILES.find((game) => game.key === "rimworld")!;
    const schema = createGameRecordSchema(game);
    const mods = Array.from({ length: 500 }, (_, index) => ({ name: `모드 ${index}`, packageId: `author.mod${index}` }));
    const record = { ...createEmptyGameRecord(game), title: "500개 모드", tables: { mods } };
    expect(schema.parse(record).tables.mods).toHaveLength(500);
    expect(schema.safeParse({ ...record, tables: { mods: [...mods, { name: "501번째", packageId: "author.extra" }] } }).success).toBe(false);
    expect(schema.safeParse({ ...record, tables: { journal: Array.from({ length: 41 }, () => ({ event: "일지" })) } }).success).toBe(false);
  });

  it("applies the whole-record 150,000 character budget at its exact boundary for create and update", () => {
    const record = { ...input(), tables: { combos: Array.from({ length: 36 }, () => ({ input: "x".repeat(4_000) })) }, notes: "" };
    const remaining = 150_000 - JSON.stringify(record).length;
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(20_000);
    record.notes = "x".repeat(remaining);
    expect(JSON.stringify(record)).toHaveLength(150_000);
    const create = createGameRecordSchema(profile);
    const update = createGameRecordUpdateSchema(profile);
    const expectedUpdatedAt = "2026-10-10T00:00:00.001Z";
    expect(create.safeParse(record).success).toBe(true);
    expect(update.safeParse({ ...record, expectedUpdatedAt }).success).toBe(true);
    const overBudget = { ...record, notes: `${record.notes}x` };
    expect(JSON.stringify(overBudget)).toHaveLength(150_001);
    expect(create.safeParse(overBudget).success).toBe(false);
    expect(update.safeParse({ ...overBudget, expectedUpdatedAt }).success).toBe(false);
  });
});
