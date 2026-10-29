import type { GameField, GameTable } from "@/modules/game-hub/types";
import { normalizedName, type GameUtilityDefinition } from "./types";

export const ECHO_STATS = [
  { key: "critRate", label: "치명타 확률 (%)", weight: 2 },
  { key: "critDamage", label: "치명타 피해 (%)", weight: 1 },
  { key: "atkPercent", label: "공격력 (%)", weight: 0 },
  { key: "flatAtk", label: "공격력 (고정)", weight: 0 },
  { key: "efficiency", label: "공명 효율 (%)", weight: 0 },
  { key: "basic", label: "일반 공격 피해 (%)", weight: 0 },
  { key: "heavy", label: "강공격 피해 (%)", weight: 0 },
  { key: "skill", label: "공명 스킬 피해 (%)", weight: 0 },
  { key: "liberation", label: "공명 해방 피해 (%)", weight: 0 },
  { key: "hpPercent", label: "HP (%)", weight: 0 },
  { key: "flatHp", label: "HP (고정)", weight: 0 },
  { key: "defPercent", label: "방어력 (%)", weight: 0 },
  { key: "flatDef", label: "방어력 (고정)", weight: 0 },
] as const;
const numberField = (key: string, label: string): GameField => ({ key, label, inputType: "number", min: 0, step: "any" });
export const ECHO_WEIGHT_FIELDS: readonly GameField[] = ECHO_STATS.map((stat) => ({ ...numberField(`weight_${stat.key}`, `${stat.label} 가중치`), initialValue: String(stat.weight) }));
export const ECHO_CANDIDATES: GameTable = {
  key: "echoCandidates", label: "에코 비교 후보", rowLabel: "후보", maxRows: 100,
  description: "부 옵션 수치를 입력하세요. 빈 부 옵션은 해당 옵션 없음(0)으로 계산합니다. 주 옵션·슬롯·역할을 맞춰 비교하세요.",
  columns: [{ key: "name", label: "후보 이름" }, { key: "slot", label: "슬롯 · 코스트" }, { key: "set", label: "소나타 세트" }, { key: "main", label: "주 옵션 (수치 포함)" }, { key: "role", label: "팀 역할" }, ...ECHO_STATS.map((stat) => numberField(stat.key, stat.label)), { key: "id", label: "보관 식별자" }, { key: "echoId", label: "도감 에코" }, { key: "setId", label: "도감 소나타" }],
};
export const STAT_TARGETS: GameTable = {
  key: "statTargets", label: "능력치 목표 계산", description: "같은 단위로 현재와 목표를 입력하세요. 미입력 값은 계산하지 않습니다.", rowLabel: "능력치", maxRows: 100,
  columns: [{ key: "stat", label: "능력치 · 단위" }, numberField("current", "현재"), numberField("target", "목표")],
};
export const WUWA_UTILITY: GameUtilityDefinition = { fields: ECHO_WEIGHT_FIELDS, tables: [ECHO_CANDIDATES, STAT_TARGETS] };

function nonnegative(value: string | undefined): number | undefined {
  if (!value?.trim() || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}
export function scoreEcho(candidate: Record<string, string>, fields: Record<string, string>) {
  const missing: string[] = [];
  const errors: string[] = [];
  let total = 0;
  const terms = ECHO_STATS.map((stat) => {
    const raw = candidate[stat.key];
    const missingStat = !raw?.trim();
    if (missingStat) missing.push(stat.label);
    const value = missingStat ? 0 : nonnegative(raw);
    const rawWeight = fields[`weight_${stat.key}`];
    const weight = rawWeight === undefined ? stat.weight : nonnegative(rawWeight);
    if (value === undefined) errors.push(`${stat.label}: 0 이상의 유한한 수가 필요합니다.`);
    if (weight === undefined) errors.push(`${stat.label} 가중치: 0 이상의 수가 필요합니다.`);
    const contribution = value !== undefined && weight !== undefined ? value * weight : undefined;
    if (contribution !== undefined) total += contribution;
    return { key: stat.key, label: stat.label, value, weight, contribution };
  });
  if (!Number.isFinite(total)) errors.push("점수가 계산 범위를 넘었습니다. 수치와 가중치를 줄여 주세요.");
  return { score: errors.length ? undefined : total, missing, errors, terms };
}
export function compareEchoes(a: Record<string, string>, b: Record<string, string>, fields: Record<string, string>) {
  const warnings: string[] = [];
  for (const [key, label] of [["slot", "슬롯 · 코스트"], ["main", "주 옵션"], ["role", "팀 역할"]]) {
    if (!normalizedName(a[key]) || !normalizedName(b[key])) warnings.push(`${label} 미입력: 비교 조건을 확인하세요.`);
    else if (normalizedName(a[key]) !== normalizedName(b[key])) warnings.push(`${label} 불일치: 직접적인 우열 비교에 주의하세요.`);
  }
  if (normalizedName(a.set) !== normalizedName(b.set)) warnings.push("소나타 세트가 달라 세트 효과를 별도로 확인해야 합니다.");
  const left = scoreEcho(a, fields);
  const right = scoreEcho(b, fields);
  const delta = left.score === undefined || right.score === undefined ? undefined : right.score - left.score;
  if (delta !== undefined && !Number.isFinite(delta)) warnings.push("점수 차이가 계산 범위를 넘었습니다.");
  return { left, right, delta: delta !== undefined && Number.isFinite(delta) ? delta : undefined, warnings };
}
export function statDeficit(row: Record<string, string>) {
  const current = nonnegative(row.current);
  const target = nonnegative(row.target);
  if (current === undefined || target === undefined) return { current, target, deficit: undefined, achieved: false };
  return { current, target, deficit: Math.max(target - current, 0), achieved: current >= target };
}
