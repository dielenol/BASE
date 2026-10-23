import type { FgoKind, FgoRegion } from "./types";

export type FgoAdvancedEntity = {
  id: number;
  kind: FgoKind;
  attribute: string;
  traits: Array<{ id: number; name: string }>;
  npCards: string[];
  effects: string[];
  normalEffect: string;
  mlbEffect: string;
};
export type FgoAdvancedData = { region: FgoRegion; entries: FgoAdvancedEntity[]; notice: string };

export const FGO_EFFECT_LABELS: Record<string, string> = {
  upAtk: "공격력 증가", upDefence: "방어력 증가", upCommandall: "카드 성능 증가",
  upNpdamage: "보구 위력 증가", upDropnp: "NP 획득량 증가", upCriticaldamage: "크리티컬 위력 증가",
  gainNp: "NP 충전", gainNpFromTargets: "대상별 NP 충전", gainStar: "스타 획득",
  upCriticalStar: "스타 발생률 증가", regainNp: "매 턴 NP", regainStar: "매 턴 스타",
  avoidState: "약체 무효", avoidAttack: "회피", invincible: "무적", pierceInvincible: "무적 관통",
  guts: "거츠", eventDropUp: "이벤트 드롭 증가", eventPointUp: "이벤트 포인트 증가",
  addDamage: "대미지 플러스", upDamage: "특공 위력 증가", gainHp: "HP 회복",
};
