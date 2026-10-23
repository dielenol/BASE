import type { FgoSummonIncome, FgoSummonPlanning, FgoSummonTarget } from "./summon-types";

type Balance = { quartz: number; tickets: number; fragments: number };
export type FgoTargetProjection = {
  target: FgoSummonTarget;
  past: boolean;
  available: Balance;
  income: Balance;
  spent: { quartz: number; tickets: number };
  shortfall: { quartz: number; tickets: number };
  remaining: Balance;
  basePulls: number;
  bonusPulls: number;
  totalPulls: number;
  requestedPulls: number;
  pickupProbability: number;
  drawsToGuarantee: number | null;
  basePullsToGuarantee: number | null;
  guaranteeReached: boolean;
};
export type FgoSummonProjection = { asOfDate: string | null; targets: FgoTargetProjection[]; notices: string[] };

export const FGO_SUMMON_RULE_SOURCES = [
  { label: "한국 확정 소환 개편", url: "https://ch.netmarble.com/Newsroom/PressRelease/Detail?bbs_code=1014&post_seq=6021" },
  { label: "한국 소환 확률표", url: "https://guide.netmarble.com/fgok/1830" },
  { label: "일본 보너스 소환 안내", url: "https://news.fate-go.jp/2019/4th_fgofes2019/" },
  { label: "일본 확정 소환 FAQ", url: "https://faq.fate-go.jp/faq/show/1457?site_domain=default" },
];

const dayMs = 86_400_000;
function day(value: string) { return Date.parse(`${value}T00:00:00Z`) / dayMs; }
const zeroBalance = (): Balance => ({ quartz: 0, tickets: 0, fragments: 0 });
function exchangeFragments(balance: Balance): Balance {
  return { quartz: balance.quartz + Math.floor(balance.fragments / 7), tickets: balance.tickets, fragments: balance.fragments % 7 };
}

/** The baseline date is already reflected in the wallet. Bounds are (after, through]. */
export function countFgoIncomeOccurrences(entry: FgoSummonIncome, after: string, through: string): number {
  const end = entry.until && entry.until < through ? entry.until : through;
  if (end <= after || entry.date > end) return 0;
  if (entry.frequency === "once") return entry.date > after ? 1 : 0;
  if (entry.frequency === "weekly") {
    const start = day(entry.date);
    const first = Math.max(0, Math.floor((day(after) - start) / 7) + 1);
    const last = Math.floor((day(end) - start) / 7);
    return Math.max(0, last - first + 1);
  }
  const [year, month, date] = entry.date.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  const [afterYear, afterMonth] = after.split("-").map(Number);
  // Preserve the original day: Jan 31 -> Feb 28/29 -> Mar 31, not Mar 28/29.
  const firstMonth = Math.max(year * 12 + month - 1, afterYear * 12 + afterMonth - 1);
  let count = 0;
  for (let absoluteMonth = firstMonth; absoluteMonth <= endYear * 12 + endMonth - 1; absoluteMonth++) {
    const candidateYear = Math.floor(absoluteMonth / 12);
    const candidateMonth = absoluteMonth % 12;
    const lastDay = new Date(Date.UTC(candidateYear, candidateMonth + 1, 0)).getUTCDate();
    const candidate = new Date(Date.UTC(candidateYear, candidateMonth, Math.min(date, lastDay))).toISOString().slice(0, 10);
    if (candidate >= entry.date && candidate > after && candidate <= end) count++;
  }
  return count;
}

export function fgoPullCount(basePulls: number, bonusProgress: number): number {
  return basePulls + Math.floor((bonusProgress + basePulls) / 10);
}

/** Paid daily summons are excluded: they count for pity but not the 10+1 bonus. */
export function fgoBasePullsToGuarantee(pityProgress: number, bonusProgress: number): number {
  const needed = 330 - pityProgress;
  let low = 0;
  let high = needed;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (fgoPullCount(middle, bonusProgress) >= needed) high = middle;
    else low = middle + 1;
  }
  return low;
}

export function projectFgoSummons(plan: FgoSummonPlanning): FgoSummonProjection {
  if (!plan.wallet.asOfDate) return { asOfDate: null, targets: [], notices: ["보유 재화의 기준일을 선택하면 목표별 계획을 계산합니다."] };
  const asOfDate = plan.wallet.asOfDate;
  let cursor = asOfDate;
  let balance = exchangeFragments(plan.wallet);
  const targets = plan.targets.map((target, index) => ({ target, index }))
    .sort((a, b) => a.target.date.localeCompare(b.target.date) || a.index - b.index)
    .map(({ target }): FgoTargetProjection => {
      const past = target.date < asOfDate;
      const income = zeroBalance();
      if (!past) {
        for (const entry of plan.income) {
          const times = countFgoIncomeOccurrences(entry, cursor, target.date);
          for (const key of ["quartz", "tickets", "fragments"] as const) income[key] += times * entry[key];
        }
        balance = exchangeFragments({ quartz: balance.quartz + income.quartz, tickets: balance.tickets + income.tickets, fragments: balance.fragments + income.fragments });
        cursor = target.date;
      }
      const available = { ...balance };
      const requestedQuartz = Math.floor(target.quartz / 3) * 3;
      const spent = past ? { quartz: 0, tickets: 0 } : {
        quartz: Math.min(Math.floor(balance.quartz / 3) * 3, requestedQuartz),
        tickets: Math.min(balance.tickets, target.tickets),
      };
      const shortfall = past ? { quartz: 0, tickets: 0 } : { quartz: Math.max(0, requestedQuartz - balance.quartz), tickets: Math.max(0, target.tickets - balance.tickets) };
      balance = { ...balance, quartz: balance.quartz - spent.quartz, tickets: balance.tickets - spent.tickets };
      const basePulls = spent.quartz / 3 + spent.tickets;
      const totalPulls = past ? 0 : fgoPullCount(basePulls, target.bonusProgress);
      const drawsToGuarantee = target.guarantee ? 330 - target.pityProgress : null;
      const guaranteeReached = !past && drawsToGuarantee !== null && totalPulls >= drawsToGuarantee;
      const probability = totalPulls === 0 ? 0 : target.ratePercent === 100 ? 1 : -Math.expm1(totalPulls * Math.log1p(-target.ratePercent / 100));
      return {
        target, past, available, income, spent, shortfall, remaining: { ...balance }, basePulls,
        bonusPulls: totalPulls - basePulls, totalPulls,
        requestedPulls: fgoPullCount(requestedQuartz / 3 + target.tickets, target.bonusProgress),
        pickupProbability: guaranteeReached ? 1 : probability, drawsToGuarantee,
        basePullsToGuarantee: target.guarantee ? fgoBasePullsToGuarantee(target.pityProgress, target.bonusProgress) : null,
        guaranteeReached,
      };
    });
  return { asOfDate, targets, notices: [
    "수급은 기준일 다음 날부터 목표일까지 반영합니다. 같은 날 목표는 등록 순서대로 재화를 배정합니다.",
    "부족한 목표는 가용 재화만 배정하며 부족분을 다음 목표에 이월하지 않습니다. 계획은 실제 보유량이나 소환 이력을 변경하지 않습니다.",
    "일반 성정석 3개·호부 1장 소환과 10+1 보너스를 가정합니다. 유료 일일 단차·복주머니·특수 소환은 제외합니다.",
    "확정 소환은 해당 배너의 단독 픽업 SSR 보장 적용 여부를 확인한 경우에만 켜세요. 0.8%는 예시이며 해당 소환의 개별 확률로 수정하세요.",
  ] };
}
