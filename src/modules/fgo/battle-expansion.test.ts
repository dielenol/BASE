import { describe, expect, it } from "vitest";
import { normalizeFgoBattle } from "./battle-data";
import { addFgoGauge, calculateFgoCommandCard, calculateFgoNp, fgoClassAffinity, simulateFgoThreeTurns } from "./battle-engine";
import { battleFunctionSchema, normalizeBattleEffect, scheduledBattleEffects } from "./battle-effects";
import { createFgoBattleDraft, fgoBattleDraftSchema } from "./battle-draft";
import { emptyBattleBuffs, newBattleEnemy, type FgoBattleEffect, type FgoBattleSetup, type FgoBattleTurn } from "./battle-types";

const five = (Value: number, extra = {}) => Array.from({ length: 5 }, () => ({ Value, Rate: 1000, ...extra }));
const rows = (Value: number, extra = {}) => Object.fromEntries(["svals", "svals2", "svals3", "svals4", "svals5"].map((key) => [key, five(Value, extra)]));
function raw() {
  return { id: 100100, name: "검증", type: "normal", className: "saber", attribute: "earth", atkGrowth: [10000], cards: ["1", "1", "2", "2", "3"], hitsDistribution: { "1": [100], "2": [100], "3": [100], "4": [100] }, noblePhantasms: [{ id: 1, name: "검증 보구", card: "1", npDistribution: [100], npGain: { np: [100, 100, 100, 100, 100], arts: [100, 100, 100, 100, 100], buster: [100, 100, 100, 100, 100], quick: [100, 100, 100, 100, 100], extra: [100, 100, 100, 100, 100] }, functions: [{ funcType: "damageNp", funcTargetType: "enemyAll", ...rows(3000) }] }] };
}
function setup(): FgoBattleSetup { return { data: normalizeFgoBattle("JP", raw()), npId: 1, level: 1, npLevel: 1, ceLevel: 1, fou: 0, attackBonus: 0, overcharge: 1 }; }
function turn(hp = 1): FgoBattleTurn { return { enemies: [{ ...newBattleEnemy(), hp }], charge: 0, afterCharge: 0, buffs: emptyBattleBuffs(), target: 0 }; }
function effect(kind: FgoBattleEffect["kind"], value: number, timing?: "before" | "after", duration = -1): FgoBattleEffect { return { id: `${kind}:${value}`, label: kind, kind, target: "self", values: Array.from({ length: timing ? 5 : 1 }, () => Array(5).fill(value)), turns: Array.from({ length: timing ? 5 : 1 }, () => Array(5).fill(duration)), ...(timing ? { timing } : {}) }; }

describe("FGO bounded automatic effects and command plans", () => {
  it("imports unconditional scalar effects while leaving chance, traits, finite counts and scripts unapplied", () => {
    const source = { funcType: "addStateShort", funcTargetType: "self", buffs: [{ type: "upCommandall", ckSelfIndv: [{ id: 4001 }], tvals: [{ id: 5000 }, { id: 4001 }] }], svals: [{ Rate: 1000, Turn: 3, Count: -1, Value: 500 }] };
    expect(normalizeBattleEffect(battleFunctionSchema.parse(source), "arts")).toMatchObject({ kind: "card", card: "arts", values: [[50]], turns: [[3]] });
    for (const changed of [
      { ...source, svals: [{ Rate: 800, Turn: 3, Count: -1, Value: 500 }] },
      { ...source, svals: [{ Rate: 1000, Turn: 3, Count: 1, Value: 500 }] },
      { ...source, functvals: [{ id: 2019 }] },
      { ...source, script: { CheckHp: 50 } },
      { ...source, buffs: [{ type: "upDamage", ckOpIndv: [{ id: 2019 }] }] },
      { ...source, buffs: [{ type: "upAtk", script: { OnField: 1 } }] },
    ]) expect(normalizeBattleEffect(battleFunctionSchema.parse(changed), "conditional")).toBeNull();
  });
  it("requires explicit automatic mode, imports skill versions and CE normal/MLB values separately", () => {
    const source = { ...raw(), classPassive: [{ id: 8, name: "공격 패시브", functions: [{ funcType: "addStateShort", funcTargetType: "self", buffs: [{ type: "upAtk" }], svals: [{ Rate: 1000, Turn: -1, Count: -1, Value: 200 }] }] }] };
    const data = normalizeFgoBattle("JP", source, { id: 10, name: "시작 NP", type: "servantEquip", atkGrowth: [0], skills: [0, 4].map((condLimitCount) => ({ id: 20 + condLimitCount, name: "CE", condLimitCount, functions: [{ funcType: "gainNp", funcTargetType: "self", svals: [{ Value: condLimitCount ? 10000 : 8000, Rate: 1000 }] }] })) });
    const base = { ...setup(), data };
    expect(calculateFgoNp(base, turn().enemies[0], emptyBattleBuffs()).damage).toBe(6900);
    expect(calculateFgoNp({ ...base, automaticEffects: true }, turn().enemies[0], emptyBattleBuffs()).damage).toBe(8280);
    expect(simulateFgoThreeTurns({ ...base, automaticEffects: true }, [turn()], 0).turns[0].fired).toBe(false);
    const mlb = simulateFgoThreeTurns({ ...base, automaticEffects: true, ceLimit: 4 }, [turn()], 0).turns[0];
    expect(mlb.gaugeBefore).toBe(100); expect(mlb.fired).toBe(true);
  });
  it("runs NP pre-damage buffs and post-damage charge in source order", () => {
    const value = setup(); value.automaticEffects = true;
    value.data.servant.noblePhantasms[0].effects = [effect("npDamage", 50, "before", 1), effect("charge", 20, "after")];
    value.data.servant.noblePhantasms[0].npGain.fill(0);
    const result = simulateFgoThreeTurns(value, [turn()], 100, 1000).turns[0];
    expect(result.enemies[0].damage).toBe(10350); expect(result.gaugeAfter).toBe(20);
    expect(calculateFgoNp(value, turn().enemies[0], emptyBattleBuffs()).damage).toBe(10350);
  });
  it("expires timed skills and pauses the remaining duration while the attacker is in reserve", () => {
    const value = setup(); value.automaticEffects = true;
    value.skillUses = [{ skillId: 7, level: 1, turn: 1 }];
    value.data.servant.skills = [{ id: 7, name: "공격", source: "skill", slot: 1, levels: 1, cooldown: [7], effects: [effect("attack", 50, undefined, 2)], warnings: [] }];
    const ordinary = simulateFgoThreeTurns(value, [turn(), { ...turn(), charge: 100 }, { ...turn(), charge: 100 }], 100, 1000);
    expect(ordinary.turns.map((t) => t.enemies[0].damage)).toEqual([10350, 10350, 6900]);
    const replacement = setup(); replacement.data.servant.name = "교체"; replacement.data.servant.atkGrowth = [20000];
    const swapped = simulateFgoThreeTurns(value, [{ ...turn(), afterCharge: 100 }, { ...turn(), attacker: 1 }, turn()], 100, 1000, [{ setup: replacement, initialGauge: 100 }]);
    expect(swapped.ready).toBe(true); expect(swapped.turns.map((t) => t.enemies[0].damage)).toEqual([10350, 13800, 10350]);
    expect(swapped.turns.map((t) => t.gaugeBefore)).toEqual([100, 100, 100]);
    expect(swapped.turns[1].attackerName).toBe("교체");
    expect(() => simulateFgoThreeTurns(value, [{ ...turn(), attacker: 1 }], 100, 1000, [{ setup: replacement, initialGauge: 100 }])).toThrow(/대기 중/);
  });
  it("does not let changing strengthened versions bypass the same skill-slot cooldown", () => {
    const value = setup(); value.automaticEffects = true;
    value.data.servant.skills = [7, 8].map((id) => ({ id, name: "버전", source: "skill" as const, slot: 1, levels: 1, cooldown: [7], effects: [effect("attack", 20, undefined, 3)], warnings: [] }));
    value.skillUses = [{ skillId: 7, level: 1, turn: 1 }, { skillId: 8, level: 1, turn: 2 }];
    expect(() => scheduledBattleEffects(value, 2)).toThrow(/재사용/);
  });
  it("refuses an NP that could only reach 100% after card selection", () => {
    const value = setup();
    const plan = { ...turn(100000), actions: [{ kind: "arts" as const, target: 0, critical: false }, { kind: "arts" as const, target: 0, critical: false }, { kind: "np" as const, target: 0, critical: false }] };
    const result = simulateFgoThreeTurns(value, [plan], 80).turns[0];
    expect(result.fired).toBe(false); expect(result.reason).toContain("카드 선택 시 100%");
    value.npLevel = 2;
    expect(addFgoGauge(addFgoGauge(98.5, 0.5, 2), 0.5, 2)).toBe(100.5);
  });
  it("separates Arts first-card NP gain from Buster NP, and supports critical normal-card gain", () => {
    const value = setup();
    const enemy = { ...newBattleEnemy(), hp: 100000 };
    expect(calculateFgoCommandCard(value, enemy, emptyBattleBuffs(), "buster", 2, "arts").refund).toBe(1);
    value.data.servant.noblePhantasms[0].card = "buster";
    expect(calculateFgoNp(value, enemy, emptyBattleBuffs()).refund).toBe(0);
    const critical = calculateFgoCommandCard(value, enemy, emptyBattleBuffs(), "arts", 2, "buster", true);
    expect(critical.damage).toBe(7820); expect(critical.refund).toBe(9);
  });
  it("applies alive-target bugged overkill to normal cards and preserves strict equality", () => {
    const value = setup(); value.data.servant.atkGrowth = [0];
    const enemy = { ...newBattleEnemy(), hp: 600 };
    const hit = calculateFgoCommandCard(value, enemy, { ...emptyBattleBuffs(), flatDamage: 250 }, "arts", 2, "quick", false, "none", 1000, 400);
    expect(hit.remainingHp).toBe(350); expect(hit.overkillHits).toBe(1); expect(hit.refund).toBe(6.75);
    expect(calculateFgoCommandCard(value, enemy, { ...emptyBattleBuffs(), flatDamage: 200 }, "arts", 2, "quick", false, "none", 1000, 400).overkillHits).toBe(0);
    expect(calculateFgoNp(value, enemy, { ...emptyBattleBuffs(), flatDamage: 250 }).overkillHits).toBe(0);
  });
  it("checks guts after NP and after a continuous normal-card combo, while break stays on its bar", () => {
    const value = setup();
    const plan = turn(); plan.actions = [{ kind: "np", target: 0, critical: false }, { kind: "arts", target: 0, critical: false }, { kind: "buster", target: 0, critical: true }];
    plan.enemies[0].guts = [100];
    const cleared = simulateFgoThreeTurns(value, [plan], 100).turns[0];
    expect(cleared.cleared).toBe(true); expect(cleared.enemies[0].gutsTriggered).toBe(true); expect(cleared.actions?.map((action) => action.kind)).toEqual(["np", "arts", "buster", "extra"]);
    plan.enemies[0].guts = [100, 100];
    const twice = simulateFgoThreeTurns(value, [plan], 100).turns[0];
    expect(twice.cleared).toBe(false); expect(twice.enemies[0].remainingHp).toBe(100);
    plan.enemies[0].breakBars = [50000];
    const broken = simulateFgoThreeTurns(value, [plan], 100).turns[0];
    expect(broken.cleared).toBe(false); expect(broken.enemies[0].nextBarHp).toBe(50000); expect(broken.enemies[0].remainingHp).toBe(0); expect(broken.enemies[0].gutsTriggered).toBeFalsy();
  });
  it("does not report a death-roll clear chance through a known guts revival", () => {
    const value = setup();
    value.data.servant.noblePhantasms[0].instantDeath = { timing: "after", rates: Array.from({ length: 5 }, () => Array(5).fill(50)), ignoresDeathRate: true };
    const enemy = { ...newBattleEnemy(), hp: 100000, guts: [1000] };
    const result = calculateFgoNp(value, enemy, emptyBattleBuffs());
    expect(result.instantDeathChance).toBe(50); expect(result.clearChance).toBe(0); expect(result.killed).toBe(false);
  });
  it("keeps Mighty Extra at 2x and color Extra at 3.5x with no Buster-chain flat on Extra", () => {
    const value = setup(), enemy = { ...newBattleEnemy(), hp: 100000 };
    expect(calculateFgoCommandCard(value, enemy, emptyBattleBuffs(), "extra", 4, "quick", false, "mighty").damage).toBe(6900);
    expect(calculateFgoCommandCard(value, enemy, emptyBattleBuffs(), "extra", 4, "buster", false, "color").damage).toBe(12075);
  });
  it("rejects impossible deck counts and target changes within one attacker's normal-card combo", () => {
    const value = setup(), plan = turn(100000);
    plan.actions = [1, 2].map(() => ({ kind: "quick", target: 0, critical: false }));
    expect(() => simulateFgoThreeTurns(value, [plan], 100)).toThrow(/덱 장수/);
    plan.enemies.push({ ...newBattleEnemy(), hp: 100000 });
    plan.actions = [{ kind: "arts", target: 0, critical: false }, { kind: "buster", target: 1, critical: false }];
    expect(() => simulateFgoThreeTurns(value, [plan], 100)).toThrow(/대상을 바꿀/);
  });
  it("can plan ordinary cards for a servant whose support/special NP is not executable", () => {
    const value = setup(); value.data.servant.noblePhantasms[0].supported = false;
    const normal = { ...turn(), actions: [{ kind: "arts" as const, target: 0, critical: false }] };
    expect(simulateFgoThreeTurns(value, [normal, normal, normal], 0).ready).toBe(true);
    expect(() => simulateFgoThreeTurns(value, [turn()], 100)).toThrow(/특수 피해식/);
  });
  it("keeps the automatically resolved target through the next normal cards after a single-target NP kill", () => {
    const value = setup(); value.data.servant.noblePhantasms[0].target = "single";
    const plan = turn(); plan.enemies.push({ ...newBattleEnemy(), hp: 1 });
    plan.actions = [{ kind: "np", target: 0, critical: false }, { kind: "arts", target: 0, critical: false }, { kind: "buster", target: 0, critical: false }];
    const result = simulateFgoThreeTurns(value, [plan], 100).turns[0];
    expect(result.cleared).toBe(true);
    expect(result.actions?.map((action) => action.target)).toEqual([0, 1, 1, 1]);
    expect(result.enemies.every((enemy) => enemy.killed)).toBe(true);
  });
  it("imports low/high HP scaling and refuses an unknown HP ratio", () => {
    for (const [funcType, expected] of [["damageNpHpratioLow", 10350], ["damageNpHpratioHigh", 8050]] as const) {
      const source = raw(); source.noblePhantasms[0].functions = [{ funcType, funcTargetType: "enemyAll", ...rows(3000, { Target: 2000 }) }];
      const value = { ...setup(), data: normalizeFgoBattle("JP", source) };
      expect(value.data.servant.noblePhantasms[0].supported).toBe(true);
      expect(() => calculateFgoNp(value, turn().enemies[0], emptyBattleBuffs())).toThrow(/HP 비율/);
      expect(calculateFgoNp({ ...value, hpPercent: 25 }, turn().enemies[0], emptyBattleBuffs()).damage).toBe(expected);
    }
  });
  it("uses explicit trait/state counts, source caps and compound AND/OR confirmations", () => {
    const source = raw();
    source.noblePhantasms[0].functions = [{ funcType: "damageNpIndividualSum", funcTargetType: "enemyAll", ...rows(3000, { Target: 1, TargetList: [2019, 2020], Value2: 1000, Correction: 500, ParamAddMaxCount: 2 }) }];
    const value = { ...setup(), data: normalizeFgoBattle("JP", source) };
    expect(value.data.servant.noblePhantasms[0].supported).toBe(true);
    expect(() => calculateFgoNp(value, turn().enemies[0], emptyBattleBuffs())).toThrow(/適用|적용 개수/);
    expect(calculateFgoNp(value, { ...turn().enemies[0], specialCount: 9 }, emptyBattleBuffs()).damage).toBe(13800);
    expect(calculateFgoNp(value, { ...turn().enemies[0], specialCount: 0 }, emptyBattleBuffs()).damage).toBe(6900);
    source.noblePhantasms[0].functions = [{ funcType: "damageNpAndOrCheckIndividuality", funcTargetType: "enemyAll", ...rows(3000, { Target: 1, Correction: 2000, AndOrCheckIndividualityList: [[2019, 2020], [2021]] }) }];
    value.data = normalizeFgoBattle("JP", source);
    expect(value.data.servant.noblePhantasms[0].specialDamage?.condition).toBe("#2019 + #2020 또는 #2021");
    expect(calculateFgoNp(value, { ...turn().enemies[0], conditionalNp: true }, emptyBattleBuffs()).damage).toBe(13800);
  });
  it("uses named special/Grand relations and an explicit checked affinity override", () => {
    expect(fgoClassAffinity("beast", "saber")).toBe(1.5); expect(fgoClassAffinity("saber", "beast")).toBe(0.5); expect(fgoClassAffinity("grandSaber", "lancer")).toBe(2);
    const value = setup();
    expect(calculateFgoNp(value, { ...turn().enemies[0], className: "beast", classAffinity: 2 }, emptyBattleBuffs()).damage).toBe(13800);
    value.data.servant.className = "unknown";
    expect(() => calculateFgoNp(value, { ...turn().enemies[0], classAffinity: 2 }, emptyBattleBuffs())).toThrow(/공격자 클래스/);
  });
  it("roundtrips additive settings and leaves old drafts in manual mode", () => {
    const draft = createFgoBattleDraft(100100);
    draft.turns[0].actions = [{ kind: "arts", target: 0, critical: true }];
    draft.turns[0].enemies[0].guts = [0]; draft.turns[0].enemies[0].specialCount = 2; draft.turns[0].enemies[0].classAffinity = 1.5;
    expect(fgoBattleDraftSchema.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    const old = { ...draft }; delete old.automaticEffects; delete old.ceLimit; delete old.skillUses;
    expect(fgoBattleDraftSchema.parse(old).automaticEffects).toBeUndefined();
  });
});
