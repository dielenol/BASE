import { describe, expect, it } from "vitest";
import { createFgoBattleDraft, fgoBattleDraftSchema } from "./battle-draft";

describe("FGO battle draft persistence boundary", () => {
  it("roundtrips explicit mechanics and unfinished raw inputs without saving runtime state", () => {
    const draft = createFgoBattleDraft(100100);
    Object.assign(draft.turns[0].enemies[0], { breakBars: [50000, 90000], deathRate: 0.1, deathResist: 50, deathImmune: true, conditionalNp: true });
    draft.rawInputs["1웨이브 적 1 HP"] = { value: 100000, text: "" };
    expect(fgoBattleDraftSchema.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    expect(fgoBattleDraftSchema.safeParse({ ...draft, loaded: {} }).success).toBe(false);
  });
  it("roundtrips the full UI quest ID range and semantically unfinished break HP", () => {
    const draft = createFgoBattleDraft(100100); draft.questId = 2_100_000_000;
    draft.rawInputs["퀘스트 ID"] = { value: draft.questId, text: String(draft.questId) };
    draft.turns[0].enemies[0].breakBars = [0];
    draft.rawInputs["1웨이브 적 1 브레이크 1 후 HP"] = { value: 0, text: "0" };
    expect(fgoBattleDraftSchema.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    draft.questId = 2_147_483_647;
    draft.rawInputs["퀘스트 ID"] = { value: draft.questId, text: String(draft.questId) };
    expect(fgoBattleDraftSchema.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
  });
  it("bounds input, enemy and turn collections and rejects invalid external mechanics", () => {
    const draft = createFgoBattleDraft();
    expect(fgoBattleDraftSchema.safeParse({ ...draft, rawInputs: { hp: { value: 1, text: "x".repeat(65) } } }).success).toBe(false);
    expect(fgoBattleDraftSchema.safeParse({ ...draft, rawInputs: Object.fromEntries(Array.from({ length: 401 }, (_, i) => [String(i), { value: 1, text: "1" }])) }).success).toBe(false);
    draft.turns[0].enemies[0].breakBars = [1, 2, 3, 4];
    expect(fgoBattleDraftSchema.safeParse(draft).success).toBe(false);
    draft.turns[0].enemies[0].breakBars = [];
    draft.turns[0].enemies[0].className = "unknown";
    expect(fgoBattleDraftSchema.safeParse(draft).success).toBe(false);
  });
});
