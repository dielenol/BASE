import type { GameTable } from "@/modules/game-hub/types";
import { normalizedName, numericValue, type GameUtilityDefinition } from "@/modules/game-hub/utilities/types";

export const FGO_ACTORS: GameTable = {
  key: "npActors", label: "서번트별 시작 NP", rowLabel: "NP 계산 대상", maxRows: 20,
  description: "같은 서번트가 여럿이면 '캐스터 A / 캐스터 B'처럼 구분하세요. 시작 NP는 개념예장·어펜드 등 전투 시작 시 획득분의 합계입니다. NP 상한은 보구 레벨에 맞게 직접 선택하세요.",
  columns: [
    { key: "actor", label: "서번트 식별 이름" },
    { key: "startNp", label: "시작 NP (예장 + 어펜드 등 합계)", inputType: "number", min: 0, step: "any", initialValue: "0" },
    { key: "npCap", label: "NP 상한 (%)", options: ["100", "200", "300"], initialValue: "100" },
  ],
};
export const FGO_ACTIONS: GameTable = {
  key: "npActions", label: "턴별 NP 행동 원장", rowLabel: "NP 행동", maxRows: 100,
  description: "위에서 아래로 실행합니다. 같은 턴의 보구 순서도 행 순서입니다. 서포트 충전은 충전받는 서번트 행의 보구 전 충전에 적으세요. 보구 없이 충전만 할 때는 미사용을 선택합니다. 모든 수치는 입력한 가정이며 실제 환급·피해량을 예측하지 않습니다.",
  columns: [
    { key: "actor", label: "행동 서번트 이름" },
    { key: "turn", label: "턴", inputType: "number", min: 1, max: 99, step: 1 },
    { key: "wave", label: "웨이브", inputType: "number", min: 1, max: 99, step: 1 },
    { key: "chargeBefore", label: "보구 전 충전 (%)", inputType: "number", min: 0, step: "any", initialValue: "0" },
    { key: "useNp", label: "보구 사용", options: ["사용", "미사용"], initialValue: "사용" },
    { key: "requiredNp", label: "필요 NP (빈 값 100%)", options: ["100", "200", "300"], initialValue: "100" },
    { key: "refundAfter", label: "성공한 보구 후 환급 (%)", inputType: "number", min: 0, step: "any", initialValue: "0" },
    { key: "gainAfter", label: "보구 미사용 시 추가 획득 (%)", inputType: "number", min: 0, step: "any", initialValue: "0" },
  ],
};
export const FGO_CONDITIONS: GameTable = {
  key: "npConditions", label: "서포트 · 예장 · 스킬 조건 체크", rowLabel: "필수 조건",
  description: "필수 조건과 실제 확보한 조건을 대조해 상태를 직접 선택하세요. 미충족·미확인·빈 조건은 준비 완료로 처리하지 않습니다. 조건이 없다면 '추가 조건 없음'을 명시하고 충족으로 확인하세요.",
  columns: [
    { key: "name", label: "조건 이름" }, { key: "type", label: "유형", options: ["서포트", "예장", "스킬", "기타"] },
    { key: "required", label: "필요한 조건" }, { key: "actual", label: "실제 확보 조건" },
    { key: "status", label: "확인 상태", options: ["충족", "미충족", "미확인"], initialValue: "미확인" },
  ],
};
export const FGO_UTILITY: GameUtilityDefinition = { tables: [FGO_ACTORS, FGO_ACTIONS, FGO_CONDITIONS] };

type Row = Record<string, string>;
type ActorState = { name: string; gauge?: number; cap?: number; startOverflow: number; errors: string[] };
export type FgoActionResult = {
  index: number; actor: string; turn?: number; wave?: number; start?: number; before?: number; required?: number;
  deficit?: number; consumed?: number; refund?: number; gain?: number; end?: number; overflow: number;
  usesNp: boolean; success: boolean; errors: string[];
};

const activeRows = (rows: readonly Row[]) => rows.filter((row) => Object.values(row).some((value) => value.trim()));
const positiveInteger = (value: string | undefined) => {
  const number = numericValue(value);
  return number !== undefined && Number.isInteger(number) && number >= 1 && number <= 99 ? number : undefined;
};

export function evaluateFgoConditions(rows: readonly Row[]) {
  return activeRows(rows).map((row) => ({
    name: row.name?.trim() || "이름 미입력", status: row.status || "미확인",
    complete: Boolean(row.name?.trim() && ["서포트", "예장", "스킬", "기타"].includes(row.type) && row.required?.trim() && row.actual?.trim() && row.status === "충족"),
  }));
}

export function calculateFgoNpLedger(actorRows: readonly Row[], actionRows: readonly Row[], conditionRows: readonly Row[]) {
  const actors: ActorState[] = activeRows(actorRows).map((row) => {
    const start = numericValue(row.startNp);
    const cap = ["100", "200", "300"].includes(row.npCap) ? Number(row.npCap) : undefined;
    const duplicate = activeRows(actorRows).filter((other) => normalizedName(other.actor) === normalizedName(row.actor)).length > 1;
    const errors = [...(!row.actor?.trim() ? ["서번트 이름 미입력"] : []), ...(duplicate ? ["서번트 이름 중복"] : []), ...(start === undefined ? ["시작 NP 미입력 또는 잘못된 값"] : []), ...(cap === undefined ? ["NP 상한 미입력 또는 잘못된 값"] : [])];
    return { name: row.actor?.trim() || "이름 미입력", cap, gauge: !errors.length && start !== undefined && cap !== undefined ? Math.min(start, cap) : undefined, startOverflow: start !== undefined && cap !== undefined ? Math.max(0, start - cap) : 0, errors };
  });
  const initialActors = actors.map((actor) => ({ ...actor, errors: [...actor.errors] }));
  let previousTurn = 0;
  let previousWave = 0;
  const actions: FgoActionResult[] = activeRows(actionRows).map((row, index) => {
    const matches = actors.filter((actor) => normalizedName(actor.name) === normalizedName(row.actor));
    const actor = matches.length === 1 ? matches[0] : undefined;
    const turn = positiveInteger(row.turn);
    const wave = positiveInteger(row.wave);
    const charge = numericValue(row.chargeBefore);
    const usesNp = row.useNp === "사용";
    const required = usesNp && row.requiredNp?.trim() ? (["100", "200", "300"].includes(row.requiredNp) ? Number(row.requiredNp) : undefined) : 100;
    const refund = usesNp ? numericValue(row.refundAfter) : 0;
    const gain = usesNp ? 0 : numericValue(row.gainAfter);
    const errors = [
      ...(!actor ? ["시작 NP 목록에 유일한 서번트 이름이 필요합니다."] : actor.gauge === undefined || actor.cap === undefined ? ["이 서번트의 NP 상태를 확인할 수 없습니다."] : []),
      ...(turn === undefined ? ["턴 미입력 또는 잘못된 값"] : turn < previousTurn ? ["행 순서에서 턴이 역행합니다."] : []),
      ...(wave === undefined ? ["웨이브 미입력 또는 잘못된 값"] : wave < previousWave ? ["행 순서에서 웨이브가 역행합니다."] : []),
      ...(charge === undefined ? ["보구 전 충전 미입력 또는 잘못된 값"] : []),
      ...(!["사용", "미사용"].includes(row.useNp) ? ["보구 사용 여부 미입력"] : []),
      ...(usesNp && required === undefined ? ["필요 NP는 100/200/300 중 선택하세요."] : []),
      ...(refund === undefined ? ["보구 후 환급 미입력 또는 잘못된 값"] : []),
      ...(gain === undefined ? ["미사용 시 추가 획득 미입력 또는 잘못된 값"] : []),
      ...(usesNp && (numericValue(row.gainAfter) ?? 0) > 0 ? ["보구 외 추가 획득은 별도 미사용 행동에 입력하세요."] : []),
      ...(!usesNp && (numericValue(row.refundAfter) ?? 0) > 0 ? ["보구 미사용 행동에는 보구 환급을 적용할 수 없습니다."] : []),
    ];
    if (turn !== undefined) previousTurn = Math.max(previousTurn, turn);
    if (wave !== undefined) previousWave = Math.max(previousWave, wave);
    const result: FgoActionResult = { index, actor: row.actor?.trim() || "이름 미입력", turn, wave, start: actor?.gauge, required: usesNp ? required : undefined, usesNp, success: false, overflow: 0, errors };
    if (errors.length || !actor || actor.gauge === undefined || actor.cap === undefined || charge === undefined || refund === undefined || gain === undefined || required === undefined) {
      if (actor) actor.gauge = undefined;
      return result;
    }
    const charged = actor.gauge + charge;
    result.before = Math.min(charged, actor.cap);
    result.overflow = Math.max(0, charged - actor.cap);
    result.deficit = usesNp ? Math.max(0, required - result.before) : 0;
    if (usesNp && result.deficit > 0) {
      result.errors.push(`NP ${result.deficit}% 부족 · 보구 실패, 환급 적용 안 함`);
      result.consumed = 0;
      result.refund = 0;
      result.end = result.before;
    } else {
      result.success = true;
      result.consumed = usesNp ? result.before : 0;
      result.refund = usesNp ? refund : 0;
      result.gain = usesNp ? 0 : gain;
      const after = usesNp ? refund : result.before + gain;
      result.end = Math.min(after, actor.cap);
      result.overflow += Math.max(0, after - actor.cap);
    }
    actor.gauge = result.end;
    return result;
  });
  const conditions = evaluateFgoConditions(conditionRows);
  const conditionsReady = conditions.length > 0 && conditions.every((condition) => condition.complete);
  const npActions = actions.filter((action) => action.usesNp);
  const successfulTurns = [1, 2, 3].filter((turn) => actions.some((action) => action.turn === turn && action.usesNp && action.success));
  const ready = actors.length > 0 && initialActors.every((actor) => !actor.errors.length) && npActions.length > 0 && actions.every((action) => action.success) && conditionsReady;
  return { actors: initialActors, endActors: actors, actions, conditions, conditionsReady, successfulNps: npActions.filter((action) => action.success).length, plannedNps: npActions.length, successfulTurns, ready, threeTurnReady: ready && successfulTurns.length === 3 && actions.every((action) => action.turn !== undefined && action.turn <= 3) };
}
