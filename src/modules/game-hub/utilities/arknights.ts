import type { GameField, GameTable } from "@/modules/game-hub/types";
import { normalizedName, numericValue, type GameUtilityDefinition } from "@/modules/game-hub/utilities/types";

const numberField = (key: string, label: string, max: number, min = 0): GameField => ({ key, label, inputType: "number", min, max, step: 1 });

export const ARKNIGHTS_REQUIREMENTS: readonly GameField[] = [
  numberField("requiredElite", "필요 정예 단계 (0~2)", 2),
  numberField("requiredLevel", "필요 레벨", 90, 1),
  numberField("requiredMastery", "필요 특화 (0~3)", 3),
  numberField("requiredModule", "필요 모듈 단계 (0~3)", 3),
];
export const ARKNIGHTS_ROSTER: GameTable = {
  key: "roster", label: "내 오퍼레이터 · 육성 현황", rowLabel: "보유 현황", maxRows: 300,
  description: "현재 공략에 저장되는 보유 목록입니다. 이름은 편성의 이름과 동일하게 입력하세요. 특화·모듈은 이 공략에서 사용할 스킬·모듈 기준이며, 미사용은 0으로 입력하세요.",
  columns: [
    { key: "operator", label: "오퍼레이터 이름" },
    { key: "owned", label: "보유 여부", options: ["보유", "미보유"] },
    numberField("elite", "정예 단계 (0~2)", 2), numberField("level", "현재 레벨", 90, 1),
    numberField("mastery", "특화 (0~3)", 3), numberField("module", "모듈 단계 (0~3)", 3),
  ],
};
export const ARKNIGHTS_ALTERNATIVES: GameTable = {
  key: "alternatives", label: "대체 오퍼레이터 후보", rowLabel: "대체 후보",
  description: "후보의 보유·육성을 원래 편성 요구와 비교합니다. 직군·사거리·스킬 효과가 같은지는 자동 판정하지 않습니다. 대체 조건은 직접 확인하세요.",
  columns: [{ key: "requiredOperator", label: "원래 오퍼레이터" }, { key: "replacementOperator", label: "대체 오퍼레이터" }, { key: "conditions", label: "대체 조건 · 역할 차이" }],
};
export const ARKNIGHTS_UTILITY: GameUtilityDefinition = {
  extendTables: { squad: { columns: ARKNIGHTS_REQUIREMENTS } },
  tables: [ARKNIGHTS_ROSTER, ARKNIGHTS_ALTERNATIVES],
};

type Row = Record<string, string>;
export type TrainingCheck = { label: string; required?: number; actual?: number; status: "충족" | "부족" | "미입력"; deficit?: number };
export type OperatorCheck = {
  operator: string; status: "충족" | "미보유" | "육성 부족" | "확인 필요";
  ownership: "보유" | "미보유" | "미입력" | "중복 이름";
  training: TrainingCheck[];
};

const attributes = [
  { key: "elite", requiredKey: "requiredElite", label: "정예", max: 2, min: 0 },
  { key: "level", requiredKey: "requiredLevel", label: "레벨", max: 90, min: 1 },
  { key: "mastery", requiredKey: "requiredMastery", label: "특화", max: 3, min: 0 },
  { key: "module", requiredKey: "requiredModule", label: "모듈", max: 3, min: 0 },
] as const;

function boundedInteger(value: string | undefined, min: number, max: number) {
  const number = numericValue(value);
  return number !== undefined && Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

export function checkArknightsOperator(requirement: Row, roster: readonly Row[], name = requirement.operator): OperatorCheck {
  const normalized = normalizedName(name);
  const matches = normalized ? roster.filter((row) => normalizedName(row.operator) === normalized) : [];
  const actual = matches.length === 1 ? matches[0] : undefined;
  const ownership = matches.length > 1 ? "중복 이름" : !matches.length && normalized ? "미보유" : actual?.owned === "보유" ? "보유" : actual?.owned === "미보유" ? "미보유" : "미입력";
  const actualElite = boundedInteger(actual?.elite, 0, 2);
  const requiredElite = boundedInteger(requirement.requiredElite, 0, 2);
  const training = attributes.map(({ key, requiredKey, label, min, max }): TrainingCheck => {
    const required = boundedInteger(requirement[requiredKey], min, max);
    const current = boundedInteger(actual?.[key], min, max);
    // Higher promotion fulfills a lower promotion's level milestone, even after the level reset.
    const higherPromotion = key === "level" && actualElite !== undefined && requiredElite !== undefined && actualElite > requiredElite;
    const lowerPromotion = key === "level" && actualElite !== undefined && requiredElite !== undefined && actualElite < requiredElite;
    const unknownPromotion = key === "level" && (actualElite === undefined || requiredElite === undefined);
    const status = required === undefined || current === undefined || unknownPromotion ? "미입력" : higherPromotion ? "충족" : lowerPromotion || current < required ? "부족" : "충족";
    return { label, required, actual: current, status, ...(status === "부족" && required !== undefined && current !== undefined ? { deficit: Math.max(0, required - current) } : {}) };
  });
  return {
    operator: name?.trim() || "이름 미입력", ownership, training,
    status: ownership === "미보유" ? "미보유" : ownership !== "보유" ? "확인 필요" : training.some((item) => item.status === "부족") ? "육성 부족" : training.some((item) => item.status === "미입력") ? "확인 필요" : "충족",
  };
}

export function compareArknightsSquad(squad: readonly Row[], roster: readonly Row[]) {
  return squad.filter((row) => Object.values(row).some((value) => value.trim())).map((row) => checkArknightsOperator(row, roster));
}

export function checkArknightsAlternatives(squad: readonly Row[], roster: readonly Row[], alternatives: readonly Row[]) {
  return alternatives.filter((row) => Object.values(row).some((value) => value.trim())).map((row) => {
    const requirements = squad.filter((member) => normalizedName(member.operator) === normalizedName(row.requiredOperator) && normalizedName(row.requiredOperator));
    const check = checkArknightsOperator(requirements.length === 1 ? requirements[0] : {}, roster, row.replacementOperator);
    return { original: row.requiredOperator || "원래 이름 미입력", conditions: row.conditions?.trim() || "조건 미입력 · 직접 확인 필요", requirementFound: requirements.length === 1, check };
  });
}
