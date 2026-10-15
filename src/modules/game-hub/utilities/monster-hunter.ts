import type { GameRecordInput } from "@/modules/game-hub/types";
import { normalizedName, numericValue, type GameUtilityDefinition } from "@/modules/game-hub/utilities/types";

const skillNumber = { inputType: "number", min: 0, max: 99, step: 1 } as const;
const inventoryNumber = { inputType: "number", min: 0, max: 999999, step: 1 } as const;

export const MONSTER_HUNTER_UTILITY = {
  tables: [
    {
      key: "skillLevels", label: "구조화 스킬 레벨", description: "장비별 기여도를 나눠 입력할 수 있습니다. 같은 스킬은 합산하고, 중복 목표는 가장 높은 레벨을 사용합니다.", rowLabel: "스킬", maxRows: 100,
      columns: [{ key: "name", label: "스킬" }, { key: "level", label: "현재 레벨", ...skillNumber }, { key: "target", label: "목표 레벨", ...skillNumber }],
    },
    {
      key: "decorations", label: "장식주 수량", description: "같은 이름의 필요·보유 수량을 각각 합산해 부족량을 계산합니다.", rowLabel: "장식주", maxRows: 100,
      columns: [{ key: "name", label: "장식주" }, { key: "required", label: "필요 수량", ...inventoryNumber }, { key: "owned", label: "보유 수량", ...inventoryNumber }],
    },
    {
      key: "materials", label: "제작 재료 수량", description: "필요 수량에서 보유 수량을 빼고 0 미만은 0으로 표시합니다.", rowLabel: "재료", maxRows: 100,
      columns: [{ key: "name", label: "재료" }, { key: "required", label: "필요 수량", ...inventoryNumber }, { key: "owned", label: "보유 수량", ...inventoryNumber }],
    },
  ],
} satisfies GameUtilityDefinition;

export type IntegerAmount = { state: "known"; value: number } | { state: "missing" | "invalid"; value?: never };
const missing: IntegerAmount = { state: "missing" };

export function integerAmount(value: string | undefined, max = 999999): IntegerAmount {
  if (value === undefined || !value.trim()) return { state: "missing" };
  const amount = numericValue(value);
  return amount !== undefined && Number.isSafeInteger(amount) && amount <= max
    ? { state: "known", value: amount } : { state: "invalid" };
}

function mergeAmounts(values: readonly IntegerAmount[], mode: "sum" | "max" = "sum"): IntegerAmount {
  if (values.some((amount) => amount.state === "invalid")) return { state: "invalid" };
  const known = values.filter((amount) => amount.state === "known");
  // A goal is optional for each contribution; a missing contribution is unknown.
  if (!known.length || (mode === "sum" && known.length !== values.length)) return { state: "missing" };
  return { state: "known", value: mode === "max" ? Math.max(...known.map((amount) => amount.value)) : known.reduce((sum, amount) => sum + amount.value, 0) };
}

type StructuredRows = readonly Readonly<Record<string, string>>[];

function groupNamedRows(rows: StructuredRows) {
  const groups = new Map<string, { name: string; rows: Readonly<Record<string, string>>[] }>();
  let unnamedRows = 0;
  for (const row of rows) {
    const key = normalizedName(row.name);
    if (!key) {
      if (Object.values(row).some((value) => value.trim())) unnamedRows++;
      continue;
    }
    const group = groups.get(key) ?? { name: row.name.trim(), rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return { groups, unnamedRows };
}

export type SkillTotal = { key: string; name: string; level: IntegerAmount; target: IntegerAmount; shortage: number | undefined };

export function summarizeMonsterHunterSkills(rows: StructuredRows = []) {
  const { groups, unnamedRows } = groupNamedRows(rows);
  const skills: SkillTotal[] = Array.from(groups, ([key, group]) => {
    const level = mergeAmounts(group.rows.map((row) => integerAmount(row.level, 99)));
    const target = mergeAmounts(group.rows.map((row) => integerAmount(row.target, 99)), "max");
    return { key, name: group.name, level, target, shortage: level.state === "known" && target.state === "known" ? Math.max(target.value - level.value, 0) : undefined };
  });
  return { skills, unnamedRows };
}

export type SkillComparison = { key: string; name: string; a: IntegerAmount; b: IntegerAmount; target: IntegerAmount; delta: number | undefined; shortage: number | undefined };

export function compareMonsterHunterSkills(current: Pick<GameRecordInput, "tables">, comparison?: Pick<GameRecordInput, "tables">) {
  const a = summarizeMonsterHunterSkills(current.tables.skillLevels);
  const b = summarizeMonsterHunterSkills(comparison?.tables.skillLevels);
  const aMap = new Map(a.skills.map((skill) => [skill.key, skill]));
  const bMap = new Map(b.skills.map((skill) => [skill.key, skill]));
  const keys = new Set([...aMap.keys(), ...bMap.keys()]);
  const rows: SkillComparison[] = Array.from(keys, (key) => {
    const left = aMap.get(key);
    const right = bMap.get(key);
    const aLevel = left?.level ?? missing;
    const bLevel = right?.level ?? missing;
    return { key, name: left?.name ?? right!.name, a: aLevel, b: bLevel, target: left?.target ?? missing,
      delta: aLevel.state === "known" && bLevel.state === "known" ? aLevel.value - bLevel.value : undefined,
      shortage: left?.shortage };
  });
  return { rows, unnamedRowsA: a.unnamedRows, unnamedRowsB: b.unnamedRows, hasCurrentSkills: a.skills.length > 0, hasComparisonSkills: b.skills.length > 0 };
}

export function calculateMonsterHunterDeficits(rows: StructuredRows = []) {
  const { groups, unnamedRows } = groupNamedRows(rows);
  return {
    unnamedRows,
    rows: Array.from(groups, ([key, group]) => {
      const required = mergeAmounts(group.rows.map((row) => integerAmount(row.required)));
      const owned = mergeAmounts(group.rows.map((row) => integerAmount(row.owned)));
      return { key, name: group.name, required, owned, shortage: required.state === "known" && owned.state === "known" ? Math.max(required.value - owned.value, 0) : undefined };
    }),
  };
}
