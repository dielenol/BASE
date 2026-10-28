import type { GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaAscension, WuwaCatalog, WuwaCost } from "./catalog-types";
import { scoreEcho } from "@/modules/game-hub/utilities/wuthering-waves";

function integer(value: string | undefined, fallback: number, min: number, max: number): number | null {
  if (value === undefined || value === "") return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export function planWuwaTraining(catalog: WuwaCatalog, record: GameRecordInput) {
  const errors: string[] = [];
  const cost: WuwaCost = {};
  const add = (value: WuwaCost) => {
    for (const [id, amount] of Object.entries(value)) cost[id] = (cost[id] ?? 0) + amount;
  };
  const character = catalog.characters.find((entry) => entry.id === record.fields.resonatorId);
  const weapon = catalog.weapons.find((entry) => entry.id === record.fields.weaponId);
  const ascensions = (phases: WuwaAscension[], currentKey: string, targetKey: string, label: string) => {
    const current = integer(record.fields[currentKey], 0, 0, 6);
    const target = integer(record.fields[targetKey], current ?? 0, 0, 6);
    if (current === null || target === null || target < current) { errors.push(`${label} 목표 돌파 단계는 현재 이상이어야 합니다.`); return; }
    for (let phase = current + 1; phase <= target; phase++) {
      const step = phases.find((entry) => entry.phase === phase);
      if (!step) errors.push(`${label} ${phase}단계 재료 데이터가 없습니다.`);
      else add(step.cost);
    }
  };
  if (character) ascensions(character.ascensions, "phase", "targetPhase", "공명자");
  if (weapon) ascensions(weapon.ascensions, "weaponPhase", "targetWeaponPhase", "무기");
  const skillIds = new Set<string>();
  for (const row of record.tables.skillTargets ?? []) {
    const skill = character?.skills.find((entry) => entry.id === row.skillId);
    if (!skill || skillIds.has(row.skillId)) { errors.push("스킬 목표의 공명자 또는 중복 항목을 확인하세요."); continue; }
    skillIds.add(row.skillId);
    const current = integer(row.current, 1, 1, 10);
    const target = integer(row.target, current ?? 1, 1, 10);
    if (current === null || target === null || target < current) { errors.push(`${skill.name}: 목표 레벨은 현재 이상이어야 합니다.`); continue; }
    for (let level = current; level < target; level++) {
      const step = skill.levelCosts[level - 1];
      if (!step) errors.push(`${skill.name} ${level + 1}레벨 재료 데이터가 없습니다.`);
      else add(step);
    }
  }
  const nodeIds = new Set<string>();
  for (const row of record.tables.nodeTargets ?? []) {
    const node = character?.nodeCosts?.find((entry) => entry.id === row.nodeId);
    if (!node || nodeIds.has(row.nodeId)) { errors.push("특성 해금 목표의 공명자 또는 중복 항목을 확인하세요."); continue; }
    nodeIds.add(row.nodeId); add(node.cost);
  }
  const inventory = new Map<string, number>();
  for (const row of record.tables.trainingInventory ?? []) {
    const owned = integer(row.owned, 0, 0, 1_000_000_000);
    if (owned === null || inventory.has(row.itemId)) errors.push("배정한 재료 수량 또는 중복 항목을 확인하세요.");
    else inventory.set(row.itemId, owned);
  }
  const needs = Object.entries(cost).filter(([, amount]) => amount > 0).map(([id, required]) => {
    const item = catalog.items.find((entry) => entry.id === id);
    if (!item) errors.push(`재료 ${id}의 도감 정보가 없습니다.`);
    const owned = inventory.get(id) ?? 0;
    return { id, item, required, owned, deficit: Math.max(0, required - owned) };
  }).sort((a, b) => b.deficit - a.deficit || a.id.localeCompare(b.id));
  return { character, weapon, needs, errors: [...new Set(errors)], ready: errors.length === 0 && needs.length > 0 && needs.every((entry) => entry.deficit === 0) };
}

export function equippedWuwaEchoes(catalog: WuwaCatalog, record: GameRecordInput) {
  const errors: string[] = [];
  const seenCandidates = new Set<string>();
  const seenEchoes = new Set<string>();
  const seenSlots = new Set<string>();
  const sets = new Map<string, number>();
  const equipped = (record.tables.equippedEchoes ?? []).flatMap((row) => {
    if (!row.candidateId) return [];
    const candidate = record.tables.echoCandidates?.find((entry) => entry.id === row.candidateId);
    const echo = catalog.echoes.find((entry) => entry.id === candidate?.echoId);
    if (!candidate || !echo) { errors.push("장착한 에코의 도감 정보 또는 보관 기록이 없습니다."); return []; }
    if (seenSlots.has(row.slot)) errors.push("같은 슬롯에 에코를 중복 장착할 수 없습니다.");
    if (!/^[1-5]$/.test(row.slot)) errors.push("에코 슬롯은 1~5 사이여야 합니다.");
    if (seenCandidates.has(row.candidateId)) errors.push("같은 보관 에코를 여러 슬롯에 장착할 수 없습니다.");
    if (seenEchoes.has(echo.id)) errors.push("같은 종류의 에코는 소나타 효과를 중복 적용하지 않습니다.");
    const unique = !seenEchoes.has(echo.id);
    seenSlots.add(row.slot); seenCandidates.add(row.candidateId); seenEchoes.add(echo.id);
    if (!echo.sonataIds.includes(candidate.setId)) errors.push(`${echo.name}: 소나타 세트를 선택하세요.`);
    else if (unique) sets.set(candidate.setId, (sets.get(candidate.setId) ?? 0) + 1);
    return [{ slot: row.slot, candidate, echo }];
  });
  const cost = equipped.reduce((sum, entry) => sum + entry.echo.cost, 0);
  if (cost > 12) errors.push("에코 총 코스트는 12 이하여야 합니다.");
  return { equipped, cost, errors: [...new Set(errors)], sets: [...sets].map(([id, count]) => ({ sonata: catalog.sonatas.find((entry) => entry.id === id)!, count })).filter((entry) => entry.sonata) };
}

export function wuwaBuildIssues(catalog: WuwaCatalog, record: GameRecordInput): string[] {
  const issues = [...equippedWuwaEchoes(catalog, record).errors, ...planWuwaTraining(catalog, record).errors];
  const character = catalog.characters.find((entry) => entry.id === record.fields.resonatorId);
  const weapon = catalog.weapons.find((entry) => entry.id === record.fields.weaponId);
  if (record.fields.resonatorId && !character) issues.push("선택한 공명자가 도감에 없습니다.");
  if (record.fields.weaponId && !weapon) issues.push("선택한 무기가 도감에 없습니다.");
  if (character && weapon && character.weaponType !== weapon.weaponType) issues.push("공명자와 무기의 종류가 맞지 않습니다.");
  const team = (record.tables.teamMembers ?? []).filter((row) => row.resonatorId);
  if (new Set(team.map((row) => row.resonatorId)).size !== team.length) issues.push("팀에 같은 공명자가 중복되어 있습니다.");
  if (team.some((row) => !catalog.characters.some((entry) => entry.id === row.resonatorId))) issues.push("팀에 도감에 없는 공명자가 있습니다.");
  return [...new Set(issues)];
}

/** Exact bounded knapsack over distinct echo species; no damage or set-effect assumptions. */
export function suggestWuwaEchoes(catalog: WuwaCatalog, record: GameRecordInput, sonataId?: string) {
  const groups = new Map<string, { id: string; cost: number; score: number }[]>();
  const candidates = record.tables.echoCandidates ?? [];
  const idCounts = new Map<string, number>();
  for (const candidate of candidates) idCounts.set(candidate.id, (idCounts.get(candidate.id) ?? 0) + 1);
  for (const candidate of candidates) {
    const echo = catalog.echoes.find((entry) => entry.id === candidate.echoId);
    const score = scoreEcho(candidate, record.fields).score;
    if (!echo || !candidate.id || idCounts.get(candidate.id) !== 1 || score === undefined || !echo.sonataIds.includes(candidate.setId) || (sonataId && candidate.setId !== sonataId)) continue;
    const list = groups.get(echo.id) ?? [];
    list.push({ id: candidate.id, cost: echo.cost, score }); groups.set(echo.id, list);
  }
  type Choice = { score: number; ids: string[] };
  let states = new Map<string, Choice>([["0:0", { score: 0, ids: [] }]]);
  for (const group of groups.values()) {
    const next = new Map(states);
    for (const [key, choice] of states) {
      const [count, cost] = key.split(":").map(Number);
      if (count === 5) continue;
      for (const candidate of group) {
        const total = cost + candidate.cost;
        if (total > 12) continue;
        const nextKey = `${count + 1}:${total}`;
        const score = choice.score + candidate.score;
        if (!Number.isFinite(score)) continue;
        if (!next.has(nextKey) || next.get(nextKey)!.score < score) next.set(nextKey, { score, ids: [...choice.ids, candidate.id] });
      }
    }
    states = next;
  }
  return [...states.entries()].filter(([key]) => key.startsWith("5:")).map(([, choice]) => choice).sort((a, b) => b.score - a.score)[0] ?? null;
}
