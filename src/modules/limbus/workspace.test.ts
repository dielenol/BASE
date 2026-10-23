import { describe, expect, it } from "vitest";

import { createEmptyLimbusWorkspace, limbusWorkspaceSchema, saveLimbusWorkspaceSchema, type LimbusDeck, type LimbusWorkspace } from "@/modules/limbus/workspace";

const deck: LimbusDeck = { id: "deck-1", name: "출혈 덱", keyword: "bleed", notes: "", members: [{ sinnerId: 1, identityId: "identity-1", egoIds: ["ego-1"], active: true }] };
function populated(): LimbusWorkspace {
  return {
    ...createEmptyLimbusWorkspace(), ownedIdentities: { "identity-1": { level: 60, uptie: 4 } }, ownedEgos: { "ego-1": { threadspin: 3 } },
    decks: [structuredClone(deck)], selectedDeckId: deck.id,
    run: { id: "run-1", deckId: deck.id, difficulty: "hard", floor: 3, targetGiftIds: ["gift-1"], ownedGiftIds: [], floorPacks: { "3": "pack-1" }, notes: "탐색 중" },
    goals: [{ id: "goal-1", kind: "identity", targetId: "identity-1", level: 70, uptie: 4 }],
  };
}

describe("typed Limbus personal workspace", () => {
  it("returns independently mutable empty state and preserves a populated snapshot", () => {
    const first = createEmptyLimbusWorkspace();
    first.resources.thread = 12;
    first.decks.push(deck);
    expect(createEmptyLimbusWorkspace()).toMatchObject({ resources: { thread: 0 }, decks: [], run: null, selectedDeckId: null });
    expect(limbusWorkspaceSchema.parse(populated())).toEqual(populated());
  });

  it.each([
    (state: LimbusWorkspace) => { state.version = 2 as 1; },
    (state: LimbusWorkspace) => { state.ownedIdentities["identity-1"].level = 101; },
    (state: LimbusWorkspace) => { state.ownedIdentities["identity-1"].uptie = 0; },
    (state: LimbusWorkspace) => { state.ownedEgos["ego-1"].threadspin = 6; },
    (state: LimbusWorkspace) => { state.resources.thread = -1; },
    (state: LimbusWorkspace) => { state.resources.lunacy = 1.5; },
    (state: LimbusWorkspace) => { state.resources.shards = Object.fromEntries(Array.from({ length: 13 }, (_, index) => [String(index), 1])); },
    (state: LimbusWorkspace) => { state.decks.push(structuredClone(deck)); },
    (state: LimbusWorkspace) => { state.decks[0].members.push(structuredClone(state.decks[0].members[0])); },
    (state: LimbusWorkspace) => { state.decks[0].members[0].sinnerId = 13; },
    (state: LimbusWorkspace) => { state.decks[0].members[0].egoIds.push("ego-1"); },
    (state: LimbusWorkspace) => { state.goals.push(structuredClone(state.goals[0])); },
    (state: LimbusWorkspace) => { state.selectedDeckId = "missing"; },
    (state: LimbusWorkspace) => { state.run!.deckId = "missing"; },
    (state: LimbusWorkspace) => { state.run!.ownedGiftIds = ["gift-1", "gift-1"]; },
    (state: LimbusWorkspace) => { state.decks[0].id = "x".repeat(161); },
    (state: LimbusWorkspace) => { state.decks[0].notes = "x".repeat(10_001); },
  ])("rejects invalid bounds, duplicate IDs and dangling references (%#)", (mutate) => {
    const state = populated();
    mutate(state);
    expect(limbusWorkspaceSchema.safeParse(state).success).toBe(false);
  });

  it("rejects unknown fields, oversized aggregate payloads and unsafe record keys", () => {
    expect(limbusWorkspaceSchema.safeParse({ ...populated(), userId: "foreign" }).success).toBe(false);
    const state = createEmptyLimbusWorkspace();
    state.decks = Array.from({ length: 50 }, (_, index) => ({ ...structuredClone(deck), id: `deck-${index}`, notes: "x".repeat(10_000) }));
    expect(limbusWorkspaceSchema.safeParse(state).success).toBe(false);
    expect(limbusWorkspaceSchema.safeParse({ ...createEmptyLimbusWorkspace(), ownedEgos: { constructor: { threadspin: 1 } } }).success).toBe(false);
  });

  it("requires an explicit nullable optimistic version and strict envelope", () => {
    const state = populated();
    expect(saveLimbusWorkspaceSchema.parse({ state, expectedUpdatedAt: null })).toEqual({ state, expectedUpdatedAt: null });
    expect(saveLimbusWorkspaceSchema.safeParse({ state }).success).toBe(false);
    expect(saveLimbusWorkspaceSchema.safeParse({ state, expectedUpdatedAt: "not-a-date" }).success).toBe(false);
    expect(saveLimbusWorkspaceSchema.safeParse({ state, expectedUpdatedAt: null, userId: "foreign" }).success).toBe(false);
  });
});
