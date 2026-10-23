import { LIMBUS_SINNERS, type LimbusCatalog } from "./types";
import type { LimbusWorkspace } from "./workspace";

/** Catalog-dependent validation for already schema-parsed saves and backup imports. */
export function validateLimbusCatalogState(state: LimbusWorkspace, catalog: LimbusCatalog): string | null {
  const identities = new Map(catalog.identities.map(entry => [entry.id, entry]));
  const egos = new Map(catalog.egos.map(entry => [entry.id, entry]));
  const giftIds = new Set(catalog.gifts.map(entry => entry.id));
  const packIds = new Set(catalog.themePacks.map(entry => entry.id));
  const deckIds = new Set(state.decks.map(deck => deck.id));

  for (const [id, owned] of Object.entries(state.ownedIdentities)) {
    const identity = identities.get(id);
    if (!identity) return `보유 인격 ${id}: 현재 도감에 없는 인격입니다.`;
    if (owned.level > catalog.growth.levelCap) return `보유 인격 ${identity.name}: 최대 레벨 ${catalog.growth.levelCap}을 초과했습니다.`;
    if (owned.uptie > (identity.maxUptie ?? 4)) return `보유 인격 ${identity.name}: 가능한 동기화 단계를 초과했습니다.`;
  }
  for (const [id, owned] of Object.entries(state.ownedEgos)) {
    const ego = egos.get(id);
    if (!ego) return `보유 E.G.O ${id}: 현재 도감에 없는 E.G.O입니다.`;
    if (owned.threadspin > (ego.maxThreadspin ?? 4)) return `보유 E.G.O ${ego.name}: 가능한 해석 단계를 초과했습니다.`;
  }

  for (const deck of state.decks) {
    for (const member of deck.members) {
      if (member.identityId !== null) {
        const identity = identities.get(member.identityId);
        if (!identity) return `덱 ${deck.name}: 현재 도감에 없는 인격 ${member.identityId}이 있습니다.`;
        if (identity.sinnerId !== member.sinnerId) return `덱 ${deck.name}: 배치한 인격의 수감자가 일치하지 않습니다.`;
      }
      const ranks = new Set<string>();
      for (const id of member.egoIds) {
        const ego = egos.get(id);
        if (!ego) return `덱 ${deck.name}: 현재 도감에 없는 E.G.O ${id}이 있습니다.`;
        if (ego.sinnerId !== member.sinnerId) return `덱 ${deck.name}: 배치한 E.G.O의 수감자가 일치하지 않습니다.`;
        if (ranks.has(ego.rank)) return `덱 ${deck.name}: 같은 수감자에게 ${ego.rank} 등급 E.G.O를 둘 이상 배치할 수 없습니다.`;
        ranks.add(ego.rank);
      }
    }
  }

  for (const goal of state.goals) {
    if (goal.kind === "identity") {
      const identity = identities.get(goal.targetId);
      if (!identity) return `육성 목표 ${goal.targetId}: 현재 도감에 없는 인격입니다.`;
      if (goal.level > catalog.growth.levelCap) return `육성 목표 ${identity.name}: 최대 레벨 ${catalog.growth.levelCap}을 초과했습니다.`;
      if (goal.uptie > (identity.maxUptie ?? 4)) return `육성 목표 ${identity.name}: 가능한 동기화 단계를 초과했습니다.`;
    } else {
      const ego = egos.get(goal.targetId);
      if (!ego) return `육성 목표 ${goal.targetId}: 현재 도감에 없는 E.G.O입니다.`;
      if (goal.uptie > (ego.maxThreadspin ?? 4)) return `육성 목표 ${ego.name}: 가능한 해석 단계를 초과했습니다.`;
    }
  }

  if (state.selectedDeckId !== null && !deckIds.has(state.selectedDeckId)) return "선택한 덱이 존재하지 않습니다.";
  if (state.run) {
    if (state.run.deckId !== null && !deckIds.has(state.run.deckId)) return "탐색에 연결된 덱이 존재하지 않습니다.";
    for (const id of [...state.run.targetGiftIds, ...state.run.ownedGiftIds]) {
      if (!giftIds.has(id)) return `거울 던전: 현재 도감에 없는 기프트 ${id}이 있습니다.`;
    }
    for (const [floor, id] of Object.entries(state.run.floorPacks)) {
      if (!/^(?:[1-9]|1\d|20)$/.test(floor)) return "거울 던전: 테마팩의 층 번호는 1~20 사이여야 합니다.";
      if (!packIds.has(id)) return `거울 던전: 현재 도감에 없는 테마팩 ${id}이 있습니다.`;
    }
  }

  const sinnerIds = new Set(LIMBUS_SINNERS.map((_, index) => String(index + 1)));
  if (Object.keys(state.resources.shards).some(id => !sinnerIds.has(id))) return "수감자 파편의 식별자가 올바르지 않습니다.";
  return null;
}
