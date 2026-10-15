import { describe, expect, it } from "vitest";

import type { GameRecord } from "@/modules/game-hub/types";
import { filterLimbusPresets, isLimbusFavorite, limbusShareCode, LIMBUS_UTILITY } from "@/modules/game-hub/utilities/limbus-company";

function preset(id: string, fields: Record<string, string> = {}, updatedAt = "2026-10-15T00:00:00Z"): GameRecord {
  return { id, title: id, gameKey: "limbus-company", status: "planned", fields, tables: {}, notes: "", updatedAt };
}

describe("Limbus presets", () => {
  it("preserves arbitrary share codes exactly including case, padding, whitespace and unknown formats", () => {
    for (const code of ["  NewVersion:+/aB==\n\t", "<未知 코드>", "", "x".repeat(4000)]) {
      const fields = Object.freeze({ shareCode: code });
      expect(limbusShareCode(fields)).toBe(code);
    }
    expect(limbusShareCode({})).toBe("");
    expect(LIMBUS_UTILITY.fields.find((field) => field.key === "shareCode")?.multiline).toBe(true);
  });

  it("filters title/content search, keyword, version and favorite together with normalized text", () => {
    const target = preset("거울 덱", { keyword: "출혈", content: "거울 던전", version: "Season 8", favorite: "즐겨찾기" });
    const records = [target, preset("다른 덱", { keyword: "침잠", version: "Season 8" }), { ...target, id: "other", gameKey: "monster-hunter" as const }];
    expect(filterLimbusPresets(records, { query: " 거울 ", keyword: " 출혈 ", version: "ＳＥＡＳＯＮ 8", favoritesOnly: true })).toEqual([target]);
    expect(filterLimbusPresets(records, { query: "season 8" })).toHaveLength(2);
    expect(filterLimbusPresets(records, { keyword: "출" })).toEqual([]);
    expect(filterLimbusPresets(records, { version: "Season 9" })).toEqual([]);
    expect(filterLimbusPresets(records, { query: "없는 제목" })).toEqual([]);
  });

  it("sorts favorites before recency without changing records or fields and treats legacy favorite as unset", () => {
    const records = [preset("최신 일반", {}, "2026-10-15T00:00:00Z"), preset("오래된 즐겨찾기", { favorite: "즐겨찾기" }, "2025-01-01T00:00:00Z"), preset("최신 즐겨찾기", { favorite: "즐겨찾기" }, "2026-10-14T00:00:00Z")];
    const before = JSON.stringify(records);
    expect(filterLimbusPresets(records).map((record) => record.id)).toEqual(["최신 즐겨찾기", "오래된 즐겨찾기", "최신 일반"]);
    expect(JSON.stringify(records)).toBe(before);
    expect(isLimbusFavorite({ favorite: "일반" })).toBe(false);
    expect(isLimbusFavorite({})).toBe(false);
    expect(filterLimbusPresets(records, { favoritesOnly: true })).toHaveLength(2);
  });

  it("starts gifts and alternates without fabricated data", () => {
    expect(LIMBUS_UTILITY.tables.map((table) => table.key)).toEqual(["gifts", "alternates"]);
    expect(LIMBUS_UTILITY.tables.every((table) => !("initialRows" in table))).toBe(true);
  });
});
