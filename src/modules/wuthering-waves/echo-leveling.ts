import snapshot from "./data/echo-leveling.json";

/** Manually verified, immutable 5★ snapshot; never fetches player or game data. */
export const ECHO_LEVELING = snapshot;
export const ECHO_TUBES = snapshot.materials.filter((item) => item.exp > 0);
export const ECHO_MAX_LEVEL = snapshot.perLevelExp.length - 1;
export const ECHO_MAX_COUNT = 999;
export const ECHO_MAX_OWNED = 999_999_999;

export interface EchoGrowthInput {
  currentLevel: number;
  targetLevel: number;
  /** EXP already in the current level's progress bar; zero means level start. */
  currentExp: number;
  currentTuning: number;
  targetTuning: number;
  count: number;
  /** Tube item IDs, premium tuner ID, and Shell Credit ID. */
  owned: Record<string, number>;
}
export interface EchoRecycleInput { level: number; progressExp: number; tuning: number; count: number }
export type EchoCalculation<T> = { ok: true; value: T } | { ok: false; errors: string[] };
export interface EchoGrowthResult {
  perEchoExp: number;
  required: { exp: number; tuners: number; credits: number; levelingCredits: number; tuningCredits: number };
  ownedExp: number;
  deficit: { exp: number; tuners: number; credits: number };
  equivalents: { id: string; name: string; required: number; deficit: number }[];
}
export interface EchoRecycleResult {
  investedExp: number;
  theoreticalExp: number;
  /** Conservative tube estimate: round each echo down, then multiply. */
  tubeExpEstimate: number;
  roundingLoss: number;
  tuners: number;
}

export function echoCumulativeExp(level: number): number {
  if (!Number.isInteger(level) || level < 0 || level > ECHO_MAX_LEVEL) throw new RangeError("에코 레벨은 0~25 정수여야 합니다.");
  return snapshot.perLevelExp.slice(0, level + 1).reduce((sum, exp) => sum + exp, 0);
}
export function echoTuningSlots(level: number): number {
  return snapshot.tuningUnlockLevels.filter((unlock) => unlock <= level).length;
}
export function echoProgressLimit(level: number): number {
  return Number.isInteger(level) && level >= 0 && level < ECHO_MAX_LEVEL ? snapshot.perLevelExp[level + 1] - 1 : 0;
}
function integerIn(value: number, min: number, max: number) { return Number.isSafeInteger(value) && value >= min && value <= max; }
function validateState(level: number, progress: number, tuning: number, prefix: string): string[] {
  const errors: string[] = [];
  if (!integerIn(level, 0, ECHO_MAX_LEVEL)) errors.push(`${prefix} 레벨은 0~25 정수로 입력하세요.`);
  else {
    if (!integerIn(progress, 0, echoProgressLimit(level))) errors.push(`${prefix} 레벨 내 EXP는 0~${echoProgressLimit(level).toLocaleString("ko-KR")} 정수로 입력하세요.`);
    if (!integerIn(tuning, 0, echoTuningSlots(level))) errors.push(`${prefix} 튜닝 수는 해당 레벨에서 열린 슬롯 수 이하여야 합니다.`);
  }
  return errors;
}

export function calculateEchoGrowth(input: EchoGrowthInput): EchoCalculation<EchoGrowthResult> {
  const errors = [
    ...validateState(input.currentLevel, input.currentExp, input.currentTuning, "현재"),
    ...validateState(input.targetLevel, 0, input.targetTuning, "목표"),
  ];
  if (!integerIn(input.count, 1, ECHO_MAX_COUNT)) errors.push(`에코 수는 1~${ECHO_MAX_COUNT} 정수로 입력하세요.`);
  if (input.targetLevel < input.currentLevel) errors.push("목표 레벨은 현재 레벨 이상이어야 합니다.");
  if (input.targetTuning < input.currentTuning) errors.push("목표 튜닝 수는 현재 튜닝 수 이상이어야 합니다.");
  for (const material of snapshot.materials) {
    if (!integerIn(input.owned[material.id] ?? 0, 0, ECHO_MAX_OWNED)) errors.push(`${material.name} 보유량은 0~${ECHO_MAX_OWNED.toLocaleString("ko-KR")} 정수로 입력하세요.`);
  }
  if (errors.length) return { ok: false, errors };
  const perEchoExp = input.targetLevel === input.currentLevel ? 0 : echoCumulativeExp(input.targetLevel) - echoCumulativeExp(input.currentLevel) - input.currentExp;
  const exp = perEchoExp * input.count;
  const newTunes = (input.targetTuning - input.currentTuning) * input.count;
  // Per-echo rounding keeps a batch from undercounting individual credit payments.
  const levelingCredits = Math.ceil(perEchoExp * snapshot.creditsPerExp) * input.count;
  const tuningCredits = newTunes * snapshot.creditsPerUnlock;
  const tuners = newTunes * snapshot.tunersPerUnlock;
  const credits = levelingCredits + tuningCredits;
  const ownedExp = ECHO_TUBES.reduce((sum, item) => sum + (input.owned[item.id] ?? 0) * item.exp, 0);
  const deficit = { exp: Math.max(0, exp - ownedExp), tuners: Math.max(0, tuners - (input.owned[snapshot.tunerItemId] ?? 0)), credits: Math.max(0, credits - (input.owned["2"] ?? 0)) };
  return { ok: true, value: {
    perEchoExp, required: { exp, tuners, credits, levelingCredits, tuningCredits }, ownedExp, deficit,
    equivalents: ECHO_TUBES.map((item) => ({ id: item.id, name: item.name, required: Math.ceil(exp / item.exp), deficit: Math.ceil(deficit.exp / item.exp) })),
  } };
}

/** Independent what-if estimate; never credits these resources to growth ownership. */
export function estimateEchoRecycle(input: EchoRecycleInput): EchoCalculation<EchoRecycleResult> {
  const errors = validateState(input.level, input.progressExp, input.tuning, "회수할 에코");
  if (!integerIn(input.count, 1, ECHO_MAX_COUNT)) errors.push(`회수할 에코 수는 1~${ECHO_MAX_COUNT} 정수로 입력하세요.`);
  if (errors.length) return { ok: false, errors };
  const investedPerEcho = echoCumulativeExp(input.level) + input.progressExp;
  const theoreticalPerEcho = investedPerEcho * snapshot.expRefundRatio;
  const tubePerEcho = Math.floor(theoreticalPerEcho / snapshot.recycleExpUnit) * snapshot.recycleExpUnit;
  return { ok: true, value: {
    investedExp: investedPerEcho * input.count,
    theoreticalExp: theoreticalPerEcho * input.count,
    tubeExpEstimate: tubePerEcho * input.count,
    roundingLoss: (theoreticalPerEcho - tubePerEcho) * input.count,
    tuners: Math.floor(input.tuning * snapshot.tunersPerUnlock * snapshot.tunerRefundRatio) * input.count,
  } };
}

/** Staged decisions use revealed stats and the player's goals, never future rolls. */
export const ECHO_LEVELING_STAGES = [
  { level: 5, title: "첫 부옵션 확인", decision: "세트·주 옵션이 맞는 후보만 시작하세요. 첫 옵션이 역할에 맞으면 보관하고, 맞지 않으면 대체 후보와 재료 여유를 보고 중단 또는 +10 확인을 선택하세요." },
  { level: 10, title: "초기 선별", decision: "공개된 두 옵션을 확인하세요. 필요한 옵션이 없다면 중단을 우선 고려하고, 유효 옵션이 있다면 +15에서 다시 판단하세요. 첫 세팅은 완벽한 옵션보다 쓸 수 있는 구성을 우선해도 됩니다." },
  { level: 15, title: "역할과 비교", decision: "공명 효율 목표, 치명타 균형, 캐릭터가 사용하는 공격력·HP·방어력 계수를 확인하세요. 현재 장착품과 비교해 실제로 필요한 옵션이 부족하면 보류하세요." },
  { level: 20, title: "마지막 투자 점검", decision: "+25에는 EXP 63,500이 더 듭니다. 이미 나온 네 옵션과 주 옵션 상승의 가치를 보고 결정하세요. 마지막 옵션이 원하는 결과일 것이라고 가정하지 마세요." },
  { level: 25, title: "완성품 평가", decision: "다섯 옵션과 세트·주 옵션을 함께 평가하세요. 역할에 맞는 완성품은 보관하고, 교체가 확정된 여분은 회수를 검토하세요. 버퍼·회복 역할에 딜러의 치명타 기준을 일괄 적용하지 마세요." },
] as const;
