import { z } from "zod";
import type { FgoEventData, FgoQuestData } from "./event-types";

const amount = z.number().int().nonnegative().max(2_000_000_000);
const map = z.record(z.string().regex(/^[1-9]\d{0,9}$/), amount);
const inputs = z.object({
  purchases: map, owned: map, bonuses: z.record(z.string().regex(/^[1-9]\d{0,9}$/), z.number().int().min(0).max(1000)),
  currentAp: amount, remainingHours: z.number().int().min(0).max(87600), maxAp: z.number().int().min(1).max(1000),
});
export type FgoEventPlanInput = z.infer<typeof inputs>;
export type FgoEventPlan = {
  currencies: Array<{ id: number; required: number; owned: number; missing: number; expectedPerRun: number | null; runs: number | null }>;
  runs: number | null; ap: number | null; naturalAp: number; extraAp: number | null;
  goldApples: number | null; silverApples: number | null; bronzeApples: number | null;
};

/** One selected node produces every listed currency in the same run. */
export function planFgoEvent(event: FgoEventData, quest: FgoQuestData | null, raw: FgoEventPlanInput): FgoEventPlan {
  const input = inputs.parse(raw);
  const costs = new Map<number, number>();
  for (const row of event.shop) {
    const quantity = input.purchases[String(row.id)] ?? 0;
    if (row.limit > 0 && quantity > row.limit) throw new Error("교환 가능 횟수를 초과했습니다.");
    costs.set(row.currencyId, (costs.get(row.currencyId) ?? 0) + row.unitCost * quantity);
  }
  const currencies = [...costs].filter(([, required]) => required > 0).map(([id, required]) => {
    const owned = input.owned[String(id)] ?? 0;
    const missing = Math.max(0, required - owned);
    const drops = quest?.drops.filter((drop) => drop.type === "item" && drop.itemId === id && drop.samples > 0) ?? [];
    const expected = drops.reduce((sum, drop) => sum + (drop.quantity + (input.bonuses[String(id)] ?? 0)) * drop.expectedStacks, 0);
    const expectedPerRun = expected > 0 ? expected : null;
    return { id, required, owned, missing, expectedPerRun, runs: missing === 0 ? 0 : expectedPerRun === null ? null : Math.ceil(missing / expectedPerRun) };
  });
  const runs = currencies.some((currency) => currency.runs === null) ? null : Math.max(0, ...currencies.map((currency) => currency.runs ?? 0));
  const ap = runs === null || (runs > 0 && (!quest || quest.ap <= 0)) ? null : runs * (quest?.ap ?? 0);
  const naturalAp = input.currentAp + input.remainingHours * 12;
  const extraAp = ap === null ? null : Math.max(0, ap - naturalAp);
  return { currencies, runs, ap, naturalAp, extraAp,
    goldApples: extraAp === null ? null : Math.ceil(extraAp / input.maxAp),
    silverApples: extraAp === null ? null : Math.ceil(extraAp / Math.max(1, Math.floor(input.maxAp / 2))),
    bronzeApples: extraAp === null ? null : Math.ceil(extraAp / 10),
  };
}
