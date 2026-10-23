import { describe, expect, it } from "vitest";

import type { GameRecord } from "@/modules/game-hub/types";
import { giftDependencies, importLegacyDeck, limbusWeekKey, packMatchesDifficulty, recommendPacks } from "@/modules/limbus/planning";
import type { LimbusCatalog, LimbusEgo, LimbusGift, LimbusIdentity } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, limbusDeckSchema, type LimbusWorkspace } from "@/modules/limbus/workspace";

function identity(id: string, sinnerId: number, name: string, nameEn: string): LimbusIdentity {
  return { id, sinnerId, name, nameEn, image: "/identity.webp", localization: "ko", rarity: 1, season: "0", keywords: [], skills: [], passive: "", supportPassive: "" };
}
function gift(id: string, recipes: LimbusGift["recipes"] = [], themePackIds: string[] = []): LimbusGift {
  return { id, name: id, nameEn: id, image: "/gift.webp", localization: "en", tier: 1, keywords: [], description: "", upgrades: [], recipes, themePackIds };
}
const catalog: LimbusCatalog = {
  metadata: { version: "test", updatedAt: "2026-10-23", importedAt: "2026-10-23", sources: [] },
  identities: [identity("10101", 1, "기본 이상", "Base Yi Sang"), identity("10201", 2, "기본 파우스트", "Base Faust")],
  egos: [{ id: "20101", sinnerId: 1, name: "오감도", nameEn: "Crow's Eye View", image: "/ego.webp", localization: "ko", rank: "ZAYIN", keywords: [], resourceCost: {}, sanityCost: 0, awakening: { id: "s", name: "s", basePower: 1, coinPower: 1, coins: 1, description: "" }, passive: "" } satisfies LimbusEgo],
  gifts: [gift("target", [["intermediate", { count: 1, options: ["option-a", "option-b"] }]]), gift("intermediate", [["leaf"]]), gift("leaf"), gift("option-a", [], ["common"]), gift("option-b")],
  themePacks: [
    { id: "common", name: "공통", floors: [1], giftIds: ["leaf"], difficulty: "하드 / 노말" },
    { id: "hard", name: "하드", floors: [2], giftIds: ["target", "intermediate"], difficulty: "하드" },
    { id: "normal", name: "노말", floors: [1], giftIds: ["target"], difficulty: "normal" },
    { id: "unlisted", name: "미출현", floors: [], giftIds: ["target"], difficulty: "현재 층별 목록에 없음" },
  ],
  choiceEvents: [], growth: { levelCap: 65, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
function runState(difficulty: "normal" | "hard" = "normal"): LimbusWorkspace {
  return { ...createEmptyLimbusWorkspace(), run: { id: "run", deckId: null, difficulty, floor: 1, targetGiftIds: ["target"], ownedGiftIds: [], floorPacks: {}, notes: "" } };
}
function legacy(patch: Partial<GameRecord> = {}): GameRecord {
  return { id: "d278a6e0-c5bb-4dd4-b30b-b81aab0328f2", gameKey: "limbus-company", title: "이전 덱", status: "active", updatedAt: "2026-10-23T00:00:00.000Z", fields: { keyword: "침잠", shareCode: "원본 코드", objective: "합 검토" }, tables: { team: [{ sinner: " 이상 ", identity: " Base Yi Sang ", ego: " 오감도 ", note: "레벨은 직접 확인" }, { sinner: "파우스트", identity: "알 수 없는 인격", ego: "오감도" }], tactics: [{ timing: "1턴", action: "수비" }] }, notes: "기존 메모", ...patch };
}

describe("Limbus weekly reset keys", () => {
  it.each([
    ["2026-10-21T20:59:59.999Z", "2026-10-15"],
    ["2026-10-21T21:00:00.000Z", "2026-10-22"],
    ["2026-10-22T06:00:00+09:00", "2026-10-22"],
    ["2026-10-28T20:59:59.999Z", "2026-10-22"],
    ["2025-12-31T20:59:59.999Z", "2025-12-25"],
    ["2025-12-31T21:00:00.000Z", "2026-01-01"],
    ["2024-02-28T21:00:00.000Z", "2024-02-29"],
  ])("maps %s to Thursday 06:00 KST week %s", (instant, expected) => {
    const now = new Date(instant);
    const original = now.getTime();
    expect(limbusWeekKey(now)).toBe(expected);
    expect(now.getTime()).toBe(original);
  });
});

describe("gift ingredients and source-supported pack recommendations", () => {
  it("includes nested recipes and all choice candidates once, handling cycles and unknown IDs", () => {
    expect([...giftDependencies(["target", "target"], catalog)]).toEqual(["target", "intermediate", "leaf", "option-a", "option-b"]);
    const cyclic = { ...catalog, gifts: [gift("a", [["b"]]), gift("b", [["a", "missing"]])] };
    expect([...giftDependencies(["a"], cyclic)]).toEqual(["a", "b", "missing"]);
  });

  it.each([
    ["하드 / 노말", true, true], ["하드", false, true], ["normal", true, false], ["HARD / NORMAL", true, true], ["현재 층별 목록에 없음", false, false], [undefined, false, false], ["abnormal", false, false],
  ] as const)("checks explicit difficulty labels %s", (difficulty, normal, hard) => {
    expect(packMatchesDifficulty({ difficulty }, "normal")).toBe(normal);
    expect(packMatchesDifficulty({ difficulty }, "hard")).toBe(hard);
  });

  it("filters normal/hard packs and uses both pack and gift cross-references", () => {
    const normal = recommendPacks(runState(), catalog);
    expect(normal.map((entry) => entry.pack.id)).toEqual(["common", "normal"]);
    expect(normal[0].giftIds).toEqual(["leaf", "option-a"]);
    expect(recommendPacks(runState("hard"), catalog).map((entry) => entry.pack.id)).toEqual(["common", "hard"]);
    expect(recommendPacks(createEmptyLimbusWorkspace(), catalog)).toEqual([]);
  });

  it("stops recommending acquired targets and acquired intermediate subtrees, preserving input", () => {
    const state = runState();
    state.run!.ownedGiftIds = ["intermediate"];
    const before = structuredClone(state);
    expect(recommendPacks(state, catalog).map((entry) => ({ id: entry.pack.id, gifts: entry.giftIds }))).toEqual([{ id: "common", gifts: ["option-a"] }, { id: "normal", gifts: ["target"] }]);
    expect(state).toEqual(before);
    state.run!.ownedGiftIds.push("target");
    expect(recommendPacks(state, catalog)).toEqual([]);
  });
});

describe("conservative v1 deck import", () => {
  it("maps only exact unique names within the sinner and retains all source fields/tables without mutations", () => {
    const record = legacy();
    const before = structuredClone(record);
    const deck = importLegacyDeck(record, catalog, "new-deck");
    expect(deck.members).toHaveLength(12);
    expect(deck.members[0]).toEqual({ sinnerId: 1, identityId: "10101", egoIds: ["20101"], active: true });
    expect(deck.members[1]).toEqual({ sinnerId: 2, identityId: null, egoIds: [], active: false });
    expect(deck.notes).toContain("기존 메모");
    expect(deck.notes).toContain("objective: 합 검토");
    expect(deck.notes).toContain("note: 레벨은 직접 확인");
    expect(deck.notes).toContain("action: 수비");
    expect(deck).toMatchObject({ id: "new-deck", name: "이전 덱", keyword: "침잠", sourceCode: "원본 코드", legacyRecordId: record.id });
    expect(record).toEqual(before);
    expect(limbusDeckSchema.safeParse(deck).success).toBe(true);
  });

  it("never guesses partial names, ambiguous catalog matches or duplicate sinner rows", () => {
    const ambiguous = { ...catalog, identities: [...catalog.identities, { ...catalog.identities[0], id: "10102" }] };
    expect(importLegacyDeck(legacy(), ambiguous, "new").members[0].identityId).toBeNull();
    const partial = legacy({ tables: { team: [{ sinner: "이상", identity: "기본", ego: "오감" }] } });
    expect(importLegacyDeck(partial, catalog, "new").members[0]).toEqual({ sinnerId: 1, identityId: null, egoIds: [], active: false });
    const duplicate = legacy({ tables: { team: [{ sinner: "이상", identity: "기본 이상", ego: "오감도" }, { sinner: "이상", identity: "다른 인격", ego: "" }] } });
    const imported = importLegacyDeck(duplicate, catalog, "new");
    expect(imported.members[0]).toEqual({ sinnerId: 1, identityId: null, egoIds: [], active: false });
    expect(imported.notes).toContain("identity: 기본 이상");
    expect(imported.notes).toContain("identity: 다른 인격");
  });

  it("keeps v2 bounded when v1 keyword and notes exceed v2 limits, leaving the original intact", () => {
    const record = legacy({ fields: { keyword: "긴".repeat(4_000) }, notes: "메모".repeat(10_000) });
    const deck = importLegacyDeck(record, catalog, "new");
    expect(deck.keyword).toHaveLength(80);
    expect(deck.notes).toHaveLength(10_000);
    expect(limbusDeckSchema.safeParse(deck).success).toBe(true);
    expect(record.fields.keyword).toHaveLength(4_000);
    expect(record.notes).toHaveLength(20_000);
  });
});
