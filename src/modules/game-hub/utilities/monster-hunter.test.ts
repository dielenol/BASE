import { describe, expect, it } from "vitest";

import type { GameRecordInput } from "@/modules/game-hub/types";
import { calculateMonsterHunterDeficits, compareMonsterHunterSkills, integerAmount, MONSTER_HUNTER_UTILITY, summarizeMonsterHunterSkills } from "@/modules/game-hub/utilities/monster-hunter";

describe("Monster Hunter explicit numeric inputs", () => {
  it("distinguishes missing, invalid and explicit zero and enforces integer limits", () => {
    for (const value of [undefined, "", "  "]) expect(integerAmount(value)).toEqual({ state: "missing" });
    for (const value of ["-1", "0.5", "NaN", "Infinity", "1,000", "x", "1000000"]) expect(integerAmount(value)).toEqual({ state: "invalid" });
    expect(integerAmount(" 0 ")).toEqual({ state: "known", value: 0 });
    expect(integerAmount("99", 99)).toEqual({ state: "known", value: 99 });
    expect(integerAmount("100", 99)).toEqual({ state: "invalid" });
  });

  it("defines optional integer controls without fake starting values", () => {
    expect(MONSTER_HUNTER_UTILITY.tables.map((table) => table.key)).toEqual(["skillLevels", "decorations", "materials"]);
    for (const table of MONSTER_HUNTER_UTILITY.tables) {
      expect(table.maxRows).toBeLessThanOrEqual(100);
      expect(table.columns.slice(1)).toEqual(expect.arrayContaining([expect.objectContaining({ min: 0, step: 1, inputType: "number" })]));
      expect("initialRows" in table).toBe(false);
    }
  });
});

describe("Monster Hunter skill totals and comparison", () => {
  it("aggregates normalized duplicates, takes the highest target and computes current shortage", () => {
    const rows = [{ name: " Attack ", level: "2", target: "5" }, { name: "ＡＴＴＡＣＫ", level: "1", target: "4" }, { name: "방어", level: "5", target: "3" }];
    const before = JSON.stringify(rows);
    expect(summarizeMonsterHunterSkills(rows).skills).toEqual([
      { key: "attack", name: "Attack", level: { state: "known", value: 3 }, target: { state: "known", value: 5 }, shortage: 2 },
      { key: "방어", name: "방어", level: { state: "known", value: 5 }, target: { state: "known", value: 3 }, shortage: 0 },
    ]);
    expect(JSON.stringify(rows)).toBe(before);
  });

  it("does not report a known sum when one duplicate level is missing or invalid", () => {
    const result = summarizeMonsterHunterSkills([
      { name: "공격", level: "2", target: "5" }, { name: "공격", level: "", target: "" },
      { name: "방어", level: "3", target: "4" }, { name: "방어", level: "bad", target: "" },
      { name: "회피", level: "0", target: "" }, { name: "반격", level: "1", target: "0.5" },
      { name: "", level: "2", target: "3" }, { name: "", level: "", target: "" },
    ]);
    expect(result.unnamedRows).toBe(1);
    expect(result.skills[0]).toMatchObject({ level: { state: "missing" }, target: { state: "known", value: 5 }, shortage: undefined });
    expect(result.skills[1]).toMatchObject({ level: { state: "invalid" }, shortage: undefined });
    expect(result.skills[2]).toMatchObject({ level: { state: "known", value: 0 }, target: { state: "missing" }, shortage: undefined });
    expect(result.skills[3]).toMatchObject({ target: { state: "invalid" }, shortage: undefined });
  });

  it("computes signed A minus B and includes skills from both sides without assuming absent means zero", () => {
    const current: Pick<GameRecordInput, "tables"> = { tables: { skillLevels: [{ name: "공격", level: "3", target: "5" }, { name: "방어", level: "0", target: "2" }, { name: "A 전용", level: "1" }] } };
    const other: Pick<GameRecordInput, "tables"> = { tables: { skillLevels: [{ name: "공격", level: "2" }, { name: "방어", level: "4" }, { name: "B 전용", level: "2" }] } };
    const before = JSON.stringify([current, other]);
    const result = compareMonsterHunterSkills(current, other);
    expect(result.rows.map(({ name, delta, shortage }) => ({ name, delta, shortage }))).toEqual([
      { name: "공격", delta: 1, shortage: 2 }, { name: "방어", delta: -4, shortage: 2 }, { name: "A 전용", delta: undefined, shortage: undefined }, { name: "B 전용", delta: undefined, shortage: undefined },
    ]);
    expect(result.rows[2].b).toEqual({ state: "missing" });
    expect(result.rows[3].a).toEqual({ state: "missing" });
    expect(JSON.stringify([current, other])).toBe(before);
  });

  it("does not parse old free text or treat missing structured tables as zero", () => {
    const result = compareMonsterHunterSkills({ tables: { skillLevels: [{ name: "공격", level: "1", target: "3" }] } }, { tables: {} });
    expect(result.hasComparisonSkills).toBe(false);
    expect(result.rows[0]).toMatchObject({ b: { state: "missing" }, delta: undefined, shortage: 2 });
    expect(compareMonsterHunterSkills({ tables: {} })).toMatchObject({ rows: [], hasCurrentSkills: false });
  });
});

describe("Monster Hunter decoration and material deficits", () => {
  it("aggregates named inventory and floors surplus at zero without mutating input", () => {
    const rows = [{ name: "공격주", required: "4", owned: "1" }, { name: " 공격주 ", required: "2", owned: "2" }, { name: "광석", required: "2", owned: "8" }, { name: "영", required: "0", owned: "0" }];
    const before = JSON.stringify(rows);
    const result = calculateMonsterHunterDeficits(rows);
    expect(result.rows.map((row) => [row.name, row.shortage])).toEqual([["공격주", 3], ["광석", 0], ["영", 0]]);
    expect(result.rows[0]).toMatchObject({ required: { state: "known", value: 6 }, owned: { state: "known", value: 3 } });
    expect(JSON.stringify(rows)).toBe(before);
  });

  it("keeps missing and malformed required/owned amounts unknown even with another valid duplicate", () => {
    const result = calculateMonsterHunterDeficits([{ name: "A", required: "3", owned: "" }, { name: "A", required: "1", owned: "1" }, { name: "B", required: "-2", owned: "1" }, { name: "C", required: "", owned: "0" }, { name: "", required: "2", owned: "0" }]);
    expect(result.unnamedRows).toBe(1);
    expect(result.rows[0]).toMatchObject({ owned: { state: "missing" }, shortage: undefined });
    expect(result.rows[1]).toMatchObject({ required: { state: "invalid" }, shortage: undefined });
    expect(result.rows[2]).toMatchObject({ required: { state: "missing" }, shortage: undefined });
    expect(calculateMonsterHunterDeficits()).toEqual({ rows: [], unnamedRows: 0 });
  });
});
