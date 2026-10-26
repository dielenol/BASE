import { z } from "zod";
import type { FgoEventData, FgoQuestData } from "./event-types";

const amount = z.number().int().nonnegative().max(2_000_000_000);
const map = z.record(z.string().regex(/^[1-9]\d{0,9}$/), amount);
const pointMap = z.record(z.string().regex(/^(0|[1-9]\d{0,9})$/), amount);
const inputs = z.object({
  purchases: map, owned: pointMap, bonuses: z.record(z.string().regex(/^[1-9]\d{0,9}$/), z.number().int().min(0).max(1000)),
  percentageBonuses: z.record(z.string().regex(/^(0|[1-9]\d{0,9})$/), z.number().int().min(0).max(10000)).default({}),
  pointTargets: pointMap.default({}), pointBase: pointMap.default({}),
  apDiscount: z.number().int().min(0).max(100).default(0),
  effectiveAp: z.number().int().min(0).max(1000).nullable().default(null),
  currentAp: amount, remainingHours: z.number().int().min(0).max(87600), maxAp: z.number().int().min(1).max(1000),
});
export type FgoEventPlanInput = z.input<typeof inputs>;
export type FgoEventPlan = {
  currencies: Array<{ id: number; required: number; owned: number; missing: number; expectedPerRun: number | null; runs: number | null }>;
  runs: number | null; ap: number | null; naturalAp: number; extraAp: number | null; apPerRun: number | null;
  goldApples: number | null; silverApples: number | null; bronzeApples: number | null;
};

export function fgoEventShopCosts(row: FgoEventData["shop"][number]) {
  return row.costs ?? [{ currencyId: row.currencyId, unitCost: row.unitCost }];
}

/** All currencies and points come from the same selected node; the slowest goal controls runs. */
export function planFgoEvent(event: FgoEventData, quest: FgoQuestData | null, raw: FgoEventPlanInput): FgoEventPlan {
  const input = inputs.parse(raw);
  const costs = new Map<number, number>();
  const safe = (value: number) => { if (!Number.isSafeInteger(value)) throw new Error("계산 가능한 수량 범위를 초과했습니다."); return value; };
  for (const row of event.shop) {
    const quantity = input.purchases[String(row.id)] ?? 0;
    if (row.limit > 0 && quantity > row.limit) throw new Error("교환 가능 횟수를 초과했습니다.");
    for (const cost of fgoEventShopCosts(row)) {
      costs.set(cost.currencyId, safe((costs.get(cost.currencyId) ?? 0) + cost.unitCost * quantity));
    }
  }
  for (const [id, target] of Object.entries(input.pointTargets)) {
    // Point targets are cumulative balances, not additional consumable shop purchases.
    if (Number(id) !== 0 && !event.currencies.some((entry) => entry.id === Number(id) && entry.kind === "point")) throw new Error("이벤트 포인트를 확인해 주세요.");
    costs.set(Number(id), Math.max(costs.get(Number(id)) ?? 0, target));
  }
  const currencies = [...costs].filter(([, required]) => required > 0).map(([id, required]) => {
    const owned = input.owned[String(id)] ?? 0;
    const missing = Math.max(0, required - owned);
    const percent = input.percentageBonuses[String(id)] ?? 0;
    const flat = input.bonuses[String(id)] ?? 0;
    const drops = quest?.drops.filter((drop) => drop.type === "item" && drop.itemId === id && drop.samples > 0) ?? [];
    // A proportional expectation; event-specific integer acquisition rounding is not assumed.
    const observed = drops.reduce((sum, drop) => sum + (drop.quantity + flat) * (100 + percent) / 100 * drop.expectedStacks, 0);
    // A manually confirmed, bonus-free per-run point average also covers sources with no public samples.
    const manual = input.pointBase[String(id)] ?? 0;
    const isPoint = id === 0 || event.currencies.some((entry) => entry.id === id && entry.kind === "point");
    const expected = isPoint && manual > 0 ? manual * (100 + percent) / 100 : observed;
    const expectedPerRun = expected > 0 && Number.isFinite(expected) ? expected : null;
    return { id, required, owned, missing, expectedPerRun, runs: missing === 0 ? 0 : expectedPerRun === null ? null : safe(Math.ceil(missing / expectedPerRun)) };
  });
  const runs = currencies.some((currency) => currency.runs === null) ? null : Math.max(0, ...currencies.map((currency) => currency.runs ?? 0));
  // Discount mode explicitly uses a round-down planning assumption; confirmed in-game AP overrides it.
  const apPerRun = input.effectiveAp ?? (!quest || quest.ap <= 0 ? null : Math.floor(quest.ap * (100 - input.apDiscount) / 100));
  const ap = runs === 0 ? 0 : runs === null || apPerRun === null ? null : safe(runs * apPerRun);
  const naturalAp = input.currentAp + input.remainingHours * 12;
  const extraAp = ap === null ? null : Math.max(0, ap - naturalAp);
  return { currencies, runs, ap, apPerRun, naturalAp, extraAp,
    goldApples: extraAp === null ? null : Math.ceil(extraAp / input.maxAp),
    silverApples: extraAp === null ? null : Math.ceil(extraAp / Math.max(1, Math.floor(input.maxAp / 2))),
    bronzeApples: extraAp === null ? null : Math.ceil(extraAp / 10),
  };
}
