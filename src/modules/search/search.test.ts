import { readFile, readdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { createEmptyGameRecord, GAME_PROFILES } from "@/modules/game-hub/catalog";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";
import { summarizeGameRecord } from "@/modules/game-hub/types";
import { decodeKnowledgeCursor, encodeKnowledgeCursor } from "@/modules/knowledge/schemas";
import { learningSearchMetadata } from "@/modules/search/learning-metadata";
import { searchQuerySchema } from "@/modules/search/schemas";
import { searchPattern } from "@/modules/search/types";

describe("bounded workspace searches", () => {
  it("escapes literal LIKE tokens and rejects unbounded query input", () => {
    expect(searchPattern("  50%_\\  ")).toBe("%50\\%\\_\\\\%");
    expect(searchQuerySchema.parse({ q: " hi ", type: "ledger", offset: "30", limit: "30" })).toMatchObject({ q: "hi", offset: 30, limit: 30 });
    for (const input of [{ limit: 31 }, { offset: -1 }, { offset: 10001 }, { type: "unknown" }, { q: "a".repeat(201) }]) expect(searchQuerySchema.safeParse(input).success).toBe(false);
  });
  it("round-trips stable timestamp and id cursors and tolerates invalid links", () => {
    const value = { updatedAt: new Date("2026-10-13T00:00:00.000Z"), id: "11111111-1111-4111-8111-111111111111" };
    expect(decodeKnowledgeCursor(encodeKnowledgeCursor(value))).toEqual({ ...value, updatedAt: value.updatedAt.toISOString() });
    const precise = { ...value, updatedAt: "2026-10-13T00:00:00.123456Z" };
    expect(decodeKnowledgeCursor(encodeKnowledgeCursor(precise))).toEqual(precise);
    expect(decodeKnowledgeCursor("broken")).toBeUndefined();
    expect(decodeKnowledgeCursor(btoa(JSON.stringify({ id: "bad", updatedAt: "bad" })))).toBeUndefined();
  });
  it("keeps generated lesson metadata synchronized without importing MDX", async () => {
    const names = (await readdir("learning/content/curriculum")).filter((name) => name.endsWith(".mdx")).sort();
    const actual = await Promise.all(names.map(async (name) => {
      const source = (await readFile(`learning/content/curriculum/${name}`, "utf8")).split("export const assignment")[0];
      return Object.fromEntries(["id", "slug", "title", "summary", "track"].map((key) => [key, JSON.parse(source.match(new RegExp(`\\b${key}:\\s*("(?:[^"\\\\]|\\\\.)*")`))![1])]));
    }));
    expect(learningSearchMetadata).toEqual(actual);
  });
  it("validates a 500-record fixture with one schema and materially smaller summary payload", () => {
    const profile = GAME_PROFILES[0];
    const schema = createGameRecordSchema(profile);
    const input = { ...createEmptyGameRecord(profile), title: "성능 fixture", notes: "기록 ".repeat(4000) };
    const start = performance.now();
    const records = Array.from({ length: 500 }, (_, index) => ({ ...schema.parse(input), id: String(index), gameKey: profile.key, updatedAt: "2026-10-13T00:00:00.000Z" }));
    const summaries = records.map(summarizeGameRecord);
    expect(summaries).toHaveLength(500);
    expect(JSON.stringify(summaries).length).toBeLessThan(JSON.stringify(records).length / 20);
    // A generous deterministic-fixture ceiling catches accidental per-row schema rebuilding or explosive parsing.
    expect(performance.now() - start).toBeLessThan(2000);
    expect(summaries[0]).not.toHaveProperty("tables");
    expect(summaries[0]).not.toHaveProperty("notes");
  });
});
