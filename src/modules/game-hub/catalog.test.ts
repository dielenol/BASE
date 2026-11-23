import { describe, expect, it } from "vitest";

import { createEmptyGameRecord, GAME_PROFILES, getGameProfile, isGameKey } from "@/modules/game-hub/catalog";
import { MONSTER_HUNTER_CONTROLS, MONSTER_HUNTER_REFERENCES } from "@/modules/game-hub/monster-hunter";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";
import { GAME_KEYS } from "@/modules/game-hub/types";

describe("specialized game profiles", () => {
  it("covers exactly the six supported games and rejects unknown route keys", () => {
    expect(GAME_PROFILES.map((profile) => profile.key)).toEqual(GAME_KEYS);
    for (const key of GAME_KEYS) {
      expect(isGameKey(key)).toBe(true);
      expect(getGameProfile(key)?.key).toBe(key);
    }
    for (const key of ["unknown", "toString", "__proto__", "Monster-Hunter", ""]) {
      expect(isGameKey(key)).toBe(false);
      expect(getGameProfile(key)).toBeUndefined();
    }
  });

  it.each(GAME_PROFILES)("creates independent native rows and declared utility defaults for $key", (profile) => {
    const input = createEmptyGameRecord(profile);
    expect(input).toMatchObject({ title: "", status: "planned", notes: "" });
    expect(Object.keys(input.fields)).toEqual(profile.fields.map((field) => field.key));
    expect(input.fields).toEqual(Object.fromEntries(profile.fields.map((field) => [field.key, field.initialValue ?? ""])));
    for (const table of profile.tables) {
      expect(input.tables[table.key]).toHaveLength(table.initialRows?.length ?? 0);
      for (const [index, row] of input.tables[table.key].entries()) {
        expect(Object.keys(row)).toEqual(table.columns.map((column) => column.key));
        expect(row).toEqual(Object.fromEntries(table.columns.map((column) => [column.key, table.initialRows?.[index]?.[column.key] ?? column.initialValue ?? ""])));
      }
    }

    // Editing a draft must not mutate the reusable profile or another draft.
    const original = JSON.stringify(profile);
    input.fields[profile.fields[0].key] = "내 기록";
    const populatedTable = profile.tables.find((table) => input.tables[table.key].length > 0);
    if (populatedTable) input.tables[populatedTable.key][0][populatedTable.columns[0].key] = "변경";
    expect(JSON.stringify(profile)).toBe(original);
    expect(createEmptyGameRecord(profile)).not.toEqual(input);
  });

  it("has game-specific management fields and tables", () => {
    const expected = {
      "monster-hunter": { fields: ["version", "weapon", "playstyle", "charm", "augments", "skills", "setEffects"], tables: ["equipment", "combos", "goals", "skillLevels", "decorations", "materials"] },
      arknights: { fields: ["stage", "server", "objective", "constraints", "version"], tables: ["squad", "deployment", "goals", "roster", "alternatives"] },
      "fate-grand-order": { fields: ["quest", "server", "mode", "mysticCode", "enemy"], tables: ["party", "turns", "goals", "npActors", "npActions", "npConditions"] },
      "limbus-company": { fields: ["keyword", "content", "version", "objective", "constraints", "shareCode", "favorite"], tables: ["team", "tactics", "goals", "gifts", "alternates"] },
      "wuthering-waves": { fields: ["clientId", "resonatorId", "weaponId", "level", "targetLevel", "phase", "targetPhase", "weaponLevel", "weaponRank", "weaponPhase", "targetWeaponPhase", "resonator", "weapon", "chain", "version", "role", "team", "stats", "weight_critRate", "weight_critDamage", "weight_atkPercent", "weight_flatAtk", "weight_efficiency", "weight_basic", "weight_heavy", "weight_skill", "weight_liberation", "weight_hpPercent", "weight_flatHp", "weight_defPercent", "weight_flatDef"], tables: ["equippedEchoes", "trainingInventory", "skillTargets", "nodeTargets", "teamMembers", "echoes", "rotation", "goals", "echoCandidates", "statTargets"] },
      rimworld: { fields: ["version", "dlc"], tables: ["mods"] },
    };
    for (const profile of GAME_PROFILES) {
      expect(profile.fields.map((field) => field.key)).toEqual(expected[profile.key].fields);
      expect(profile.tables.map((table) => table.key)).toEqual(expected[profile.key].tables);
      expect(profile.fields.length).toBeGreaterThan(0);
      expect(new Set(profile.fields.map((field) => field.key)).size).toBe(profile.fields.length);
      expect(new Set(profile.tables.map((table) => table.key)).size).toBe(profile.tables.length);
      for (const table of profile.tables) expect(new Set(table.columns.map((column) => column.key)).size).toBe(table.columns.length);
      expect(profile.tables.some((table) => table.key === profile.primaryTable)).toBe(true);
      if (profile.secondaryTable) {
        expect(profile.tables.some((table) => table.key === profile.secondaryTable)).toBe(true);
        expect(profile.primaryTable).not.toBe(profile.secondaryTable);
      }
      if (profile.key !== "rimworld") {
        const goalTable = profile.tables.find((table) => table.key === "goals")!;
        expect(goalTable.columns.map((column) => column.key)).toEqual(["target", "state"]);
        expect(goalTable.columns.find((column) => column.key === "state")?.options).toEqual(["필요", "완료"]);
      }
      expect(profile.tips.length).toBeGreaterThan(0);
    }
    expect(createEmptyGameRecord(getGameProfile("monster-hunter")!).tables.equipment.map((row) => row.slot))
      .toEqual(["무기", "머리", "몸통", "팔", "허리", "다리", "호석"]);
    const fgo = createEmptyGameRecord(getGameProfile("fate-grand-order")!);
    expect(fgo.tables.turns.map((row) => row.turn)).toEqual(["1", "2", "3"]);
    expect(fgo.tables.party).toHaveLength(6);
    expect(fgo.tables.party.every((row) => row.servant === "" && row.essence === "")).toBe(true);
    expect(createEmptyGameRecord(getGameProfile("wuthering-waves")!).tables.echoes).toHaveLength(5);
    expect(getGameProfile("arknights")!.tables.find((table) => table.key === "squad")!.columns.map((column) => column.key))
      .toEqual(["operator", "skill", "mastery", "module", "requiredElite", "requiredLevel", "requiredMastery", "requiredModule"]);
    expect(getGameProfile("rimworld")!.tables.find((table) => table.key === "mods")!.columns.map((column) => column.key))
      .toEqual(["name", "version", "order", "notes", "packageId"]);
    expect(getGameProfile("rimworld")).toMatchObject({ recordLabel: "모드 구성", recordPlural: "모드 구성 목록" });
    expect(getGameProfile("rimworld")!.secondaryTable).toBeUndefined();
    expect(createEmptyGameRecord(getGameProfile("rimworld")!)).toMatchObject({ fields: { version: "", dlc: "" }, tables: { mods: [] } });
  });
});

describe("imported Monster Hunter reference preservation", () => {
  const profile = getGameProfile("monster-hunter")!;
  const reference = (id: string) => MONSTER_HUNTER_REFERENCES.find((entry) => entry.id === id)!;

  it("keeps the requested gunlance, sword-and-shield and dual-blades builds", () => {
    expect(MONSTER_HUNTER_REFERENCES.map((entry) => entry.id)).toEqual(["gunlance", "sword-and-shield", "dual-blades"]);
    expect(MONSTER_HUNTER_REFERENCES.map((entry) => entry.record.fields.weapon)).toEqual(["건랜스", "한손검", "쌍검"]);
    expect(MONSTER_HUNTER_REFERENCES.map((entry) => entry.record.tables.equipment[0].item)).toEqual([
      "전조의 프로페네시스", "파멸의 키리에 베르드", "영결의 클라우클라이스 · 용속성 예시",
    ]);
  });

  it.each(MONSTER_HUNTER_REFERENCES)("can save and edit every field/table in $id using the native schema", (entry) => {
    const saved = createGameRecordSchema(profile).parse(entry.record);
    expect(saved).toEqual(entry.record);
    expect(Object.keys(saved.fields)).toEqual(profile.fields.map((field) => field.key));
    expect(Object.keys(saved.tables)).toEqual(["equipment", "combos", "goals"]);
    expect(saved.tables.skillLevels).toBeUndefined();
    expect(saved.tables.equipment.map((row) => row.slot)).toEqual(["무기", "머리", "몸통", "팔", "허리", "다리", "호석"]);
    expect(saved.tables.equipment.every((row) => row.item && row.decorations)).toBe(true);
    expect(saved.status).toBe("planned");
    expect(entry.sourceLabel).toBe("몬헌 와일즈 무기별 종결 세팅");
    expect(entry.sourceUrl).toBe("codex://threads/01a124e0-53ba-7b22-b07b-96de5fffb506");
    expect(entry.sourceDate).toBe("2026-10-10");
    expect(entry.cautions.join(" ")).toContain("최신 메타로 재검증한 내용은 아닙니다");
    expect(saved.notes).toContain(entry.sourceUrl);
    for (const source of entry.sources) expect(saved.notes).toContain(source.url);
  });

  it("preserves weapon augment, series, skill and charm compromises", () => {
    const gunlance = reference("gunlance").record.fields;
    expect(gunlance.augments).toContain("공격EX ×2 + 공격Ⅲ ×2 + 공격Ⅱ ×1");
    expect(gunlance.augments).toContain("시리즈: 흉조룡의 힘 / 그룹: 주인의 혼");
    expect(gunlance.skills).toContain("포술3 · 포탄 장전2 · 집중3 · 공격적인 방어3 · 가드 성능3 · 연격5 · 도전자5");
    expect(gunlance.charm).toContain("포술주Ⅲ[3]을 집중주Ⅲ[3]으로 교체");
    expect(gunlance.charm).toContain("도전자4");
    expect(gunlance.charm).toContain("가드 성능2");
    expect(reference("gunlance").record.tables.equipment[6].decorations).toBe("무기: 철벽주[1] / 방어구: 가호주[1]");

    const sns = reference("sword-and-shield").record.fields;
    expect(sns.augments).toContain("공격EX ×2 + 공격Ⅲ ×1 + 회심EX ×1 + 예리도EX ×1");
    expect(sns.augments).toContain("시리즈: 흑식룡의 힘 / 그룹: 주인의 혼");
    expect(sns.setEffects).toContain("흑식룡2 · 해룡2 · 동봉룡2 · 주인의 혼3");
    expect(sns.charm).toContain("연격3 · 약점 특효2");
    expect(sns.charm).toContain("공격4 → 공격3");

    const dual = reference("dual-blades").record.fields;
    expect(dual.augments).toContain("공격EX ×2 + 공격Ⅲ ×2 + 예리도EX ×1");
    expect(dual.setEffects).toContain("흑식룡2 · 거극룡2 · 주인의 혼3");
    expect(dual.charm).toContain("도전자5 · 약점 특효4");
    expect(dual.skills).toContain("체술3 · 무아지경3 · 교격2 · 연격1 · 런너1");
  });

  it("retains all five elemental substitutions and the dual-blades combo starting state", () => {
    const dual = reference("dual-blades").record;
    for (const substitution of ["불 화염-고양주[3]", "물 유수-고양주[3]", "번개 뇌광-고양주[3]", "얼음 빙결-고양주[3]", "용 파룡-고양주[3]"]) {
      expect(dual.notes).toContain(substitution);
    }
    expect(dual.tables.combos).toHaveLength(4);
    expect(dual.tables.combos[1]).toEqual({
      situation: "귀인화 해제 + 귀인강화 상태 · 게이지 확보",
      input: "LMB+RMB → R → LMB+RMB",
      result: "귀인연참Ⅰ → 난무Ⅱ → 난무Ⅲ (평소에는 난무Ⅱ에서 멈출 판단)",
    });
    expect(dual.notes).toContain("스태미나와 귀인 게이지는 별도 자원");
    expect(dual.notes).toContain("회피할 스태미나를 남기는 것");
  });

  it("retains KBM timings, reload distinctions and sword-and-shield movement inputs", () => {
    const gunlance = reference("gunlance").record;
    expect(gunlance.tables.combos).toHaveLength(4);
    expect(gunlance.tables.combos[2].input).toBe("RMB → 방향키+LMB → LMB+RMB → LMB → R+LMB+RMB");
    expect(gunlance.notes).toContain("일반 리로드는 포탄과 용항을, 퀵 리로드는 포탄을 보충");
    expect(gunlance.notes).toContain("가드 성능3은 가드 강화를 대신하지 않습니다");
    const sns = reference("sword-and-shield").record;
    expect(sns.tables.combos).toHaveLength(9);
    expect(sns.tables.combos.slice(0, 4).every((row) => row.situation.includes("방향키를 놓은 상태"))).toBe(true);
    expect(sns.tables.combos.find((row) => row.result === "백스텝")?.input).toBe("캐릭터 기준 뒤 방향+RMB");
    expect(sns.tables.combos.find((row) => row.result === "납도 없이 아이템 사용")?.input).toBe("가드하면서 E");
    expect(sns.notes).toContain("몸이 빛나는 타이밍");
    expect(sns.notes).toContain("마비 범용 구성");
    expect(MONSTER_HUNTER_CONTROLS.find((control) => control.input === "R")?.action).toContain("쌍검: 귀인화");
    expect(MONSTER_HUNTER_CONTROLS.filter((control) => control.input.includes("Shift"))).toHaveLength(2);
    expect(MONSTER_HUNTER_CONTROLS.some((control) => control.action.includes("동시 누르기 액션"))).toBe(true);
  });
});
