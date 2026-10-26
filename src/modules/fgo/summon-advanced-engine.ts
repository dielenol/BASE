import type { FgoCopyDistribution, FgoElevenSlotModel, FgoSummonPity, FgoSummonProbabilityGroup } from "./summon-advanced-types";

export const FGO_SUMMON_MAX_DRAWS = 10_000;
function integer(value: number, max: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new RangeError("소환 계산 입력 범위를 확인하세요.");
}
function probability(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError("확률 범위를 확인하세요.");
}
function distribution(exactly: number[]): FgoCopyDistribution {
  const atLeast = exactly.map((_, index) => exactly.slice(index).reduce((sum, value) => sum + value, 0));
  return { exactly, atLeast: atLeast.map((value) => Math.min(1, Math.max(0, value))) };
}
/** Slot 5 includes five or more copies. Individual draws are independent except explicit pity. */
export function fgoCopyDistribution(draws: number, rate: number, pity: FgoSummonPity = { enabled: false, progress: 0 }): FgoCopyDistribution {
  integer(draws, FGO_SUMMON_MAX_DRAWS); probability(rate); integer(pity.progress, 329);
  return fgoOrderedCopyDistribution(Array<number>(draws).fill(rate), pity);
}
/** Exact distribution for the specified ordered, independent slot rates and repeating pity. */
export function fgoOrderedCopyDistribution(rates: readonly number[], pity: FgoSummonPity = { enabled: false, progress: 0 }): FgoCopyDistribution {
  integer(rates.length, FGO_SUMMON_MAX_DRAWS); integer(pity.progress, 329);
  rates.forEach(probability);
  const result = [1, 0, 0, 0, 0, 0];
  if (!pity.enabled) {
    for (const rate of rates) {
      result[5] += result[4] * rate;
      for (let copies = 4; copies > 0; copies--) result[copies] = result[copies] * (1 - rate) + result[copies - 1] * rate;
      result[0] *= 1 - rate;
    }
    return distribution(result);
  }
  // Even zero natural probability reaches five copies after this many guaranteed draws.
  if (rates.length >= 1650 - pity.progress) return distribution([0, 0, 0, 0, 0, 1]);
  let states = new Float64Array(5 * 330);
  states[pity.progress] = 1;
  let absorbed = 0;
  for (const rate of rates) {
    const next = new Float64Array(states.length);
    for (let copies = 0; copies < 5; copies++) for (let progress = 0; progress < 330; progress++) {
      const mass = states[copies * 330 + progress];
      if (mass === 0) continue;
      const success = progress === 329 ? 1 : rate;
      if (copies === 4) absorbed += mass * success;
      else next[(copies + 1) * 330] += mass * success;
      if (progress < 329) next[copies * 330 + progress + 1] += mass * (1 - success);
    }
    states = next;
  }
  result.fill(0);
  for (let copies = 0; copies < 5; copies++) for (let progress = 0; progress < 330; progress++) result[copies] += states[copies * 330 + progress];
  result[5] = absorbed;
  return distribution(result);
}

/** Nine ordinary slots, one rarity slot, one servant slot in each user-modeled eleven-pull. */
export function fgoElevenPullDistribution(batches: number, model: FgoElevenSlotModel, pity: FgoSummonPity = { enabled: false, progress: 0 }): FgoCopyDistribution {
  integer(batches, Math.floor(FGO_SUMMON_MAX_DRAWS / 11));
  probability(model.ordinaryRate); probability(model.rarityRate); probability(model.servantRate);
  if (model.order.length !== 3 || new Set(model.order).size !== 3 || !model.order.every((kind) => kind === "ordinary" || kind === "rarity" || kind === "servant")) throw new RangeError("11연 슬롯 순서를 확인하세요.");
  const batch = model.order.flatMap((kind) => kind === "ordinary" ? Array<number>(9).fill(model.ordinaryRate) : [kind === "rarity" ? model.rarityRate : model.servantRate]);
  return fgoOrderedCopyDistribution(Array.from({ length: batches }, () => batch).flat(), pity);
}

export function fgoOrdinaryDraws(quartz: number, tickets: number, bonusProgress: number) {
  integer(quartz, 30_000); integer(tickets, 10_000); integer(bonusProgress, 9);
  const base = Math.floor(quartz / 3) + tickets;
  const bonus = Math.floor((base + bonusProgress) / 10);
  if (base + bonus > FGO_SUMMON_MAX_DRAWS) throw new RangeError("총 소환은 10,000회 이하로 입력하세요.");
  return { base, bonus, draws: base + bonus, quartzSpent: Math.floor(quartz / 3) * 3 };
}
export function fgoPaidDailyDraws(paidQuartz: number, days: number) {
  integer(paidQuartz, 10_000); integer(days, 10_000);
  const draws = Math.min(paidQuartz, days);
  return { draws, paidQuartzSpent: draws, bonus: 0 };
}
/** A user-confirmed equally weighted guaranteed pool, separate from ordinary slots. */
export function fgoGuaranteedPoolDistribution(targetCount: number, poolCount: number, guaranteedDraws: number, ordinaryDraws: number, ordinaryRate: number, extraSlotRates: readonly number[] = []) {
  integer(poolCount, 1000); integer(targetCount, 1000); integer(guaranteedDraws, 5);
  if (poolCount < 1 || targetCount > poolCount) throw new RangeError("확정 풀의 대상 수와 전체 수를 확인하세요.");
  integer(extraSlotRates.length, 10); extraSlotRates.forEach(probability);
  integer(ordinaryDraws, FGO_SUMMON_MAX_DRAWS);
  if (guaranteedDraws + extraSlotRates.length + ordinaryDraws > FGO_SUMMON_MAX_DRAWS) throw new RangeError("보장 슬롯을 포함한 총 소환은 10,000회 이하로 입력하세요.");
  const guaranteed = fgoOrderedCopyDistribution([...Array<number>(guaranteedDraws).fill(targetCount / poolCount), ...extraSlotRates]);
  const ordinary = fgoCopyDistribution(ordinaryDraws, ordinaryRate);
  const merged = [0, 0, 0, 0, 0, 0];
  for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) merged[Math.min(5, a + b)] += guaranteed.exactly[a] * ordinary.exactly[b];
  return distribution(merged);
}
/** External group weight is interpreted as a percentage; equal weighting within a group is an explicit model assumption. */
export function fgoBannerRate(groups: FgoSummonProbabilityGroup[], collectionNo: number, isSvt: boolean): number | null {
  const matching = groups.filter((group) => group.isSvt === isSvt && group.ids.includes(collectionNo));
  if (!matching.length) return null;
  const percent = matching.reduce((sum, group) => sum + group.weight / group.ids.length, 0);
  return percent >= 0 && percent <= 100 ? percent : null;
}
