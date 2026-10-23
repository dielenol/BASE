import { FGO_BATTLE_ATTRIBUTES, FGO_BATTLE_CLASSES, type FgoBattleBuffs, type FgoBattleEnemy, type FgoBattleEnemyResult, type FgoBattleSetup, type FgoBattleTurn, type FgoBattleTurnResult } from "./battle-types";

// Atlas NiceClassRelation.json, ordinary classes. Special Beast / Grand relations are unsupported.
const relations: Record<string, number[]> = {"saber":[1.0,0.5,2.0,1.0,1.0,1.0,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"archer":[2.0,1.0,0.5,1.0,1.0,1.0,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"lancer":[0.5,2.0,1.0,1.0,1.0,1.0,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"rider":[1.0,1.0,1.0,1.0,2.0,0.5,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"caster":[1.0,1.0,1.0,0.5,1.0,2.0,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"assassin":[1.0,1.0,1.0,2.0,0.5,1.0,2.0,0.5,1.0,1.0,1.0,1.0,1.0,1.0],"berserker":[1.5,1.5,1.5,1.5,1.5,1.5,1.5,1.5,1.5,1.5,1.5,0.5,1.5,1.0],"ruler":[1.0,1.0,1.0,1.0,1.0,1.0,2.0,1.0,0.5,2.0,1.0,1.0,1.0,1.0],"avenger":[1.0,1.0,1.0,1.0,1.0,1.0,2.0,2.0,1.0,0.5,1.0,1.0,1.0,1.0],"moonCancer":[1.0,1.0,1.0,1.0,1.0,1.0,2.0,0.5,2.0,1.0,1.0,1.0,1.0,1.0],"alterEgo":[0.5,0.5,0.5,1.5,1.5,1.5,2.0,1.0,1.0,1.0,1.0,2.0,0.5,1.0],"foreigner":[1.0,1.0,1.0,1.0,1.0,1.0,2.0,1.0,1.0,1.0,0.5,2.0,2.0,1.0],"pretender":[1.5,1.5,1.5,0.5,0.5,0.5,2.0,1.0,1.0,1.0,2.0,0.5,1.0,1.0],"shielder":[1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0]};
const f = Math.fround;
const multiply = (...values: number[]) => values.reduce((result, value) => f(result * f(value)), f(1));
const rawBuff = (percent: number) => f((1000 + percent * 10) / 1000);
const netBuff = (up: number, resist = 0) => Math.max(0, f(f(f(1) + rawBuff(up)) - rawBuff(resist)));
const classAtk: Record<string, number> = { archer: 0.95, lancer: 1.05, caster: 0.9, assassin: 0.9, berserker: 1.1, ruler: 1.1, avenger: 1.1 };
const enemyNpRates: Record<string, number> = { caster: 120, rider: 110, assassin: 90, berserker: 80 };
export const defaultEnemyNpRate = (className: string) => enemyNpRates[className] ?? 100;
export function fgoClassAffinity(attacker: string, defender: string) {
  const index = FGO_BATTLE_CLASSES.indexOf(defender as (typeof FGO_BATTLE_CLASSES)[number]);
  if (!relations[attacker] || index < 0) throw new Error("지원하지 않는 클래스입니다. 비스트·그랜드·특수 상성은 계산할 수 없습니다.");
  return relations[attacker][index];
}
export function fgoAttributeAffinity(attacker: string, defender: string): number {
  if (!FGO_BATTLE_ATTRIBUTES.includes(attacker as (typeof FGO_BATTLE_ATTRIBUTES)[number]) || !FGO_BATTLE_ATTRIBUTES.includes(defender as (typeof FGO_BATTLE_ATTRIBUTES)[number])) throw new Error("천지인성수 속성을 확인하세요.");
  if ((attacker === "star" && defender === "beast") || (attacker === "beast" && defender === "star")) return 1.1;
  const cycle = ["human", "sky", "earth"];
  if (!cycle.includes(attacker) || !cycle.includes(defender) || attacker === defender) return 1;
  return cycle[(cycle.indexOf(attacker) + 1) % 3] === defender ? 1.1 : 0.9;
}
function selectedNp(setup: FgoBattleSetup) {
  const np = setup.data.servant.noblePhantasms.find((row) => row.id === setup.npId);
  if (!np?.supported) throw new Error("선택한 보구는 지원하지 않는 특수 피해식입니다.");
  if (!Number.isInteger(setup.npLevel) || setup.npLevel < 1 || setup.npLevel > 5 || !Number.isInteger(setup.overcharge) || setup.overcharge < 1 || setup.overcharge > 5) throw new Error("보구 레벨·오버차지는 1~5입니다.");
  return np;
}
export function fgoBattleAttack(setup: FgoBattleSetup) {
  const servant = setup.data.servant.atkGrowth[setup.level - 1];
  const ce = setup.data.equip ? setup.data.equip.atkGrowth[setup.ceLevel - 1] : 0;
  if (!Number.isInteger(setup.level) || !Number.isInteger(setup.ceLevel) || servant === undefined || ce === undefined) throw new Error("실제 ATK 성장표 범위의 레벨을 선택하세요.");
  return servant + setup.fou + ce + setup.attackBonus;
}
export function calculateFgoNp(setup: FgoBattleSetup, enemy: FgoBattleEnemy, buffs: FgoBattleBuffs, random = 1000): FgoBattleEnemyResult {
  const np = selectedNp(setup);
  if (!Number.isInteger(random) || random < 900 || random > 1099) throw new Error("피해 난수는 900~1099입니다.");
  if (!Number.isFinite(enemy.hp) || enemy.hp <= 0) return { name: enemy.name, damage: 0, remainingHp: 0, killed: true, refund: 0, hits: [], overkillHits: 0 };
  const multiplier = np.multipliers[setup.overcharge - 1][setup.npLevel - 1];
  const damage = Math.floor(Math.max(0, f(multiply(fgoBattleAttack(setup), multiplier, multiply(({ arts: 1, buster: 1.5, quick: 0.8 })[np.card], netBuff(buffs.card, buffs.cardResist)), classAtk[setup.data.servant.className] ?? 1, fgoClassAffinity(setup.data.servant.className, enemy.className), fgoAttributeAffinity(setup.data.servant.attribute, enemy.attribute), random / 1000, 0.23, netBuff(buffs.attack, buffs.defense), Math.max(0.001, f(f(f(1) + f(buffs.power / 100)) + f(buffs.npDamage / 100)))) + buffs.flatDamage)));
  const totalWeight = np.distribution.reduce((sum, value) => sum + value, 0);
  let assigned = 0;
  const hits = np.distribution.map((weight, index) => { const hit = index === np.distribution.length - 1 ? damage - assigned : Math.floor(damage * weight / totalWeight); assigned += hit; return hit; });
  const baseRefund = Math.floor(multiply(np.npGain[setup.npLevel - 1], enemy.npRate / 100, multiply(({ arts: 3, quick: 1, buster: 0 })[np.card], netBuff(buffs.card, buffs.cardResist)), rawBuff(buffs.npGain)));
  let running = 0; let refundUnits = 0; let overkillHits = 0;
  for (const hit of hits) {
    running += hit;
    // Chaldea uses >. Exact HP equality is conservatively not overkill.
    const overkill = running > enemy.hp;
    if (overkill) overkillHits += 1;
    refundUnits += overkill ? Math.floor(f(baseRefund * f(1.5))) : baseRefund;
  }
  return { name: enemy.name, damage, remainingHp: Math.max(0, enemy.hp - damage), killed: damage >= enemy.hp, refund: refundUnits / 100, hits, overkillHits };
}
export function addFgoGauge(gauge: number, charge: number, npLevel: number): number {
  const cap = npLevel === 1 ? 10000 : npLevel === 5 ? 30000 : 20000;
  let units = Math.min(cap, Math.max(0, Math.round(gauge * 100)) + Math.round(charge * 100));
  if (charge > 0 && units >= 9900) units = Math.max(units, 10000);
  return units / 100;
}
export function simulateFgoThreeTurns(setup: FgoBattleSetup, turns: FgoBattleTurn[], initialGauge: number, random = 900): { ready: boolean; turns: FgoBattleTurnResult[] } {
  const np = selectedNp(setup);
  let gauge = addFgoGauge(0, initialGauge, setup.npLevel);
  let blocked = false;
  const results = turns.map((turn, index) => {
    gauge = addFgoGauge(gauge, turn.charge, setup.npLevel);
    const gaugeBefore = gauge;
    const fired = !blocked && gauge >= 100 && turn.enemies.length > 0 && turn.enemies.length <= 3;
    const reason = blocked ? "이전 웨이브를 클리어하지 못했습니다." : gauge < 100 ? "NP 부족" : turn.enemies.length < 1 || turn.enemies.length > 3 ? "웨이브는 적 1~3명만 지원합니다." : "";
    const enemies = fired ? turn.enemies.map((enemy, enemyIndex) => np.target === "all" || enemyIndex === turn.target ? calculateFgoNp(setup, enemy, turn.buffs, random) : { name: enemy.name, damage: 0, remainingHp: enemy.hp, killed: enemy.hp <= 0, refund: 0, hits: [], overkillHits: 0 }) : [];
    const refund = enemies.reduce((sum, enemy) => sum + Math.round(enemy.refund * 100), 0) / 100;
    if (fired) {
      gauge = 0; // NP consumes the entire gauge, including excess over 100%.
      // Each hit grants gauge independently; apply the 99% rule at every gain.
      for (const result of enemies) {
        const enemy = turn.enemies[enemies.indexOf(result)];
        let dealt = 0;
        for (const hit of result.hits) {
          dealt += hit;
          const normal = Math.floor(multiply(np.npGain[setup.npLevel - 1], enemy.npRate / 100, multiply(({ arts: 3, quick: 1, buster: 0 })[np.card], netBuff(turn.buffs.card, turn.buffs.cardResist)), rawBuff(turn.buffs.npGain)));
          gauge = addFgoGauge(gauge, (dealt > enemy.hp ? Math.floor(f(normal * f(1.5))) : normal) / 100, setup.npLevel);
        }
      }
      gauge = addFgoGauge(gauge, turn.afterCharge, setup.npLevel);
    }
    const cleared = fired && enemies.every((enemy) => enemy.killed);
    blocked = !cleared;
    return { turn: index + 1, gaugeBefore, gaugeAfter: gauge, fired, cleared, refund, enemies, reason };
  });
  return { ready: turns.length === 3 && results.every((turn) => turn.cleared), turns: results };
}
