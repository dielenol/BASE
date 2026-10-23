import type { GameRecord } from "@/modules/game-hub/types";
import type { ArknightsCatalog, ArknightsOperator } from "./catalog-types";
import { mergeProgress, progressProblems } from "./planning";
import { createEmptyOperatorProgress, type ArknightsAccountState, type OperatorProgress } from "./state";

type LegacyRow = Record<string, string>;
export type LegacySquadAssessment = {
  name: string;
  operatorId: string | null;
  status: "ready" | "training" | "unowned" | "unknown";
  detail: string;
  target?: OperatorProgress;
};

const normalized = (value: string | undefined) => (value ?? "").normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase("en");
const populated = (row: LegacyRow) => Object.values(row).some((value) => value.trim());
function findOperator(catalog: ArknightsCatalog, name: string | undefined) {
  const key = normalized(name);
  if (!key) return undefined;
  const matches = catalog.operators.filter((operator) => [operator.id, operator.name, operator.englishName].some((candidate) => normalized(candidate) === key));
  return matches.length === 1 ? matches[0] : undefined;
}
function integer(value: string | undefined, min: number, max: number) {
  const text = value?.normalize("NFKC").trim();
  if (!text || !/^\d+$/u.test(text)) return undefined;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : undefined;
}

/** Copy only explicit ownership with valid, unambiguous progression; never edit the source. */
export function importLegacyRoster(catalog: ArknightsCatalog, state: ArknightsAccountState, record: GameRecord) {
  const next = structuredClone(state);
  const skipped: string[] = [];
  let imported = 0;
  if (record.gameKey !== "arknights") return { state: next, imported, skipped: ["명일방주 기록만 가져올 수 있습니다."] };
  const rows = (record.tables.roster ?? []).filter(populated);
  const resolved = rows.map((row) => findOperator(catalog, row.operator));
  const counts = new Map<string, number>();
  for (const operator of resolved) if (operator) counts.set(operator.id, (counts.get(operator.id) ?? 0) + 1);
  rows.forEach((row, index) => {
    const label = row.operator?.trim() || `${index + 1}행`;
    const operator = resolved[index];
    const skip = (reason: string) => skipped.push(`${label}: ${reason}`);
    if (!operator) { skip("이름을 찾을 수 없거나 여러 오퍼레이터와 일치합니다."); return; }
    if (normalized(row.owned) !== normalized("보유")) { skip("보유 여부가 '보유'로 확인되지 않았습니다."); return; }
    if (state.roster[operator.id]) { skip("공통 보유목록의 기존 값을 유지했습니다."); return; }
    if ((counts.get(operator.id) ?? 0) > 1) { skip("중복된 오퍼레이터 행은 직접 확인해야 합니다."); return; }
    const elite = integer(row.elite, 0, 2);
    const level = integer(row.level, 1, 90);
    if (elite === undefined || level === undefined) { skip("정예 단계와 레벨을 숫자로 확인해야 합니다."); return; }
    for (const field of ["mastery", "module"] as const) {
      if (row[field]?.trim() && integer(row[field], 0, 3) === undefined) { skip("특화·모듈 단계가 유효하지 않습니다."); return; }
    }
    const progress = { ...createEmptyOperatorProgress(), elite, level };
    if (progressProblems(operator, progress).length) { skip("해당 오퍼레이터에서 불가능한 정예 단계·레벨입니다."); return; }
    next.roster[operator.id] = progress;
    imported += 1;
    if (row.mastery?.trim() && Number(row.mastery.normalize("NFKC")) > 0) skip("특화는 스킬이 특정되지 않아 가져오지 않았습니다.");
    if (row.module?.trim() && Number(row.module.normalize("NFKC")) > 0) skip("모듈 종류가 특정되지 않아 가져오지 않았습니다.");
  });
  return { state: next, imported, skipped };
}

function selectedSkill(operator: ArknightsOperator, value: string | undefined) {
  const label = value?.normalize("NFKC").trim() ?? "";
  const slot = /^s([1-3])(?:$|\s|[·:：-])/iu.exec(label);
  if (slot) return operator.skills[Number(slot[1]) - 1];
  const matches = operator.skills.filter((skill) => normalized(value) === normalized(skill.id) || normalized(value) === normalized(skill.name));
  return matches.length === 1 ? matches[0] : undefined;
}
function selectedModule(operator: ArknightsOperator, value: string | undefined) {
  if (operator.modules.length === 1 && (!value?.trim() || integer(value, 0, 3) !== undefined)) return operator.modules[0];
  const matches = operator.modules.filter((equipment) => [equipment.id, equipment.name, equipment.type].some((label) => normalized(value) === normalized(label)));
  return matches.length === 1 ? matches[0] : undefined;
}
function requiredProgress(operator: ArknightsOperator, row: LegacyRow): { progress?: OperatorProgress; problem?: string } {
  const elite = integer(row.requiredElite, 0, 2);
  const level = integer(row.requiredLevel, 1, 90);
  const mastery = integer(row.requiredMastery, 0, 3);
  const moduleRank = integer(row.requiredModule, 0, 3);
  if ([elite, level, mastery, moduleRank].some((value) => value === undefined)) return { problem: "필요 정예·레벨·특화·모듈 단계를 모두 숫자로 확인해야 합니다." };
  const progress = { ...createEmptyOperatorProgress(), elite: elite!, level: level! };
  if (mastery! > 0) {
    const skill = selectedSkill(operator, row.skill);
    if (!skill) return { problem: "특화할 스킬을 S1/S2/S3 또는 정확한 스킬 이름으로 확인해야 합니다." };
    progress.skillLevel = 7;
    progress.masteries[skill.id] = mastery!;
  }
  if (moduleRank! > 0) {
    const equipment = selectedModule(operator, row.module);
    if (!equipment) return { problem: "필요 모듈 종류가 없거나 여러 개여서 특정할 수 없습니다." };
    progress.modules[equipment.id] = moduleRank!;
  }
  const problems = progressProblems(operator, progress);
  return problems.length ? { problem: problems.join(" ") } : { progress };
}

/** Assess old strategy requirements against the shared account, without treating prose as progress. */
export function assessLegacySquad(catalog: ArknightsCatalog, state: ArknightsAccountState, record: GameRecord): LegacySquadAssessment[] {
  if (record.gameKey !== "arknights") return [];
  return (record.tables.squad ?? []).filter(populated).map((row): LegacySquadAssessment => {
    const name = row.operator?.trim() || "이름 미입력";
    const operator = findOperator(catalog, row.operator);
    if (!operator) return { name, operatorId: null, status: "unknown", detail: "이름을 찾을 수 없거나 여러 오퍼레이터와 일치합니다." };
    const base = { name, operatorId: operator.id };
    const requirement = requiredProgress(operator, row);
    if (!requirement.progress) return { ...base, status: "unknown", detail: requirement.problem! };
    const owned = state.roster[operator.id];
    if (owned && progressProblems(operator, owned).length) return { ...base, status: "unknown", detail: "공통 보유목록의 육성 값을 먼저 확인해야 합니다." };
    const current = owned ?? createEmptyOperatorProgress();
    const target = mergeProgress(current, requirement.progress);
    if (progressProblems(operator, target).length) return { ...base, status: "unknown", detail: "목표의 해금 조건을 확인해야 합니다." };
    if (!owned) return { ...base, status: "unowned", detail: "공통 보유목록에 없습니다. 검증된 육성 목표를 추가할 수 있습니다.", target };
    const required = requirement.progress;
    const levelReady = current.elite > required.elite || (current.elite === required.elite && current.level >= required.level);
    const ready = levelReady && current.skillLevel >= required.skillLevel
      && Object.entries(required.masteries).every(([id, rank]) => (current.masteries[id] ?? 0) >= rank)
      && Object.entries(required.modules).every(([id, rank]) => (current.modules[id] ?? 0) >= rank);
    return { ...base, status: ready ? "ready" : "training", detail: ready ? "보유와 입력한 육성 조건을 충족합니다. 실제 역할·배치 적합성은 공략에서 확인하세요." : "보유 중이며 입력한 육성 조건까지 추가 육성이 필요합니다.", target };
  });
}
