import { describe, expect, it } from "vitest";

import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createGameRecordSchema, createGameRecordUpdateSchema, deleteGameRecordSchema } from "@/modules/game-hub/schemas";

const profile = GAME_PROFILES[0];
const input = () => ({ ...createEmptyGameRecord(profile), title: "나의 장비" });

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
});
