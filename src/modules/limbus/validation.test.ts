import { describe, expect, it } from "vitest";
import { limbusCatalog } from "./catalog";
import { validateLimbusCatalogState } from "./validation";
import { createEmptyLimbusWorkspace, limbusWorkspaceSchema, type LimbusWorkspace } from "./workspace";

function plannedState(): LimbusWorkspace {
  const state = createEmptyLimbusWorkspace();
  state.decks = [{ id: "deck-1", name: "시험 덱", keyword: "", notes: "", members: [{ sinnerId: 1, identityId: "10101", egoIds: ["20101", "20102", "20104"], active: true }] }];
  state.selectedDeckId = "deck-1";
  state.goals = [{ id: "goal-1", kind: "identity", targetId: "10101", level: limbusCatalog.growth.levelCap, uptie: 4 }];
  state.run = { id: "run-1", deckId: "deck-1", difficulty: "normal", floor: 1, targetGiftIds: ["9001"], ownedGiftIds: ["9002"], floorPacks: { "1": "1001" }, notes: "" };
  return state;
}

function check(state: LimbusWorkspace) {
  // Every case below first passes structural parsing, then tests catalog semantics.
  return validateLimbusCatalogState(limbusWorkspaceSchema.parse(state), limbusCatalog);
}

describe("Limbus catalog state validation", () => {
  it("allows an empty workspace and unowned or incomplete deck plans", () => {
    expect(check(createEmptyLimbusWorkspace())).toBeNull();
    const state = plannedState();
    state.decks[0].members.push({ sinnerId: 2, identityId: null, egoIds: [], active: false });
    expect(check(state)).toBeNull();
  });

  it.each(["ownedIdentities", "ownedEgos"] as const)("rejects unknown IDs in %s", key => {
    const state = plannedState();
    if (key === "ownedIdentities") state.ownedIdentities.missing = { level: 1, uptie: 1 };
    else state.ownedEgos.missing = { threadspin: 1 };
    expect(check(state)).toContain("현재 도감에 없는");
  });

  it("uses the current level cap and per-identity uptie cap", () => {
    const state = plannedState();
    state.ownedIdentities["10101"] = { level: limbusCatalog.growth.levelCap + 1, uptie: 4 };
    expect(check(state)).toContain("최대 레벨");
    state.ownedIdentities["10101"].level = limbusCatalog.growth.levelCap;
    expect(check(state)).toBeNull();
    const reducedCapCatalog = { ...limbusCatalog, identities: limbusCatalog.identities.map(identity => identity.id === "10101" ? { ...identity, maxUptie: 3 } : identity) };
    expect(validateLimbusCatalogState(state, reducedCapCatalog)).toContain("동기화 단계를 초과");
  });

  it("distinguishes available fifth-threadspin EGOs from four-stage EGOs", () => {
    const state = plannedState();
    state.ownedEgos["20101"] = { threadspin: 5 };
    expect(check(state)).toContain("해석 단계를 초과");
    state.ownedEgos = { "20102": { threadspin: 5 } };
    state.goals.push({ id: "ego-goal", kind: "ego", targetId: "20102", level: 1, uptie: 5 });
    expect(check(state)).toBeNull();
    state.goals.at(-1)!.targetId = "20101";
    expect(check(state)).toContain("해석 단계를 초과");
  });

  it("rejects unknown deck identities and EGOs", () => {
    const state = plannedState();
    state.decks[0].members[0].identityId = "missing";
    expect(check(state)).toContain("없는 인격 missing");
    state.decks[0].members[0].identityId = null;
    state.decks[0].members[0].egoIds = ["missing"];
    expect(check(state)).toContain("없는 E.G.O missing");
  });

  it("rejects identity and EGO sinner mismatches", () => {
    const state = plannedState();
    state.decks[0].members[0].identityId = "10201";
    expect(check(state)).toContain("인격의 수감자가 일치하지");
    state.decks[0].members[0].identityId = null;
    state.decks[0].members[0].egoIds = ["20201"];
    expect(check(state)).toContain("E.G.O의 수감자가 일치하지");
  });

  it("rejects two different EGOs of one rank for the same sinner", () => {
    const state = plannedState();
    state.decks[0].members[0].egoIds = ["20102", "20103"];
    expect(check(state)).toContain("TETH 등급 E.G.O를 둘 이상");
  });

  it.each(["identity", "ego"] as const)("rejects unknown %s goal IDs", kind => {
    const state = plannedState();
    state.goals = [{ id: "goal", kind, targetId: "missing", level: 1, uptie: 1 }];
    expect(check(state)).toContain("육성 목표 missing");
  });

  it("rejects identity goal level and uptie above the catalog limits", () => {
    const state = plannedState();
    state.goals[0].level = limbusCatalog.growth.levelCap + 1;
    expect(check(state)).toContain("최대 레벨");
    state.goals[0].level = 1;
    state.goals[0].uptie = 5;
    expect(check(state)).toContain("동기화 단계를 초과");
  });

  it("allows goals below the current owned level and stage", () => {
    const state = plannedState();
    state.ownedIdentities["10101"] = { level: 65, uptie: 4 };
    state.goals[0] = { ...state.goals[0], level: 1, uptie: 1 };
    expect(check(state)).toBeNull();
  });

  it("checks selected and run deck references when called independently", () => {
    const state = plannedState();
    state.selectedDeckId = "missing";
    expect(validateLimbusCatalogState(state, limbusCatalog)).toContain("선택한 덱이 존재하지");
    state.selectedDeckId = null;
    state.run!.deckId = "missing";
    expect(validateLimbusCatalogState(state, limbusCatalog)).toContain("탐색에 연결된 덱이 존재하지");
    state.run!.deckId = null;
    expect(check(state)).toBeNull();
  });

  it.each(["ownedGiftIds", "targetGiftIds"] as const)("rejects unknown run %s", field => {
    const state = plannedState();
    state.run![field].push("missing");
    expect(check(state)).toContain("없는 기프트 missing");
  });

  it("checks pack identity and reachable floor keys without constraining pack strategies", () => {
    const state = plannedState();
    state.run!.floorPacks["2"] = "missing";
    expect(check(state)).toContain("없는 테마팩 missing");
    state.run!.floorPacks = { "21": "1001" };
    expect(check(state)).toContain("층 번호는 1~20");
    state.run!.floorPacks = { "20": "1001" };
    expect(check(state)).toBeNull();
  });

  it("accepts shard balances only for actual sinner IDs", () => {
    const state = plannedState();
    state.resources.shards = { "1": 0, "12": 400 };
    expect(check(state)).toBeNull();
    state.resources.shards["13"] = 5;
    expect(check(state)).toContain("파편의 식별자");
  });

  it("does not modify the parsed workspace while validating", () => {
    const state = plannedState();
    const original = structuredClone(state);
    expect(check(state)).toBeNull();
    expect(state).toEqual(original);
  });
});
