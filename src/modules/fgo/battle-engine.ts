import { FGO_BATTLE_ATTRIBUTES, FGO_BATTLE_CLASSES, type FgoBattleCard, type FgoBattleEffect, type FgoBattleBuffs, type FgoBattleEnemy, type FgoBattleEnemyResult, type FgoBattleSetup, type FgoBattleTurn, type FgoBattleTurnResult } from "./battle-types";

import { FGO_CLASS_ATTACK_RATES, FGO_CLASS_RELATIONS } from "./battle-class-data";
import { battleEffectValue, mergeBattleEffects, scheduledBattleEffects } from "./battle-effects";

const f = Math.fround;
const multiply = (...values: number[]) => values.reduce((result, value) => f(result * f(value)), f(1));
const rawBuff = (percent: number) => f((1000 + percent * 10) / 1000);
const netBuff = (up: number, resist = 0) => Math.max(0, f(f(f(1) + rawBuff(up)) - rawBuff(resist)));
const classAttack = (className: string) => {
  const rate = FGO_CLASS_ATTACK_RATES[className];
  if (rate === undefined || !FGO_BATTLE_CLASSES.includes(className as (typeof FGO_BATTLE_CLASSES)[number])) throw new Error("Atlas에 없는 공격자 클래스 보정입니다.");
  return rate / 1000;
};
const enemyNpRates: Record<string, number> = { caster: 120, rider: 110, assassin: 90, berserker: 80 };
export const defaultEnemyNpRate = (className: string) => enemyNpRates[className] ?? 100;
export function fgoClassAffinity(attacker: string, defender: string) {
  const actor = FGO_BATTLE_CLASSES.indexOf(attacker as (typeof FGO_BATTLE_CLASSES)[number]);
  const target = FGO_BATTLE_CLASSES.indexOf(defender as (typeof FGO_BATTLE_CLASSES)[number]);
  const value = FGO_CLASS_RELATIONS[actor]?.[target];
  if (value === undefined || value < 0) throw new Error("Atlas에 없는 클래스 상성입니다. 확인한 상성 배율을 직접 입력하세요.");
  return value / 1000;
}
export function fgoAttributeAffinity(attacker: string, defender: string): number {
  if (!FGO_BATTLE_ATTRIBUTES.includes(attacker as (typeof FGO_BATTLE_ATTRIBUTES)[number]) || !FGO_BATTLE_ATTRIBUTES.includes(defender as (typeof FGO_BATTLE_ATTRIBUTES)[number])) throw new Error("천지인성수 속성을 확인하세요.");
  if ((attacker === "star" && defender === "beast") || (attacker === "beast" && defender === "star")) return 1.1;
  const cycle = ["human", "sky", "earth"];
  if (!cycle.includes(attacker) || !cycle.includes(defender) || attacker === defender) return 1;
  return cycle[(cycle.indexOf(attacker) + 1) % 3] === defender ? 1.1 : 0.9;
}
function selectedNp(setup: FgoBattleSetup, allowUnsupported = false) {
  const np = setup.data.servant.noblePhantasms.find((row) => row.id === setup.npId);
  if (!np || (!np.supported && !allowUnsupported)) throw new Error("선택한 보구는 지원하지 않는 특수 피해식입니다.");
  if (!Number.isInteger(setup.npLevel) || setup.npLevel < 1 || setup.npLevel > 5 || !Number.isInteger(setup.overcharge) || setup.overcharge < 1 || setup.overcharge > 5) throw new Error("보구 레벨·오버차지는 1~5입니다.");
  return np;
}
export function fgoBattleAttack(setup: FgoBattleSetup) {
  const servant = setup.data.servant.atkGrowth[setup.level - 1];
  const ce = setup.data.equip ? setup.data.equip.atkGrowth[setup.ceLevel - 1] : 0;
  if (!Number.isInteger(setup.level) || !Number.isInteger(setup.ceLevel) || servant === undefined || ce === undefined) throw new Error("실제 ATK 성장표 범위의 레벨을 선택하세요.");
  return servant + setup.fou + ce + setup.attackBonus;
}
export function fgoInstantDeathChance(setup: FgoBattleSetup, enemy: FgoBattleEnemy, buffs: FgoBattleBuffs): number | null {
  const effect = selectedNp(setup).instantDeath;
  if (!effect || enemy.deathImmune) return 0;
  const modifier = Math.max(0, 1 + ((buffs.deathSuccess ?? 0) - (enemy.deathResist ?? 0)) / 100);
  if (modifier === 0) return 0;
  if (!effect.ignoresDeathRate && (enemy.deathRate === undefined || enemy.deathRate === null)) return null;
  const rate = effect.rates[setup.overcharge - 1][setup.npLevel - 1];
  const deathRate = effect.ignoresDeathRate ? 100 : enemy.deathRate!;
  // Chaldea truncates the activation rate in per-mille units before rolling.
  return Math.min(100, Math.max(0, Math.floor(rate * 10 * deathRate / 100 * modifier) / 10));
}
function validateEnemyHp(enemy: FgoBattleEnemy) {
  if (!Number.isFinite(enemy.hp) || enemy.hp < 0) throw new Error("적 HP는 0 이상의 숫자여야 합니다.");
  if ((enemy.breakBars ?? []).some((hp) => !Number.isSafeInteger(hp) || hp <= 0)) throw new Error("브레이크 후 HP는 1 이상의 정수여야 합니다.");
  if ((enemy.guts ?? []).some((hp) => !Number.isSafeInteger(hp) || hp <= 0)) throw new Error("거츠 후 HP는 1 이상의 정수여야 합니다.");
  if (enemy.classAffinity !== undefined && (!Number.isFinite(enemy.classAffinity) || enemy.classAffinity < 0 || enemy.classAffinity > 10)) throw new Error("직접 확인한 클래스 상성은 0~10배입니다.");
}
function unattackedEnemy(enemy: FgoBattleEnemy): FgoBattleEnemyResult {
  validateEnemyHp(enemy);
  const remainingBars = enemy.breakBars?.length ?? 0;
  const killed = enemy.hp === 0 && remainingBars === 0;
  return { name: enemy.name, damage: 0, remainingHp: enemy.hp, killed, refund: 0, hits: [], overkillHits: 0, clearChance: killed ? 100 : 0, remainingBars, breakTriggered: enemy.hp === 0 && remainingBars > 0, nextBarHp: enemy.hp === 0 ? enemy.breakBars?.[0] : undefined };
}
export function calculateFgoNp(setup: FgoBattleSetup, enemy: FgoBattleEnemy, buffs: FgoBattleBuffs, random = 1000): FgoBattleEnemyResult {
  const originalNp = selectedNp(setup);
  const np = { ...originalNp, card: setup.npCard ?? originalNp.card };
  if (setup.automaticEffects) {
    const automatic = scheduledBattleEffects(setup, setup.turn ?? 1);
    const before = (np.effects ?? []).filter((effect) => effect.timing === "before").map((effect) => ({ effect, value: battleEffectValue(effect, setup) }));
    buffs = mergeBattleEffects(buffs, [...automatic, ...before], np.card);
  }
  if (!Number.isInteger(random) || random < 900 || random > 1099) throw new Error("피해 난수는 900~1099입니다.");
  const remainingBars = enemy.breakBars?.length ?? 0;
  validateEnemyHp(enemy);
  if (enemy.hp === 0) return unattackedEnemy(enemy);
  const instantDeathChance = fgoInstantDeathChance(setup, enemy, buffs);
  const deathBefore = np.instantDeath?.timing === "before";
  if (deathBefore && instantDeathChance === 100) return applyEnemyGuts(enemy, { name: enemy.name, damage: 0, remainingHp: 0, killed: remainingBars === 0, refund: 0, refundMax: 0, hits: [], overkillHits: 0, instantDeathChance, clearChance: remainingBars ? 0 : 100, breakTriggered: remainingBars > 0, remainingBars, nextBarHp: enemy.breakBars?.[0], refundHits: [] });
  let multiplier = np.multipliers[setup.overcharge - 1][setup.npLevel - 1];
  if (np.hpScaling) {
    if (setup.hpPercent === undefined || !Number.isFinite(setup.hpPercent) || setup.hpPercent < 0 || setup.hpPercent > 100) throw new Error("HP비례 보구는 공격자의 현재 HP 비율을 입력해야 합니다.");
    const ratio = np.hpScaling.direction === "low" ? 1 - setup.hpPercent / 100 : setup.hpPercent / 100;
    multiplier += Math.floor(ratio * np.hpScaling.additions[setup.overcharge - 1][setup.npLevel - 1] * 1000) / 1000;
  }
  let countMultiplier = 1;
  if (np.traitCount) {
    if (enemy.specialCount === undefined || !Number.isSafeInteger(enemy.specialCount) || enemy.specialCount < 0) throw new Error("특성·상태 합산 보구의 적용 개수를 확인해 입력하세요.");
    const count = np.traitCount.maxCount > 0 ? Math.min(enemy.specialCount, np.traitCount.maxCount) : enemy.specialCount;
    if (count > 0) countMultiplier = np.traitCount.bases[setup.overcharge - 1][setup.npLevel - 1] + count * np.traitCount.increments[setup.overcharge - 1][setup.npLevel - 1];
  }
  const specialMultiplier = enemy.conditionalNp && np.specialDamage ? np.specialDamage.multipliers[setup.overcharge - 1][setup.npLevel - 1] : 1;
  const damage = Math.floor(Math.max(0, f(multiply(fgoBattleAttack(setup), multiplier, multiply(({ arts: 1, buster: 1.5, quick: 0.8 })[np.card], netBuff(buffs.card, buffs.cardResist)), classAttack(setup.data.servant.className), enemy.classAffinity ?? fgoClassAffinity(setup.data.servant.className, enemy.className), fgoAttributeAffinity(setup.data.servant.attribute, enemy.attribute), random / 1000, 0.23, netBuff(buffs.attack, np.ignoresDefense ? 0 : buffs.defense), Math.max(0.001, f(f(f(1) + f(buffs.power / 100)) + f(buffs.npDamage / 100))), specialMultiplier * countMultiplier) + buffs.flatDamage)));
  const totalWeight = np.distribution.reduce((sum, value) => sum + value, 0);
  let assigned = 0;
  const hits = np.distribution.map((weight, index) => { const hit = index === np.distribution.length - 1 ? damage - assigned : Math.floor(damage * weight / totalWeight); assigned += hit; return hit; });
  const baseRefund = Math.floor(multiply(np.npGain[setup.npLevel - 1], enemy.npRate / 100, multiply(({ arts: 3, quick: 1, buster: 0 })[np.card], netBuff(buffs.card, buffs.cardResist)), rawBuff(buffs.npGain)));
  let running = 0; let refundUnits = 0; let overkillHits = 0; const refundHits: number[] = [];
  for (const hit of hits) {
    running += hit;
    // Chaldea uses >. Exact HP equality is conservatively not overkill.
    const overkill = running > enemy.hp;
    if (overkill) overkillHits += 1;
    const units = overkill ? Math.floor(f(baseRefund * f(1.5))) : baseRefund;
    refundUnits += units; refundHits.push(units / 100);
  }
  const guaranteedBarClear = damage >= enemy.hp || instantDeathChance === 100;
  const clearChance = remainingBars ? 0 : damage >= enemy.hp ? 100 : instantDeathChance;
  // Before-damage death removes all NP hits on success; never budget that branch's missing refund.
  const uncertainBeforeDeath = deathBefore && instantDeathChance !== 0;
  return applyEnemyGuts(enemy, { name: enemy.name, damage, remainingHp: guaranteedBarClear ? 0 : Math.max(0, enemy.hp - damage), killed: guaranteedBarClear && remainingBars === 0, refund: uncertainBeforeDeath ? 0 : refundUnits / 100, refundMax: refundUnits / 100, hits, overkillHits, instantDeathChance, clearChance, breakTriggered: guaranteedBarClear && remainingBars > 0, remainingBars, nextBarHp: guaranteedBarClear ? enemy.breakBars?.[0] : undefined, refundHits: uncertainBeforeDeath ? [] : refundHits });
}
export function addFgoGauge(gauge: number, charge: number, npLevel: number): number {
  const cap = npLevel === 1 ? 10000 : npLevel === 5 ? 30000 : 20000;
  let units = Math.min(cap, Math.max(0, Math.round(gauge * 100)) + Math.round(charge * 100));
  if (charge > 0 && units >= 9900) units = Math.max(units, 10000);
  return units / 100;
}

function applyEnemyGuts(enemy: FgoBattleEnemy, result: FgoBattleEnemyResult): FgoBattleEnemyResult {
  if (result.remainingBars || !enemy.guts?.length) return result;
  if (result.remainingHp > 0) return { ...result, clearChance: 0 };
  return { ...result, remainingHp: enemy.guts[0], killed: false, clearChance: 0, gutsTriggered: true, remainingGuts: enemy.guts.length - 1, nextGutsHp: enemy.guts[1] };
}
export function calculateFgoCommandCard(setup: FgoBattleSetup, enemy: FgoBattleEnemy, buffs: FgoBattleBuffs, card: FgoBattleCard | "extra", position: number, first: FgoBattleCard, critical = false, chain: "none" | "color" | "mighty" = "none", random = 1000, reducedHp = 0): FgoBattleEnemyResult {
  const details = setup.data.servant.commandCards?.[card];
  if (!details) throw new Error(`${card} 카드의 표준 타수·NP 획득 데이터가 없습니다.`);
  if (!Number.isInteger(random) || random < 900 || random > 1099 || !Number.isInteger(position) || position < 1 || position > 4) throw new Error("카드 순서·피해 난수를 확인하세요.");
  validateEnemyHp(enemy);
  const order = Math.min(position, 3) - 1;
  const damageRates = { arts: [1, 1.2, 1.4], buster: [1.5, 1.8, 2.1], quick: [0.8, 0.96, 1.12], extra: [1, 1, 1] };
  const npRates = { arts: [3, 4.5, 6], buster: [0, 0, 0], quick: [1, 1.5, 2], extra: [1, 1, 1] };
  const firstDamage = chain === "mighty" || first === "buster" ? 0.5 : 0;
  const firstNp = chain === "mighty" || first === "arts" ? 1 : 0;
  const extra = card === "extra" ? chain === "color" ? 3.5 : 2 : 1;
  const attack = fgoBattleAttack(setup);
  const damage = Math.floor(Math.max(0, f(multiply(attack, 1, f(f(firstDamage) + multiply(damageRates[card][order], netBuff(buffs.card, buffs.cardResist))), classAttack(setup.data.servant.className), enemy.classAffinity ?? fgoClassAffinity(setup.data.servant.className, enemy.className), fgoAttributeAffinity(setup.data.servant.attribute, enemy.attribute), random / 1000, 0.23, netBuff(buffs.attack, buffs.defense), critical ? 2 : 1, extra, Math.max(0.001, f(f(1 + f(buffs.power / 100)) + f(critical ? (buffs.criticalDamage ?? 0) / 100 : 0)))) + buffs.flatDamage + (card === "buster" && chain === "color" ? f(attack * f(0.2)) : 0))));
  let assigned = 0, dealt = 0, overkillHits = 0;
  const hits = details.distribution.map((weight, index) => { const hit = index === details.distribution.length - 1 ? damage - assigned : Math.floor(damage * weight / 100); assigned += hit; return hit; });
  const baseRefund = Math.floor(multiply(details.npGain[setup.npLevel - 1], critical ? 2 : 1, enemy.npRate / 100, f(f(firstNp) + multiply(npRates[card][order], netBuff(buffs.card, buffs.cardResist))), rawBuff(buffs.npGain)));
  const refundHits = hits.map((hit) => { dealt += hit; const overkill = dealt > enemy.hp || reducedHp > enemy.hp - dealt; if (overkill) overkillHits += 1; return (overkill ? Math.floor(f(baseRefund * f(1.5))) : baseRefund) / 100; });
  const refund = refundHits.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
  const remainingHp = Math.max(0, enemy.hp - damage), remainingBars = enemy.breakBars?.length ?? 0;
  return { name: enemy.name, damage, remainingHp, killed: remainingHp === 0 && remainingBars === 0, refund, hits, overkillHits, refundHits, clearChance: remainingHp === 0 && remainingBars === 0 ? 100 : 0, remainingBars, breakTriggered: remainingHp === 0 && remainingBars > 0, nextBarHp: remainingHp === 0 ? enemy.breakBars?.[0] : undefined };
}

type ActiveNpEffect = { effect: FgoBattleEffect; value: number; remaining: number };
export function simulateFgoThreeTurns(setup: FgoBattleSetup, turns: FgoBattleTurn[], initialGauge: number, random = 900, replacements: Array<{ setup: FgoBattleSetup; initialGauge: number }> = []): { ready: boolean; turns: FgoBattleTurnResult[] } {
  const slots = [{ setup, initialGauge }, ...replacements];
  const gauges = slots.map((slot) => addFgoGauge(0, slot.initialGauge, slot.setup.npLevel));
  const carried: ActiveNpEffect[][] = slots.map(() => []);
  const entered = slots.map(() => false);
  // A selected skill cannot be cast by a reserve attacker.
  slots.forEach((slot, slotIndex) => {
    if (slot.setup.automaticEffects && slot.setup.skillUses?.some((use) => (turns[use.turn - 1]?.attacker ?? 0) !== slotIndex)) throw new Error("대기 중인 공격자는 스킬을 사용할 수 없습니다. 사용 턴의 공격자를 확인하세요.");
  });
  let blocked = false;
  const results = turns.map((turn, index) => {
    const slotIndex = turn.attacker ?? 0;
    const slot = slots[slotIndex];
    if (!slot) throw new Error("교체할 공격자 데이터를 먼저 불러오세요.");
    const activeSetup = { ...slot.setup, turn: index + 1 };
    const actions = turn.actions?.length ? turn.actions : [{ kind: "np" as const, target: turn.target, critical: false }];
    const np = selectedNp(activeSetup, !actions.some((action) => action.kind === "np"));
    const npCard = activeSetup.npCard ?? np.card;
    const activeTurns = turns.flatMap((row, i) => (row.attacker ?? 0) === slotIndex ? [i + 1] : []);
    const scheduled = scheduledBattleEffects(activeSetup, index + 1, activeTurns);
    if (actions.length > 3 || actions.filter((action) => action.kind === "np").length > 1) throw new Error("한 턴은 같은 공격자의 카드 최대 3장·보구 최대 1장입니다.");
    for (const card of ["arts", "buster", "quick"] as const) {
      const selected = actions.filter((action) => action.kind === card).length;
      const available = activeSetup.data.servant.cards?.filter((kind) => kind === card).length;
      if (available !== undefined && selected > available) throw new Error(`${card} 일반 카드가 실제 덱 장수보다 많습니다. 카드 변환은 지원하지 않습니다.`);
    }
    let gauge = gauges[slotIndex];
    const initialEffects = entered[slotIndex] ? [] : scheduledBattleEffects(activeSetup, 1).filter(({ effect, source }) => effect.kind === "charge" && source !== "skill");
    entered[slotIndex] = true;
    for (const value of initialEffects) gauge = addFgoGauge(gauge, value.value, activeSetup.npLevel);
    for (const value of scheduled.filter(({ effect, source }) => effect.kind === "charge" && source === "skill")) gauge = addFgoGauge(gauge, value.value, activeSetup.npLevel);
    gauge = addFgoGauge(gauge, turn.charge, activeSetup.npLevel);
    const gaugeBefore = gauge;
    const state = turn.enemies.map((enemy) => ({ ...enemy, guts: [...(enemy.guts ?? [])] }));
    const enemies = state.map(unattackedEnemy);
    const reducedHp = state.map(() => 0);
    const actionResults: NonNullable<FgoBattleTurnResult["actions"]> = [];
    let fired = false, failed = false, refundUnits = 0;
    let reason = blocked ? "이전 웨이브를 클리어하지 못했습니다." : actions.some((action) => action.kind === "np") && gaugeBefore < 100 ? turn.actions ? "NP 부족 · 카드 선택 시 100%가 필요합니다." : "NP 부족" : turn.enemies.length < 1 || turn.enemies.length > 3 ? "웨이브는 적 1~3명만 지원합니다." : "";
    const colors = actions.map((action) => action.kind === "np" ? npCard : action.kind);
    const colorChain = colors.length === 3 && new Set(colors).size === 1;
    const chain = colorChain ? "color" : colors.length === 3 && new Set(colors).size === 3 ? "mighty" : "none";
    const planned: Array<{ kind: "np" | FgoBattleCard | "extra"; target: number; critical: boolean }> = [...actions];
    if (actions.length === 3) {
      if (!activeSetup.data.servant.commandCards?.extra) throw new Error("브레이브 체인의 Extra Attack 데이터가 없습니다.");
      planned.push({ kind: "extra", target: actions.at(-1)!.target, critical: false });
    }
    if (!reason && colorChain && colors[0] === "arts") gauge = addFgoGauge(gauge, 20, activeSetup.npLevel);
    const appendNpEffects = (timing: "before" | "after") => {
      if (!activeSetup.automaticEffects) return;
      for (const effect of (np.effects ?? []).filter((effect) => effect.timing === timing)) {
        const value = battleEffectValue(effect, activeSetup);
        if (effect.kind === "charge") gauge = addFgoGauge(gauge, value, activeSetup.npLevel);
        else carried[slotIndex].push({ effect, value, remaining: effect.turns[activeSetup.overcharge - 1][activeSetup.npLevel - 1] });
      }
    };
    const accumulate = (enemyIndex: number, result: FgoBattleEnemyResult) => {
      const previous = enemies[enemyIndex];
      enemies[enemyIndex] = { ...result, damage: previous.damage + result.damage, refund: Math.round((previous.refund + result.refund) * 100) / 100, hits: [...previous.hits, ...result.hits], overkillHits: previous.overkillHits + result.overkillHits, gutsTriggered: previous.gutsTriggered || result.gutsTriggered };
      state[enemyIndex].hp = result.remainingHp;
      reducedHp[enemyIndex] += result.damage;
      if (result.gutsTriggered) { state[enemyIndex].guts?.shift(); reducedHp[enemyIndex] = 0; }
      for (const amount of result.refundHits ?? []) gauge = addFgoGauge(gauge, amount, activeSetup.npLevel);
      refundUnits += Math.round(result.refund * 100);
    };
    let comboTarget: number | null = null, comboRequestedTarget: number | null = null;
    if (!reason) for (let actionIndex = 0; actionIndex < planned.length; actionIndex += 1) {
      const action = planned[actionIndex];
      if (comboTarget === null && state.every((enemy) => enemy.hp === 0 && !enemy.breakBars?.length && !enemy.guts?.length)) break;
      if (action.kind === "np" && gauge < 100) { reason = "NP 부족"; failed = true; break; }
      let target = action.target;
      if (target < 0 || target >= state.length || !Number.isInteger(target)) throw new Error("카드 공격 대상을 확인하세요.");
      if (action.kind !== "np" && comboTarget !== null && target !== comboTarget && target !== comboRequestedTarget && action.kind !== "extra") throw new Error("같은 공격자의 연속 일반 카드는 중간에 대상을 바꿀 수 없습니다.");
      if (action.kind !== "np" && comboTarget !== null) target = comboTarget;
      else if (state[target].hp === 0 && !state[target].breakBars?.length) target = state.findIndex((enemy) => enemy.hp > 0 || !!enemy.breakBars?.length);
      if (target < 0 && !(action.kind === "np" && np.target === "all")) break;
      let damage = 0, actionRefund = 0;
      if (action.kind === "np") {
        fired = true; comboTarget = null; comboRequestedTarget = null; gauge = 0; reducedHp.fill(0);
        appendNpEffects("before");
        const buffs = mergeBattleEffects(turn.buffs, [...scheduled, ...carried[slotIndex]], npCard);
        for (let enemyIndex = 0; enemyIndex < state.length; enemyIndex += 1) {
          if (np.target !== "all" && enemyIndex !== target) continue;
          const result = calculateFgoNp({ ...activeSetup, automaticEffects: false }, state[enemyIndex], buffs, random);
          accumulate(enemyIndex, result); damage += result.damage; actionRefund += result.refund;
          if (np.instantDeath && result.instantDeathChance !== 0 && result.instantDeathChance !== 100 && planned.length > actionIndex + 1 && !result.killed) throw new Error("확률·미확인 즉사 뒤의 후속 카드는 생존·환급 분기가 달라 확정 계산할 수 없습니다.");
        }
        appendNpEffects("after");
      } else {
        if (comboTarget === null) comboRequestedTarget = action.target;
        comboTarget = target;
        const buffs = mergeBattleEffects(turn.buffs, [...scheduled, ...carried[slotIndex]], action.kind);
        const result = calculateFgoCommandCard(activeSetup, state[target], buffs, action.kind, actionIndex + 1, colors[0], action.critical, chain, random, reducedHp[target]);
        accumulate(target, result); damage = result.damage; actionRefund = result.refund;
        // Normal cards by the same attacker form a continuous combo. Guts is checked
        // after that combo, or before the next NP, rather than between every card.
        if (actionIndex === planned.length - 1 || planned[actionIndex + 1].kind === "np") {
          const revived = applyEnemyGuts(state[target], { ...enemies[target], gutsTriggered: false });
          if (revived.gutsTriggered) { state[target].hp = revived.remainingHp; state[target].guts?.shift(); reducedHp[target] = 0; enemies[target] = { ...revived, gutsTriggered: true }; }
          comboTarget = null; comboRequestedTarget = null;
        }
      }
      actionResults.push({ kind: action.kind, target, damage, refund: actionRefund, gaugeAfter: gauge });
    }
    if (!reason) {
      for (const effect of [...scheduled, ...carried[slotIndex]].filter(({ effect }) => effect.kind === "regeneration")) gauge = addFgoGauge(gauge, effect.value, activeSetup.npLevel);
      gauge = addFgoGauge(gauge, turn.afterCharge, activeSetup.npLevel);
    }
    carried[slotIndex] = carried[slotIndex].map((effect) => ({ ...effect, remaining: effect.remaining === -1 ? -1 : effect.remaining - 1 })).filter((effect) => effect.remaining !== 0);
    gauges[slotIndex] = gauge;
    const cleared = !reason && !failed && enemies.length > 0 && enemies.every((enemy) => enemy.killed);
    blocked = !cleared;
    const outcomeReason = reason || (enemies.some((enemy) => enemy.remainingBars && !enemy.killed) ? "브레이크 게이지가 남아 있습니다. 다음 HP는 다음 턴에서 처리해야 합니다." : enemies.some((enemy) => enemy.gutsTriggered && !enemy.killed) ? "거츠로 적이 부활했습니다. 후속 행동이 더 필요합니다." : enemies.some((enemy) => !enemy.killed && enemy.instantDeathChance !== undefined && enemy.instantDeathChance !== 0) ? "즉사 실패 가능성 또는 미확인 즉사율로 클리어를 보장할 수 없습니다." : "");
    return { turn: index + 1, gaugeBefore, gaugeAfter: gauge, fired, cleared, refund: refundUnits / 100, enemies: reason && !fired && actionResults.length === 0 ? [] : enemies, reason: outcomeReason, attackerName: activeSetup.data.servant.name, actions: actionResults };
  });
  return { ready: turns.length === 3 && results.every((turn) => turn.cleared), turns: results };
}
