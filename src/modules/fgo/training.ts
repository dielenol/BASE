import type { FgoDetail, FgoOwnedEquip, FgoOwnedServant } from "./types";
import { defaultFgoEquipTraining, defaultFgoServantTraining, type FgoTrainingRow } from "./training-types";

export const FGO_TRAINING_SOURCE = "https://github.com/chaldea-center/chaldea/blob/main/lib/app/modules/exp/exp_card_cost_page.dart";
export const FGO_GRAIL_ITEM = { id: 7999, name: "성배", icon: "https://static.atlasacademy.io/KR/Items/7999.png" };
const rarityFactors = [1.5, 1, 1.5, 2, 4, 6];
const integer = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max;
function row(owned: FgoOwnedServant | FgoOwnedEquip, kind: "servant" | "equip", detail?: FgoDetail): FgoTrainingRow {
  return { id: owned.id, kind, name: detail?.name ?? `${kind === "servant" ? "서번트" : "개념예장"} #${owned.id}`, from: owned.level, to: owned.targetLevel ?? owned.level, exp: null, cards: null, levelingQp: null, grails: null, grailQp: null, coins: null, estimated: kind === "equip" };
}
function failed(result: FgoTrainingRow, error: string) { return { ...result, error }; }
function growthError(detail: FgoDetail | undefined, from: number, to: number, progress: number) {
  const growth = detail?.training?.expGrowth;
  if (!detail?.training || !growth || growth.length < to || growth[0] !== 0 || growth.some((value, index) => !integer(value, 0, 2_000_000_000) || (index > 0 && value <= growth[index - 1]))) return "실제 레벨별 EXP 데이터가 없어 계산할 수 없어요. 비용 데이터를 다시 불러와 주세요.";
  if (!integer(from, 1, growth.length) || !integer(to, from, growth.length)) return "현재·목표 레벨이 공개 데이터 범위를 벗어났어요.";
  const next = growth[from];
  if (!integer(progress, 0, 2_000_000_000) || (next === undefined ? progress !== 0 : progress >= next - growth[from - 1])) return "현재 레벨에서 얻은 EXP는 다음 레벨 필요 EXP보다 작아야 해요.";
  return "";
}
/** Simulate material batches at the starting level of each enhancement, losing overflow only at level caps. */
function feed(growth: number[], from: number, progress: number, boundaries: number[], perCard: number, batchSize: number, qpPerCard: (level: number) => number) {
  let exp = growth[from - 1] + progress, cards = 0, qp = 0, level = from;
  for (const cap of boundaries) {
    const goal = growth[cap - 1];
    while (exp < goal) {
      const count = Math.min(batchSize, Math.ceil((goal - exp) / perCard));
      cards += count;
      qp += qpPerCard(level) * count;
      exp = Math.min(goal, exp + count * perCard);
      while (level < growth.length && growth[level] <= exp) level++;
    }
  }
  return { cards, qp };
}
export function calculateFgoServantTraining(owned: FgoOwnedServant, detail?: FgoDetail): FgoTrainingRow {
  const result = row(owned, "servant", detail);
  const settings = owned.training ?? defaultFgoServantTraining();
  const error = growthError(detail, result.from, result.to, settings.expProgress);
  if (error || !detail?.training) return failed(result, error);
  const training = detail.training;
  if (!integer(settings.grails, 0, 20) || ![4, 5].includes(settings.cardRarity) || !integer(settings.batchSize, 1, 20)) return failed(result, "성배·종화·합성 장수 설정을 확인해 주세요.");
  const currentCap = training.ascensionMaxLevels[String(owned.current.ascension)];
  const targetCap = training.ascensionMaxLevels[String(owned.target.ascension)];
  if (!currentCap || !targetCap || owned.target.ascension < owned.current.ascension) return failed(result, "현재·목표 영기재림의 레벨 상한 데이터가 없어요.");
  const grailCosts = training.grailCosts ?? {};
  const baseCap = training.maxLevel;
  const unlockedCap = settings.grails === 0 ? currentCap : baseCap + (grailCosts[String(settings.grails)]?.addLvMax ?? -baseCap);
  if (settings.grails > 0 && (owned.current.ascension !== 4 || !grailCosts[String(settings.grails)])) return failed(result, "현재 사용한 성배는 최종 영기재림과 해당 성배 단계 데이터가 필요해요.");
  if (result.from > unlockedCap || (result.from === unlockedCap && settings.expProgress > 0)) return failed(result, "현재 레벨·EXP가 영기재림/성배 상한을 넘었어요. 현재 재림과 사용한 성배를 확인해 주세요.");
  if (result.to > targetCap && (owned.target.ascension !== 4 || !Object.keys(grailCosts).length)) return failed(result, "목표 레벨에 필요한 최종 영기재림 또는 성배 데이터가 없어요.");
  let cap = Math.max(targetCap, unlockedCap), usedGrails = settings.grails, grails = 0, grailQp = 0, coins = 0;
  const boundaries = Object.entries(training.ascensionMaxLevels).filter(([key, value]) => Number(key) >= owned.current.ascension && Number(key) < owned.target.ascension && value > result.from && value < result.to).map(([, value]) => value);
  while (cap < result.to) {
    const cost = grailCosts[String(++usedGrails)];
    if (!cost || baseCap + cost.addLvMax <= cap || baseCap + cost.addLvMax > 120) return failed(result, "목표 레벨의 성배 비용 데이터가 없어요.");
    if (cap >= 100) coins += 30;
    grails++; grailQp += cost.qp;
    if (cap > result.from) boundaries.push(cap);
    cap = baseCap + cost.addLvMax;
  }
  if (coins > 0 && !detail.coin) return failed(result, "Lv.100 초과 성배전림에 필요한 서번트 코인 데이터가 없어요.");
  const exp = training.expGrowth[result.to - 1] - training.expGrowth[result.from - 1] - settings.expProgress;
  const perCard = (settings.cardRarity === 5 ? 81000 : 27000) * (settings.sameClass ? 1.2 : 1);
  const simulation = feed(training.expGrowth, result.from, settings.expProgress, [...new Set([...boundaries, result.to])].sort((a, b) => a - b), perCard, settings.batchSize, (level) => (100 + (level - 1) * 30) * rarityFactors[detail.rarity]);
  return { ...result, exp: Math.max(0, exp), cards: simulation.cards, levelingQp: simulation.qp, grails, grailQp, coins };
}
export function calculateFgoEquipTraining(owned: FgoOwnedEquip, detail?: FgoDetail): FgoTrainingRow {
  const result = row(owned, "equip", detail);
  const settings = owned.training ?? defaultFgoEquipTraining(owned.limitBreak);
  const error = growthError(detail, result.from, result.to, settings.expProgress);
  if (error || !detail?.training) return failed(result, error);
  const cap = detail.training.ascensionMaxLevels[String(settings.limitBreakCount)];
  if (!cap || result.to > cap || result.from > cap || (result.from === cap && settings.expProgress > 0)) return failed(result, "현재 해방 횟수의 레벨 상한을 넘었어요. 해방 횟수 또는 목표 레벨을 확인해 주세요.");
  if (!integer(settings.materialExp, 1, 2_000_000_000) || (settings.qpPerFeed !== null && !integer(settings.qpPerFeed, 0, 2_000_000_000))) return failed(result, "재료 EXP·직접 확인한 QP를 확인해 주세요.");
  const exp = Math.max(0, detail.training.expGrowth[result.to - 1] - detail.training.expGrowth[result.from - 1] - settings.expProgress);
  const cards = Math.ceil(exp / settings.materialExp);
  const levelingQp = cards === 0 ? 0 : settings.qpPerFeed === null ? null : cards * settings.qpPerFeed;
  if (levelingQp !== null && !Number.isSafeInteger(levelingQp)) return failed(result, "입력한 QP 추정치가 정확히 계산할 수 있는 범위를 넘었어요.");
  return { ...result, exp, cards, levelingQp, grails: 0, grailQp: 0, coins: 0 };
}
