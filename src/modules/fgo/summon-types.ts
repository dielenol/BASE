export type FgoSummonIncome = {
  id: string;
  title: string;
  date: string;
  frequency: "once" | "weekly" | "monthly";
  until: string | null;
  quartz: number;
  tickets: number;
  fragments: number;
};

export type FgoSummonTarget = {
  id: string;
  title: string;
  date: string;
  sourceId: string | null;
  quartz: number;
  tickets: number;
  bonusProgress: number;
  pityProgress: number;
  ratePercent: number;
  guarantee: boolean;
};

export type FgoPersonalSchedule = {
  id: string;
  title: string;
  kind: "event" | "pickup";
  startDate: string;
  endDate: string;
  confidence: "confirmed" | "estimated";
  sourceUrl: string;
  note: string;
};

export type FgoSummonPlanning = {
  wallet: { asOfDate: string; quartz: number; tickets: number; fragments: number };
  income: FgoSummonIncome[];
  targets: FgoSummonTarget[];
  schedules: FgoPersonalSchedule[];
};

export function emptyFgoSummonPlanning(): FgoSummonPlanning {
  return { wallet: { asOfDate: "", quartz: 0, tickets: 0, fragments: 0 }, income: [], targets: [], schedules: [] };
}

/** KR and JP share UTC+9; avoid depending on the browser or server timezone. */
export function fgoDateKey(value: string | number | Date = Date.now()): string {
  const time = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : value;
  return new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function newFgoSummonTarget(id: string, date: string, title = "목표 픽업"): FgoSummonTarget {
  return { id, title, date, sourceId: null, quartz: 0, tickets: 0, bonusProgress: 0, pityProgress: 0, ratePercent: 0.8, guarantee: false };
}
