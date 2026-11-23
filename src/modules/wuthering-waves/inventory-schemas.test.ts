import { describe, expect, it } from "vitest";

import { wuwaCatalog } from "./catalog";
import { updateWuwaInventorySchema, wuwaInventoryStateSchema } from "./inventory-schemas";
import { createEmptyWuwaInventory, type WuwaOwnedEcho } from "./inventory-state";

const entry = wuwaCatalog.echoes.find((echo) => echo.sonataIds.length)!;
const echo: WuwaOwnedEcho = { id: "owned-1", echoId: entry.id, setId: entry.sonataIds[0], name: "보관 에코", main: "공격력", role: "딜러", level: 25, tuned: 5, locked: false, stats: { critRate: 10.5, flatHp: 100 } };
describe("Wuthering Waves inventory contract", () => {
  it("creates independent empty state and accepts catalog-backed specimens", () => {
    expect(updateWuwaInventorySchema.parse({ state: { version: 1, echoes: [echo] }, expectedUpdatedAt: null }).state.echoes).toEqual([echo]);
    const state = createEmptyWuwaInventory(); state.echoes.push(echo);
    expect(createEmptyWuwaInventory().echoes).toEqual([]);
  });
  it("rejects unknown nested fields, duplicate identifiers, invalid numbers and tuning", () => {
    for (const malformed of [
      { ...echo, id: "" }, { ...echo, id: "x".repeat(121) }, { ...echo, unknown: true },
      { ...echo, stats: { unknown: 1 } }, { ...echo, stats: { critRate: Infinity } }, { ...echo, stats: { flatAtk: -1 } },
      { ...echo, stats: { flatAtk: 100_001 } }, { ...echo, level: 26 }, { ...echo, level: 9, tuned: 2 }, { ...echo, level: 1.5 }, { ...echo, level: 0, tuned: 0 },
      { ...echo, stats: { critRate: 1, critDamage: 1, flatAtk: 1, flatHp: 1, flatDef: 1, basic: 1 } },
    ]) expect(wuwaInventoryStateSchema.safeParse({ version: 1, echoes: [malformed] }).success).toBe(false);
    expect(wuwaInventoryStateSchema.safeParse({ version: 1, echoes: [echo, echo] }).success).toBe(false);
    expect(wuwaInventoryStateSchema.safeParse({ version: 1, echoes: Array.from({ length: 1001 }, (_, i) => ({ ...echo, id: `owned-${i}` })) }).success).toBe(false);
    for (const extra of [{}, { expectedUpdatedAt: "yesterday" }, { expectedUpdatedAt: null, userId: "forged" }]) {
      expect(updateWuwaInventorySchema.safeParse({ state: createEmptyWuwaInventory(), ...extra }).success).toBe(false);
    }
  });
  it("preserves historic catalog entries on read but rejects them and foreign sonatas on write", () => {
    const historic = { version: 1, echoes: [{ ...echo, echoId: "obsolete-echo", setId: "obsolete-sonata" }] };
    expect(wuwaInventoryStateSchema.parse(historic)).toEqual(historic);
    expect(updateWuwaInventorySchema.safeParse({ state: historic, expectedUpdatedAt: null }).success).toBe(false);
    const foreignSet = wuwaCatalog.sonatas.find((set) => !entry.sonataIds.includes(set.id))!;
    expect(updateWuwaInventorySchema.safeParse({ state: { version: 1, echoes: [{ ...echo, setId: foreignSet.id }] }, expectedUpdatedAt: null }).success).toBe(false);
  });
});
