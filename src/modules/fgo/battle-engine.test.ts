import { describe, expect, it } from "vitest";
import { addFgoGauge, calculateFgoNp, fgoAttributeAffinity, fgoBattleAttack, fgoClassAffinity, fgoInstantDeathChance, simulateFgoThreeTurns } from "./battle-engine";
import { emptyBattleBuffs, newBattleEnemy, type FgoBattleSetup, type FgoBattleTurn } from "./battle-types";

export function battleFixture(): FgoBattleSetup {
  return { data: { region: "JP", servant: { id: 1, name: "検算", className: "saber", attribute: "earth", atkGrowth: [10000], noblePhantasms: [{ id: 1, name: "普通宝具", card: "buster", target: "all", multipliers: Array.from({ length: 5 }, () => [3, 4, 4.5, 4.75, 5]), distribution: [100], npGain: [86, 86, 86, 86, 86], supported: true, warnings: [] }] }, equip: null, sourceUrl: "https://api.atlasacademy.io/nice/JP/servant/1" }, npId: 1, level: 1, npLevel: 1, fou: 0, ceLevel: 1, attackBonus: 0, overcharge: 1 };
}
function turn(hp = 1): FgoBattleTurn { return { enemies: [{ ...newBattleEnemy(), hp }], charge: 0, afterCharge: 0, buffs: emptyBattleBuffs(), target: 0 }; }
describe("FGO ordinary NP battle engine", () => {
  // Independently calculated against Chaldea battle_utils.dart float32 operation order.
  it("matches Buster low/reference/high vectors and has no hit refund", () => {
    const setup = battleFixture(); const enemy = { ...newBattleEnemy(), hp: 10000 };
    expect([900, 1000, 1099].map((roll) => calculateFgoNp(setup, enemy, emptyBattleBuffs(), roll).damage)).toEqual([9315, 10350, 11374]);
    expect(calculateFgoNp(setup, enemy, emptyBattleBuffs()).refund).toBe(0);
    const kills = Array.from({ length: 200 }, (_, n) => calculateFgoNp(setup, enemy, emptyBattleBuffs(), 900 + n).killed).filter(Boolean).length;
    expect(kills).toBe(133);
  });
  it("matches Arts buff stacking, additive NP/power and float32 hit refund", () => {
    const setup = battleFixture(); setup.data.servant.className = "caster"; setup.data.servant.attribute = "human";
    Object.assign(setup.data.servant.noblePhantasms[0], { card: "arts", multipliers: Array.from({ length: 5 }, () => [4.5, 4.5, 4.5, 4.5, 4.5]), distribution: [10, 20, 30, 40], npGain: [50, 50, 50, 50, 50] });
    const enemy = { ...newBattleEnemy(), className: "assassin", attribute: "sky", hp: 50000, npRate: 90 };
    const buffs = { ...emptyBattleBuffs(), card: 50, attack: 20, npDamage: 30, power: 40, npGain: 30 };
    expect([900, 1000, 1099].map((roll) => calculateFgoNp(setup, enemy, buffs, roll).damage)).toEqual([56437, 62708, 68916]);
    const result = calculateFgoNp(setup, enemy, buffs, 900);
    expect(result.refund).toBe(11.83); expect(result.overkillHits).toBe(1); expect(result.hits.reduce((a, b) => a + b)).toBe(result.damage);
  });
  it("floors normal refund before applying overkill, preserving float32 boundaries", () => {
    const setup = battleFixture(); Object.assign(setup.data.servant.noblePhantasms[0], { card: "arts", multipliers: Array.from({ length: 5 }, () => [4.5, 4.5, 4.5, 4.5, 4.5]), distribution: [10, 20, 30, 40], npGain: [59, 59, 59, 59, 59] });
    const buffs = { ...emptyBattleBuffs(), card: 30, npGain: 30 };
    expect([900, 1000, 1099].map((roll) => calculateFgoNp(setup, { ...newBattleEnemy(), hp: 1, npRate: 90 }, buffs, roll).damage)).toEqual([12109, 13454, 14787]);
    expect(calculateFgoNp(setup, { ...newBattleEnemy(), hp: 1, npRate: 90 }, buffs).refund).toBe(16.12);
  });
  it("matches Rider Mordred refund per enemy while surviving targets prevent 3-turn readiness", () => {
    const setup = battleFixture(); setup.data.servant.className = "rider"; setup.data.servant.atkGrowth = [11212];
    Object.assign(setup.data.servant.noblePhantasms[0], { card: "arts", multipliers: Array.from({ length: 5 }, () => [4.5, 4.5, 4.5, 4.5, 4.5]), distribution: [6, 13, 20, 26, 35], npGain: [71, 71, 71, 71, 71] });
    const buffs = { ...emptyBattleBuffs(), card: 100, attack: 40, npGain: 60 };
    const enemies = [30000, 50000, 80000].map((hp) => ({ ...newBattleEnemy(), className: "caster", hp, npRate: 120 }));
    expect([900, 1000, 1099].map((r) => calculateFgoNp(setup, enemies[0], buffs, r).damage)).toEqual([58486, 64984, 71418]);
    expect(enemies.map((enemy) => calculateFgoNp(setup, enemy, buffs, 900).refund)).toEqual([49.01, 44.93, 40.85]);
    const first = { ...turn(), enemies, buffs };
    const result = simulateFgoThreeTurns(setup, [first, turn(), turn()], 100);
    expect(result.turns[0]).toMatchObject({ refund: 134.79, gaugeAfter: 100, cleared: false }); expect(result.ready).toBe(false);
  });
  it("matches strengthened Dantes Quick refund and does not invent missing next-turn charge", () => {
    const setup = battleFixture(); setup.data.servant.className = "avenger"; setup.data.servant.attribute = "earth"; setup.data.servant.atkGrowth = [14641];
    Object.assign(setup.data.servant.noblePhantasms[0], { card: "quick", multipliers: Array.from({ length: 5 }, () => [8, 8, 8, 8, 8]), distribution: [3, 6, 10, 13, 16, 13, 10, 29], npGain: [62, 62, 62, 62, 62] });
    const buffs = { ...emptyBattleBuffs(), card: 100, attack: 50, npGain: 50 };
    const enemies = [50000, 70000, 100000].map((hp) => ({ ...newBattleEnemy(), className: "berserker", attribute: "sky", hp, npRate: 80 }));
    expect([900, 1000, 1099].map((r) => calculateFgoNp(setup, enemies[0], buffs, r).damage)).toEqual([115214, 128016, 140689]);
    const hits = enemies.map((enemy) => calculateFgoNp(setup, enemy, buffs, 900));
    expect(hits.map((result) => result.refund)).toEqual([14.8, 14.06, 12.58]); expect(hits.map((result) => result.overkillHits)).toEqual([4, 3, 1]);
    const result = simulateFgoThreeTurns(setup, [{ ...turn(), enemies, buffs }, { ...turn(), charge: 50 }, turn()], 100);
    expect(result.turns[1]).toMatchObject({ gaugeBefore: 91.44, fired: false });
  });
  it("uses actual level growth rather than linear interpolation", () => {
    const setup = battleFixture(); setup.data.servant.atkGrowth = [100, 177, 211]; setup.level = 2; setup.fou = 1000; setup.data.equip = { id: 1, name: "CE", atkGrowth: [20, 51] }; setup.ceLevel = 2;
    expect(fgoBattleAttack(setup)).toBe(1228); setup.level = 4; expect(() => fgoBattleAttack(setup)).toThrow(/성장표/);
  });
  it("applies class and attribute relations and rejects unsupported classes", () => {
    expect(fgoClassAffinity("saber", "lancer")).toBe(2); expect(fgoClassAffinity("berserker", "foreigner")).toBe(0.5); expect(fgoClassAffinity("foreigner", "foreigner")).toBe(2); expect(fgoClassAffinity("pretender", "saber")).toBe(1.5);
    expect(fgoAttributeAffinity("earth", "human")).toBe(1.1); expect(fgoAttributeAffinity("star", "beast")).toBe(1.1); expect(fgoAttributeAffinity("human", "star")).toBe(1);
    expect(() => fgoClassAffinity("unknown", "saber")).toThrow(/클래스/);
  });
  it("applies positive-gain 99% correction, caps and full-gauge NP consumption", () => {
    expect(addFgoGauge(49, 50, 1)).toBe(100); expect(addFgoGauge(98.99, 0, 1)).toBe(98.99); expect(addFgoGauge(198, 1, 2)).toBe(199);
    expect(addFgoGauge(0, 500, 1)).toBe(100); expect(addFgoGauge(0, 500, 4)).toBe(200); expect(addFgoGauge(0, 500, 5)).toBe(300);
    const setup = battleFixture(); setup.npLevel = 2;
    const result = simulateFgoThreeTurns(setup, [turn(), { ...turn(), charge: 50 }, { ...turn(), charge: 100 }], 150);
    expect(result.turns[0].gaugeAfter).toBe(0); expect(result.turns[1]).toMatchObject({ fired: false, reason: "NP 부족" }); expect(result.ready).toBe(false);
  });
  it("requires every enemy to die, stops after failed waves, and respects ST selection", () => {
    const setup = battleFixture(); const turns = [turn(), { ...turn(), charge: 100 }, { ...turn(), charge: 100 }];
    expect(simulateFgoThreeTurns(setup, turns, 100).ready).toBe(true);
    setup.data.servant.noblePhantasms[0].target = "single"; turns[0].enemies.push({ ...newBattleEnemy(), hp: 1 }); turns[0].target = 1;
    const result = simulateFgoThreeTurns(setup, turns, 100); expect(result.ready).toBe(false); expect(result.turns[0].enemies[0].damage).toBe(0); expect(result.turns[0].enemies[1].killed).toBe(true); expect(result.turns[1].reason).toContain("이전 웨이브");
  });
  it("never refunds nonexistent HP-zero targets and treats exact lethal equality conservatively", () => {
    const setup = battleFixture(); const np = setup.data.servant.noblePhantasms[0]; np.card = "arts";
    expect(calculateFgoNp(setup, { ...newBattleEnemy(), hp: 0 }, emptyBattleBuffs()).refund).toBe(0);
    const damage = calculateFgoNp(setup, { ...newBattleEnemy(), hp: 1 }, emptyBattleBuffs()).damage;
    expect(calculateFgoNp(setup, { ...newBattleEnemy(), hp: damage }, emptyBattleBuffs()).overkillHits).toBe(0);
    np.supported = false; expect(() => calculateFgoNp(setup, newBattleEnemy(), emptyBattleBuffs())).toThrow(/특수/);
  });
  it("breaks only the current bar, preserves overkill refund, and blocks wave progression", () => {
    const setup = battleFixture(); setup.data.servant.noblePhantasms[0].card = "arts";
    const enemy = { ...newBattleEnemy(), hp: 1, breakBars: [5000, 9000] };
    const ordinary = calculateFgoNp(setup, { ...enemy, breakBars: [] }, emptyBattleBuffs());
    const result = calculateFgoNp(setup, enemy, emptyBattleBuffs());
    expect(result).toMatchObject({ killed: false, breakTriggered: true, remainingHp: 0, nextBarHp: 5000, remainingBars: 2, clearChance: 0, refund: ordinary.refund, overkillHits: ordinary.overkillHits });
    expect(enemy.breakBars).toEqual([5000, 9000]);
    expect(calculateFgoNp(setup, { ...enemy, hp: 0 }, emptyBattleBuffs())).toMatchObject({ killed: false, refund: 0, nextBarHp: 5000 });
    const simulation = simulateFgoThreeTurns(setup, [{ ...turn(), enemies: [enemy] }, { ...turn(), charge: 100 }, { ...turn(), charge: 100 }], 100);
    expect(simulation.ready).toBe(false); expect(simulation.turns[0].reason).toContain("브레이크"); expect(simulation.turns[1].fired).toBe(false);
    expect(() => calculateFgoNp(setup, { ...enemy, breakBars: [0] }, emptyBattleBuffs())).toThrow(/브레이크 후 HP/);
    expect(() => calculateFgoNp(setup, { ...enemy, hp: 0, breakBars: [0] }, emptyBattleBuffs())).toThrow(/브레이크 후 HP/);
  });
  it("never treats a zero-HP untargeted enemy with a remaining break bar as defeated", () => {
    const setup = battleFixture(); setup.data.servant.noblePhantasms[0].target = "single";
    const turns = Array.from({ length: 3 }, () => ({ ...turn(), charge: 100, target: 1, enemies: [{ ...newBattleEnemy(), hp: 0, breakBars: [5000] }, { ...newBattleEnemy(), hp: 1 }] }));
    const result = simulateFgoThreeTurns(setup, turns, 100);
    expect(result.ready).toBe(false);
    expect(result.turns[0].enemies[0]).toMatchObject({ killed: false, remainingBars: 1, nextBarHp: 5000, clearChance: 0, refund: 0 });
    expect(result.turns[0].cleared).toBe(false);
    expect(result.turns[1].fired).toBe(false);
  });
  it("keeps trait NP correction multiplicative and applies defense piercing separately", () => {
    const setup = battleFixture(); const np = setup.data.servant.noblePhantasms[0];
    np.specialDamage = { trait: 2019, multipliers: Array.from({ length: 5 }, () => Array(5).fill(1.5)) };
    const enemy = { ...newBattleEnemy(), hp: 999999 };
    expect(calculateFgoNp(setup, enemy, emptyBattleBuffs()).damage).toBe(10350);
    expect(calculateFgoNp(setup, { ...enemy, conditionalNp: true }, emptyBattleBuffs()).damage).toBe(15525);
    expect(calculateFgoNp(setup, { ...enemy, conditionalNp: true }, { ...emptyBattleBuffs(), power: 50 }).damage).toBe(23287);
    np.ignoresDefense = true;
    expect(calculateFgoNp(setup, enemy, { ...emptyBattleBuffs(), defense: 100 }).damage).toBe(10350);
  });
  it("calculates source rates with deathrate, net resistance, immunity and unknown inputs", () => {
    const setup = battleFixture(); setup.data.servant.noblePhantasms[0].instantDeath = { timing: "after", rates: Array.from({ length: 5 }, (_, oc) => Array(5).fill(50 + oc * 25)), ignoresDeathRate: false };
    const enemy = { ...newBattleEnemy(), deathRate: 80, deathResist: 20 };
    expect(fgoInstantDeathChance(setup, enemy, { ...emptyBattleBuffs(), deathSuccess: 50 })).toBe(52);
    expect(fgoInstantDeathChance(setup, { ...enemy, deathRate: 0.1 }, emptyBattleBuffs())).toBe(0);
    expect(fgoInstantDeathChance(setup, { ...enemy, deathRate: null }, emptyBattleBuffs())).toBeNull();
    expect(fgoInstantDeathChance(setup, { ...enemy, deathRate: null, deathImmune: true }, { ...emptyBattleBuffs(), deathSuccess: 1000 })).toBe(0);
    setup.overcharge = 5;
    expect(fgoInstantDeathChance(setup, { ...enemy, deathResist: 0 }, emptyBattleBuffs())).toBe(100);
    setup.data.servant.noblePhantasms[0].instantDeath!.ignoresDeathRate = true;
    expect(fgoInstantDeathChance(setup, { ...enemy, deathRate: null, deathResist: 0 }, emptyBattleBuffs())).toBe(100);
  });
  it("removes hits on guaranteed before-damage death but preserves after-damage refund", () => {
    const setup = battleFixture(); const np = setup.data.servant.noblePhantasms[0]; np.card = "arts";
    np.instantDeath = { timing: "before", rates: Array.from({ length: 5 }, () => Array(5).fill(100)), ignoresDeathRate: false };
    const enemy = { ...newBattleEnemy(), hp: 999999, deathRate: 100 };
    expect(calculateFgoNp(setup, enemy, emptyBattleBuffs())).toMatchObject({ damage: 0, killed: true, refund: 0, hits: [], instantDeathChance: 100 });
    expect(calculateFgoNp(setup, { ...enemy, breakBars: [42] }, emptyBattleBuffs())).toMatchObject({ killed: false, breakTriggered: true, nextBarHp: 42 });
    np.instantDeath.timing = "after";
    expect(calculateFgoNp(setup, enemy, emptyBattleBuffs())).toMatchObject({ killed: true, refund: 2.58, instantDeathChance: 100 });
  });
  it("never counts a possible death as guaranteed and budgets uncertain pre-damage refund at zero", () => {
    const setup = battleFixture(); const np = setup.data.servant.noblePhantasms[0]; np.card = "arts";
    np.instantDeath = { timing: "before", rates: Array.from({ length: 5 }, () => Array(5).fill(50)), ignoresDeathRate: false };
    const enemy = { ...newBattleEnemy(), hp: 999999, deathRate: 100 };
    expect(calculateFgoNp(setup, enemy, emptyBattleBuffs())).toMatchObject({ killed: false, refund: 0, refundMax: 2.58, clearChance: 50 });
    expect(calculateFgoNp(setup, { ...enemy, deathRate: null }, emptyBattleBuffs())).toMatchObject({ killed: false, refund: 0, instantDeathChance: null, clearChance: null });
    const first = { ...turn(), enemies: [{ ...enemy, hp: 1 }] };
    const result = simulateFgoThreeTurns(setup, [first, turn(), turn()], 100);
    expect(result.turns[0]).toMatchObject({ cleared: true, gaugeAfter: 0, refund: 0 }); expect(result.ready).toBe(false);
    np.instantDeath.timing = "after";
    const uncertain = simulateFgoThreeTurns(setup, [{ ...turn(), enemies: [enemy] }], 100);
    expect(uncertain.turns[0].cleared).toBe(false); expect(uncertain.turns[0].reason).toContain("즉사");
  });
});
