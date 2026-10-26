"use client";

import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState, type SetStateAction } from "react";
import { createFgoBattleDraft, type FgoBattleDraft } from "@/modules/fgo/battle-draft";
import { useFgoCalculatorDisabled, useFgoCalculatorDraft } from "./calculator-drafts";
import { Button } from "@/components/ui/button";
import type { FgoCatalog, FgoRegion } from "@/modules/fgo/types";
import type { FgoQuestData } from "@/modules/fgo/event-types";
import { FGO_BATTLE_ATTRIBUTES, FGO_BATTLE_CLASSES, newBattleEnemy, type FgoBattleBuffs, type FgoBattleData, type FgoBattleEnemy, type FgoBattleNp, type FgoBattleSetup, type FgoBattleTurn } from "@/modules/fgo/battle-types";
import { calculateFgoNp, defaultEnemyNpRate, fgoBattleAttack, simulateFgoThreeTurns } from "@/modules/fgo/battle-engine";
import { BattleEffectsEditor, type BattleEffectSettings } from "./battle-effects-editor";
import { BattleActionEditor } from "./battle-action-editor";
import { BattleReplacementEditor } from "./battle-replacement-editor";
import { FgoError, FgoImage, FgoNumber as BaseFgoNumber, FgoSearch, FgoSelect, fgoNumber } from "./primitives";

const percent = (value: number) => `${value.toFixed(2)}%`;
const buffs: Array<[keyof FgoBattleBuffs, string]> = [["attack", "공격력 ↑ (%)"], ["defense", "적 방어력 ↑ (%)"], ["card", "카드 성능 ↑ (%)"], ["cardResist", "적 카드 내성 ↑ (%)"], ["npDamage", "보구 위력 ↑ (%)"], ["power", "적용되는 특공 버프 (%)"], ["npGain", "NP 획득량 ↑ (%)"], ["flatDamage", "고정 가산 피해"], ["deathSuccess", "즉사 성공률 ↑ (%)"], ["criticalDamage", "추가 크리티컬 위력 ↑ (%)"]];
const fieldGrid = "grid min-w-0 grid-cols-1 gap-3 min-[400px]:grid-cols-2 xl:grid-cols-4";

export function FgoBattlePlanner({ region, catalog }: { region: FgoRegion; catalog: FgoCatalog }) {
  return <BattlePlanner key={region} region={region} catalog={catalog} />;
}
function BattlePlanner({ region, catalog }: { region: FgoRegion; catalog: FgoCatalog }) {
  const disabled = useFgoCalculatorDisabled();
  const disabledRef = useRef(disabled);
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});
  const reportNumberValidity = useCallback((label: string, valid: boolean | undefined) => {
    setInvalidFields((current) => {
      if (valid === undefined) {
        if (!(label in current)) return current;
        const next = { ...current };
        delete next[label];
        return next;
      }
      return current[label] === !valid ? current : { ...current, [label]: !valid };
    });
  }, []);
  const [enemyRevision, setEnemyRevision] = useState(0);
  const [draft, setDraft] = useFgoCalculatorDraft("battle", () => createFgoBattleDraft(catalog.servants[0]?.id ?? 0));
  const { mode, search, ceSearch, servantId, equipId, level, ceLevel, npLevel, npId, fou, attackBonus, overcharge, initialGauge, turns, questId, phase } = draft;
  const editRevision = useRef(0);
  function setter<K extends keyof FgoBattleDraft>(key: K) { return (action: SetStateAction<FgoBattleDraft[K]>) => { if (disabledRef.current) return; editRevision.current += 1; setDraft((current) => ({ ...current, [key]: typeof action === "function" ? (action as (value: FgoBattleDraft[K]) => FgoBattleDraft[K])(current[key]) : action })); }; }
  const setMode = setter("mode"), setSearch = setter("search"), setCeSearch = setter("ceSearch"), setServantId = setter("servantId"), setEquipId = setter("equipId"), setLevel = setter("level"), setCeLevel = setter("ceLevel"), setNpLevel = setter("npLevel"), setNpId = setter("npId"), setFou = setter("fou"), setAttackBonus = setter("attackBonus"), setOvercharge = setter("overcharge"), setInitialGauge = setter("initialGauge"), setTurns = setter("turns"), setQuestId = setter("questId"), setPhase = setter("phase");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data?: FgoBattleData; error?: string } | null>(null);
  const [replacementAttempt, setReplacementAttempt] = useState(0);
  const [replacementLoaded, setReplacementLoaded] = useState<{ key: string; data?: FgoBattleData; error?: string } | null>(null);
  const replacement = draft.replacement;
  const replacementId = replacement?.servantId ?? 0, replacementEquipId = replacement?.equipId ?? 0;
  const replacementKey = `${region}:${replacementId}:${replacementEquipId}:${replacementAttempt}`;
  const replacementData = replacementLoaded?.key === replacementKey ? replacementLoaded.data : undefined;
  const replacementError = replacementLoaded?.key === replacementKey ? replacementLoaded.error : undefined;
  const [questStatus, setQuestStatus] = useState(""); const [questBusy, setQuestBusy] = useState(false);
  const importRequest = useRef<AbortController | null>(null);
  const dataKey = `${region}:${servantId}:${equipId}:${attempt}`;
  const data = loaded?.key === dataKey ? loaded.data : undefined;
  const error = loaded?.key === dataKey ? loaded.error : undefined;
  useEffect(() => {
    if (!servantId) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ region, servantId: String(servantId), ...(equipId ? { craftEssenceId: String(equipId) } : {}) });
    void fetch(`/api/v1/fgo/battle?${params}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("전투 데이터를 불러오지 못했습니다.");
      const responseData = await response.json() as FgoBattleData;
      if (!controller.signal.aborted) setLoaded({ key: dataKey, data: responseData });
    }).catch(() => { if (!controller.signal.aborted) setLoaded({ key: dataKey, error: "전투 데이터를 불러오지 못했습니다. 선택을 확인하고 다시 시도해 주세요." }); });
    return () => controller.abort();
  }, [dataKey, region, servantId, equipId]);
  useEffect(() => {
    if (!replacementId) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ region, servantId: String(replacementId), ...(replacementEquipId ? { craftEssenceId: String(replacementEquipId) } : {}) });
    void fetch(`/api/v1/fgo/battle?${params}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("교체 공격자를 불러오지 못했습니다.");
      const responseData = await response.json() as FgoBattleData;
      if (!controller.signal.aborted) setReplacementLoaded({ key: replacementKey, data: responseData });
    }).catch(() => { if (!controller.signal.aborted) setReplacementLoaded({ key: replacementKey, error: "교체 공격자를 불러오지 못했습니다. 선택을 확인하고 다시 시도해 주세요." }); });
    return () => controller.abort();
  }, [replacementKey, region, replacementId, replacementEquipId]);
  useEffect(() => () => importRequest.current?.abort(), []);
  const cancelImportForSave = useEffectEvent(() => { setQuestBusy(false); setQuestStatus("저장 또는 계정 전환으로 적 편성 가져오기를 취소했습니다. 다시 가져오세요."); });
  useEffect(() => {
    disabledRef.current = disabled;
    if (disabled && importRequest.current && !importRequest.current.signal.aborted) { importRequest.current.abort(); cancelImportForSave(); }
  }, [disabled]);
  const servant = catalog.servants.find((row) => row.id === servantId); const equip = catalog.equips.find((row) => row.id === equipId);
  const options = data?.servant.noblePhantasms ?? [];
  const selectedNp = options.find((row) => row.id === npId) ?? options.findLast((row) => row.supported) ?? options.at(-1);
  const actualLevel = Math.min(level, data?.servant.atkGrowth.length ?? 120);
  const actualCeLevel = Math.min(ceLevel, data?.equip?.atkGrowth.length ?? 100);
  const setup: FgoBattleSetup | null = data && selectedNp ? { data, npId: selectedNp.id, level: actualLevel, npLevel, fou, ceLevel: actualCeLevel, attackBonus, overcharge, automaticEffects: draft.automaticEffects ?? false, ceLimit: draft.ceLimit, skillUses: draft.skillUses, hpPercent: draft.hpPercent, npCard: draft.npCard } : null;
  const replacementNp = replacementData?.servant.noblePhantasms.find((np) => np.id === replacement?.npId) ?? replacementData?.servant.noblePhantasms.findLast((np) => np.supported) ?? replacementData?.servant.noblePhantasms.at(-1);
  const replacementSetup: FgoBattleSetup | null = replacement && replacementData && replacementNp ? { ...replacement, data: replacementData, npId: replacementNp.id, level: Math.min(replacement.level, replacementData.servant.atkGrowth.length), ceLevel: Math.min(replacement.ceLevel, replacementData.equip?.atkGrowth.length ?? 100), automaticEffects: replacement.automaticEffects ?? false } : null;
  function updateEffectSettings(patch: BattleEffectSettings) { if (disabledRef.current) return; editRevision.current += 1; setDraft((current) => ({ ...current, ...patch })); }
  let calculationError = "";
  let damageRows: Array<{ name: string; low: number; reference: number; high: number; refund: number; refundMax?: number; chance: number | null; mechanics?: string }> = [];
  let scenarios: Array<{ label: string; result: ReturnType<typeof simulateFgoThreeTurns> }> = [];
  let attack = 0;
  const inputsValid = Object.entries(invalidFields).every(([label, invalid]) => {
    if (!invalid || (label.startsWith("교체 ") && (mode === "damage" || !replacement)) || label.startsWith("퀘스트") || (label === "예장 레벨" && !equipId)) return true;
    if (mode === "damage" && (label.startsWith("시작 NP") || /^[123]턴 보구 (전 충전|후 고정 충전)/.test(label))) return true;
    const foe = label.match(/^([123])웨이브 적 ([123]) /);
    if (foe && (Number(foe[2]) > turns[Number(foe[1]) - 1].enemies.length || (mode === "damage" && foe[1] !== "1"))) return true;
    return mode === "damage" && /^[23]턴/.test(label);
  }) && actualLevel >= 1 && (!equipId || actualCeLevel >= 1) && (mode === "damage" || !replacement || !!(replacementSetup && replacementSetup.level >= 1 && (!replacement.equipId || replacementSetup.ceLevel >= 1)));
  if (setup && selectedNp && (mode === "three" || selectedNp.supported) && inputsValid) {
    try {
      attack = fgoBattleAttack(setup);
      if (mode === "damage") damageRows = turns[0].enemies.map((enemy, index) => {
        if (selectedNp.target === "single" && index !== turns[0].target) return { name: `${enemy.name} ${index + 1} (대상 외)`, low: 0, reference: 0, high: 0, refund: 0, chance: 0 };
        const low = calculateFgoNp(setup, enemy, turns[0].buffs, 900);
        const ref = calculateFgoNp(setup, enemy, turns[0].buffs, 1000);
        const high = calculateFgoNp(setup, enemy, turns[0].buffs, 1099);
        let chance: number | null = 0;
        for (let roll = 900; roll <= 1099; roll += 1) {
          const result = calculateFgoNp(setup, enemy, turns[0].buffs, roll);
          const probability = result.clearChance === undefined ? (result.killed ? 100 : 0) : result.clearChance;
          if (probability === null) { chance = null; break; }
          chance += probability / 200;
        }
        const mechanics = [low.gutsTriggered ? `거츠 발동 · 부활 HP ${fgoNumber(low.remainingHp)} · 이후 거츠 ${low.remainingGuts ?? 0}개` : "", low.remainingBars ? `브레이크 후 게이지 ${low.remainingBars}개 · 다음 HP ${fgoNumber(enemy.breakBars![0])}. 초과 피해는 이월하지 않습니다.` : "", selectedNp.instantDeath ? `${selectedNp.instantDeath.timing === "before" ? "피해 전" : "피해 후"} 즉사 ${low.instantDeathChance === null ? "확률 미확인" : percent(low.instantDeathChance ?? 0)}${selectedNp.instantDeath.timing === "before" && low.instantDeathChance !== 0 && low.instantDeathChance !== 100 ? " · 피해·타수는 즉사 실패 시 기준" : ""}` : ""].filter(Boolean).join(" ");
        return { name: `${enemy.name} ${index + 1}`, low: low.damage, reference: ref.damage, high: high.damage, refund: low.refund, refundMax: low.refundMax, chance, mechanics };
      });
      else scenarios = [{ label: "최소 난수 0.900", result: simulateFgoThreeTurns(setup, turns, initialGauge, 900, replacementSetup ? [{ setup: replacementSetup, initialGauge: replacement!.initialGauge }] : []) }, { label: "기준 난수 1.000", result: simulateFgoThreeTurns(setup, turns, initialGauge, 1000, replacementSetup ? [{ setup: replacementSetup, initialGauge: replacement!.initialGauge }] : []) }, { label: "최대 난수 1.099", result: simulateFgoThreeTurns(setup, turns, initialGauge, 1099, replacementSetup ? [{ setup: replacementSetup, initialGauge: replacement!.initialGauge }] : []) }];
    } catch (e) { calculationError = e instanceof Error ? e.message : "계산 입력을 확인하세요."; }
  }
  function updateTurn(index: number, patch: Partial<FgoBattleTurn>) { setTurns((current) => current.map((turn, i) => i === index ? { ...turn, ...patch } : turn)); }
  async function importQuest() {
    if (disabledRef.current) return;
    const importedRevision = editRevision.current;
    importRequest.current?.abort();
    const controller = new AbortController(); importRequest.current = controller; setQuestBusy(true); setQuestStatus("");
    try {
      const response = await fetch(`/api/v1/fgo/quest?${new URLSearchParams({ region, id: String(questId), phase: String(phase) })}`, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error("퀘스트를 불러오지 못했습니다. ID·페이즈를 확인해 주세요.");
      const quest = await response.json() as FgoQuestData;
      if (controller.signal.aborted || disabledRef.current) return;
      if (editRevision.current !== importedRevision) throw new Error("가져오는 동안 입력이 변경되어 적 편성을 적용하지 않았습니다. 입력을 확인하고 다시 가져오세요.");
      if (quest.waves.length !== 3 || quest.waves.some((wave) => wave.enemies.length < 1 || wave.enemies.length > 3)) throw new Error("3웨이브·웨이브별 1~3명인 퀘스트만 가져올 수 있습니다. 증원·다른 웨이브 구성은 직접 확인하세요.");
      if (quest.waves.some((wave) => wave.enemies.some((enemy) => !FGO_BATTLE_CLASSES.includes(enemy.className as (typeof FGO_BATTLE_CLASSES)[number])))) throw new Error("특수 클래스 적이 있어 자동 가져오기를 중단했습니다.");
      setDraft((current) => ({ ...current, turns: current.turns.map((turn, index) => ({ ...turn, target: 0, enemies: quest.waves[index].enemies.map((enemy) => ({ ...newBattleEnemy(), name: enemy.name, hp: enemy.hp, className: enemy.className, attribute: enemy.attribute ?? "earth", npRate: enemy.npRate ?? defaultEnemyNpRate(enemy.className) })) })), rawInputs: Object.fromEntries(Object.entries(current.rawInputs).filter(([key]) => !/^[123]웨이브 적 /.test(key))) }));
      setEnemyRevision((current) => current + 1);
      setQuestStatus(`${quest.name} · ${quest.sourceRegion} 데이터. 공개된 적 속성·환급 계수를 반영했습니다. 누락된 속성은 지(earth), 환급 계수는 클래스 기본값을 가정합니다. 브레이크·즉사율·무효·특공 조건은 자동 확인하지 않으므로 직접 입력하세요. ${quest.notice}`); setMode("three");
    } catch (e) { if (!controller.signal.aborted) setQuestStatus(e instanceof Error ? e.message : "퀘스트 가져오기 실패"); }
    finally { if (!controller.signal.aborted) { importRequest.current = null; setQuestBusy(false); } }
  }
  return <NumberValidity.Provider value={reportNumberValidity}><NumberDraft.Provider value={{ inputs: draft.rawInputs, update: (label, input) => { if (disabledRef.current) return; editRevision.current += 1; setDraft((current) => ({ ...current, rawInputs: { ...current.rawInputs, [label]: input } })); } }}><section className="min-w-0 space-y-5" aria-label="FGO 보구·3턴 계산기">
    <div><h2 className="text-lg font-semibold">보구 피해 · 3턴 주회</h2><p className="mt-1 text-sm text-muted-foreground">서버별 실제 보구 배율·타수·ATK 성장표로 계산합니다. 확정 스킬·패시브·예장 효과와 카드 행동 순서를 선택하고 추가 버프를 입력하세요.</p></div>
    <div className="flex flex-wrap gap-2"><Button variant={mode === "damage" ? "default" : "outline"} onClick={() => setMode("damage")}>보구 피해</Button><Button variant={mode === "three" ? "default" : "outline"} onClick={() => setMode("three")}>3턴 시뮬레이터</Button></div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-2 rounded-xl border p-3"><FgoSearch value={search} onChange={(value) => setSearch(value.slice(0, 200))} placeholder="계산할 서번트 검색" /><FgoSelect label="계산할 서번트" value={String(servantId)} onChange={(value) => { setServantId(Number(value)); setNpId(0); updateEffectSettings({ skillUses: [], npCard: undefined, hpPercent: undefined }); }} options={catalog.servants.filter((row) => row.id === servantId || row.name.toLowerCase().includes(search.toLowerCase())).map((row) => ({ value: String(row.id), label: `${row.name} · ★${row.rarity} ${row.className} · No.${row.collectionNo}` }))} />{servant && <div className="flex items-center gap-3"><FgoImage src={servant.face} alt={servant.name} className="h-20 w-16 shrink-0 rounded-lg" /><p className="min-w-0 break-words text-sm">{servant.name}<br /><span className="text-xs text-muted-foreground">{servant.className} · {data?.servant.attribute}</span></p></div>}</div>
      <div className="min-w-0 space-y-2 rounded-xl border p-3"><FgoSearch value={ceSearch} onChange={(value) => setCeSearch(value.slice(0, 200))} placeholder="장착 개념예장 검색" /><FgoSelect label="장착 개념예장" value={String(equipId)} onChange={(value) => setEquipId(Number(value))} options={[{ value: "0", label: "장착하지 않음" }, ...catalog.equips.filter((row) => row.id === equipId || row.name.toLowerCase().includes(ceSearch.toLowerCase())).map((row) => ({ value: String(row.id), label: `${row.name} · ★${row.rarity} · No.${row.collectionNo}` }))]} />{equip && <div className="flex items-center gap-3"><FgoImage src={equip.face} alt={equip.name} className="h-20 w-16 shrink-0 rounded-lg" /><p className="min-w-0 break-words text-sm">{equip.name}<br /><span className="text-xs text-muted-foreground">ATK 성장표 · 일반/최대해방 효과 선택</span></p></div>}</div>
    </div>
    {error && <FgoError message={error} onRetry={() => setAttempt((value) => value + 1)} />}
    {!data && !error && servantId > 0 && <p role="status">전투 데이터 확인 중…</p>}
    {data && <>
      <div className={fieldGrid}><FgoNumber label="서번트 레벨" value={actualLevel} max={data.servant.atkGrowth.length} onChange={setLevel} /><FgoNumber label="포우 ATK" value={fou} max={2000} onChange={setFou} /><FgoNumber label="예장 레벨" value={actualCeLevel} max={data.equip?.atkGrowth.length ?? 100} onChange={setCeLevel} disabled={!equipId} /><FgoNumber label="추가 고정 ATK (발렌타인·이벤트 등)" value={attackBonus} max={100000} onChange={setAttackBonus} /><LabeledSelect label="보구 레벨" value={String(npLevel)} onChange={(v) => setNpLevel(Number(v))} options={[1, 2, 3, 4, 5].map((v) => ({ value: String(v), label: `NP ${v}` }))} /><LabeledSelect label="보구 버전" value={String(selectedNp?.id ?? "")} onChange={(v) => setNpId(Number(v))} options={options.map((row) => ({ value: String(row.id), label: `${row.name} · #${row.id} · ${row.card} · ${row.target === "all" ? "전체" : "단일"}${row.supported ? "" : " · 미지원"}` }))} /><LabeledSelect label="오버차지 단계" value={String(overcharge)} onChange={(v) => setOvercharge(Number(v))} options={[1, 2, 3, 4, 5].map((v) => ({ value: String(v), label: `${v} 단계 (수동 지정)` }))} />{mode === "three" && <FgoNumber label="시작 NP (%) · 자동 효과 제외" draftKey="시작 NP (%) · 예장·어펜드 포함" value={initialGauge} max={300} onChange={setInitialGauge} />}</div>
      {setup && <BattleEffectsEditor data={data} setup={setup} settings={draft} onChange={updateEffectSettings} NumberControl={FgoNumber} />}
      {mode === "three" && <BattleReplacementEditor catalog={catalog} value={replacement} data={replacementData} error={replacementError} setup={replacementSetup} onChange={(next) => { if (disabledRef.current) return; editRevision.current += 1; setDraft((current) => ({ ...current, replacement: next, turns: next ? current.turns : current.turns.map((turn) => ({ ...turn, attacker: 0 })) })); }} onRetry={() => setReplacementAttempt((current) => current + 1)} NumberControl={FgoNumber} />}
      <p className="text-sm">적용 ATK <strong>{fgoNumber(attack)}</strong> · 보구 {selectedNp?.distribution.length ?? 0}타 · 보구 버전의 개방 조건은 게임에서 확인하세요.</p>
      {selectedNp?.warnings.map((warning) => <p key={warning} className="break-words rounded-lg bg-muted p-3 text-xs">{warning}</p>)}
      <div className="space-y-3 rounded-xl border p-3"><h3 className="text-sm font-medium">퀘스트 적 편성 가져오기</h3><div className={fieldGrid}><FgoNumber label="퀘스트 ID" value={questId} max={2147483647} onChange={setQuestId} /><FgoNumber label="퀘스트 페이즈" value={phase} max={100} onChange={setPhase} /></div><Button variant="outline" onClick={() => void importQuest()} disabled={questBusy || !questId || !phase || invalidFields["퀘스트 ID"] || invalidFields["퀘스트 페이즈"]}>{questBusy ? "가져오는 중…" : "적 편성 가져오기"}</Button>{questStatus && <p role="status" className="break-words text-xs text-muted-foreground">{questStatus}</p>}</div>
      {(mode === "damage" ? turns.slice(0, 1) : turns).map((turn, index) => <section key={index} aria-label={`${index + 1}웨이브 설정`} className="min-w-0 space-y-4 rounded-xl border p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{mode === "damage" ? "공격 대상 · 적용 버프" : `${index + 1}턴 / ${index + 1}웨이브`}</h3><LabeledSelect label={`${index + 1}웨이브 적 수`} value={String(turn.enemies.length)} options={[1, 2, 3].map((v) => ({ value: String(v), label: `적 ${v}명` }))} onChange={(value) => updateTurn(index, { enemies: Array.from({ length: Number(value) }, (_, i) => turn.enemies[i] ?? newBattleEnemy()), target: 0, actions: turn.actions?.map((action) => ({ ...action, target: Math.min(action.target, Number(value) - 1) })) })} /></div>
        {mode === "three" && <div className={fieldGrid}><FgoNumber label={`${index + 1}턴 보구 전 충전 (%)`} value={turn.charge} max={300} onChange={(charge) => updateTurn(index, { charge })} /><FgoNumber label={`${index + 1}턴 보구 후 고정 충전 (%)`} value={turn.afterCharge} max={300} onChange={(afterCharge) => updateTurn(index, { afterCharge })} /></div>}
        {mode === "three" && <BattleActionEditor turn={turn} index={index} onChange={(patch) => updateTurn(index, patch)} mainName={data.servant.name} replacementName={replacementSetup?.data.servant.name} />}
        {mode === "damage" && selectedNp?.target === "single" && <LabeledSelect label={`${index + 1}턴 단일 보구 대상`} value={String(turn.target)} options={turn.enemies.map((enemy, i) => ({ value: String(i), label: `적 ${i + 1} · ${enemy.name}` }))} onChange={(target) => updateTurn(index, { target: Number(target) })} />}
        <div className={fieldGrid}>{buffs.filter(([key]) => key !== "deathSuccess" || selectedNp?.instantDeath).map(([key, label]) => <FgoNumber key={key} label={`${index + 1}턴 ${label}`} value={turn.buffs[key] ?? 0} max={key === "flatDamage" ? 1000000 : 1000} onChange={(value) => updateTurn(index, { buffs: { ...turn.buffs, [key]: value } })} />)}</div>
        <p className="text-xs text-muted-foreground">자동 효과 사용 시 추가 수동 수치만, 수동 방식이면 턴별 총합을 입력하세요. 방어력 감소는 공격력 증가에, 카드 내성 감소는 카드 성능 증가에 합산하세요. 선택한 원본 효과는 지속 턴을 반영하며 추가 수동 수치는 이전 턴에서 자동 유지하지 않습니다.</p>
        {turn.enemies.map((enemy, enemyIndex) => <EnemyEditor key={`${enemyRevision}:${enemyIndex}`} enemy={enemy} np={(turn.attacker ?? 0) === 1 ? replacementNp : selectedNp} prefix={`${index + 1}웨이브 적 ${enemyIndex + 1}`} onChange={(next) => updateTurn(index, { enemies: turn.enemies.map((row, i) => i === enemyIndex ? next : row) })} />)}
      </section>)}
      {!inputsValid && <p role="alert" className="text-sm text-destructive">입력 내용을 확인하세요. 레벨은 1 이상이며 숫자 입력이 완성되어야 계산합니다.</p>}
      {calculationError && <p role="alert" className="text-sm text-destructive">{calculationError}</p>}
      {damageRows.length > 0 && <div aria-label="보구 피해 결과" className="space-y-3">{damageRows.map((row, i) => <article key={i} className="rounded-xl bg-muted/50 p-4"><h3 className="break-words text-sm font-medium">{row.name}</h3><p className="mt-2 break-words text-sm">최소 {fgoNumber(row.low)} / 기준 {fgoNumber(row.reference)} / 최대 {fgoNumber(row.high)}</p><p className="mt-1 text-xs text-muted-foreground">처치 확률 {row.chance === null ? "미확인" : percent(row.chance)} · 최소 난수 타격 환급 {percent(row.refund)}{row.refundMax !== undefined && row.refundMax !== row.refund ? ` ~ ${percent(row.refundMax)}` : ""}</p>{row.mechanics && <p className="mt-2 break-words text-xs text-muted-foreground">{row.mechanics}</p>}</article>)}</div>}
      {scenarios.length > 0 && <div aria-label="3턴 시뮬레이션 결과" className="space-y-3"><p className="font-semibold">{scenarios[0].result.ready ? "입력한 조건에서 3턴 가능 (최소 난수)" : scenarios[2].result.ready ? "난수에 따라 성공이 달라질 수 있습니다" : "현재 편성으로 3턴 불가"}</p>{scenarios.map(({ label, result }) => <article key={label} className="min-w-0 space-y-3 rounded-xl bg-muted/50 p-4"><h3 className="text-sm font-medium">{label} · {result.ready ? "모든 웨이브 클리어" : "실패"}</h3>{result.turns.map((row) => <div key={row.turn} className="space-y-1 border-t pt-2 text-xs"><p className="break-words">{row.turn}턴 · {row.attackerName} · 행동 전 {percent(row.gaugeBefore)} → 턴 후 {percent(row.gaugeAfter)} · {row.cleared ? "클리어" : row.reason || "적 생존"}</p><p>타격 환급 {percent(row.refund)}</p>{row.actions?.map((action, actionIndex) => <p key={actionIndex} className="break-words text-muted-foreground">행동 {actionIndex + 1} · {action.kind} · 피해 {fgoNumber(action.damage)} · 환급 {percent(action.refund)} · NP {percent(action.gaugeAfter)}</p>)}{row.enemies.map((enemy, i) => <p key={i} className="break-words">적 {i + 1} · 피해 {fgoNumber(enemy.damage)} · 남은 HP {fgoNumber(enemy.remainingHp)} · 환급 {percent(enemy.refund)} · 오버킬 {enemy.overkillHits}타{enemy.breakTriggered ? ` · 브레이크: 다음 HP ${fgoNumber(enemy.nextBarHp ?? 0)}, 잔여 게이지 ${enemy.remainingBars}개` : ""}{enemy.gutsTriggered ? ` · 거츠 발동${enemy.remainingHp ? `: 부활 HP ${fgoNumber(enemy.remainingHp)}` : ""}` : ""}{enemy.instantDeathChance === null ? " · 즉사율 미확인" : enemy.instantDeathChance ? ` · 즉사 확률 ${percent(enemy.instantDeathChance)}` : ""}{enemy.refundMax !== undefined && enemy.refundMax !== enemy.refund ? ` · 환급 상한 ${percent(enemy.refundMax)} (즉사 실패 시)` : ""}</p>)}</div>)}</article>)}</div>}
    </>}
    <p className="rounded-xl border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">계산 범위: 적 최대 3명·3웨이브, 턴별 공격자 1명·선택 카드 3장·보구 1장과 Extra Attack. 원본의 확정·무조건 공격/카드/보구/획득량/충전 효과만 자동 적용하며 미적용 목록은 별도로 표시합니다. HP비례·특성 합산·AND/OR 특공은 직접 확인한 조건으로 계산합니다. 복수 피해 함수·조건 스크립트·강제 즉사·증원·적 행동·전체 파티 스킬 전달은 계산하지 않습니다. 표준 거츠는 확인한 부활 HP 순서대로 적용하며 브레이크 HP는 같은 턴에 넘어가지 않습니다. 확률 즉사는 3턴 확정 클리어로 취급하지 않고 불확실한 선즉사 환급은 하한을 씁니다. 확률 즉사 후 생존 분기가 필요한 후속 카드 계산은 중단합니다. NP 상한은 NP1 100%, NP2~4 200%, NP5 300%, 획득 후 99% 이상이면 100%로 보정하며 보구 발동 시 전량 소모합니다. 오버차지는 별도로 지정합니다. HP와 누적 피해가 정확히 같은 타격은 보수적으로 오버킬에 넣지 않습니다. 세 난수 시나리오는 각 턴에 동일 난수를 적용하며 기준 1.000은 평균이 아닙니다.</p>
    <p className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground"><a href="https://apps.atlasacademy.io/fgo-docs/deeper/battle/damage.html" target="_blank" rel="noreferrer" className="underline">Atlas 피해식</a><a href="https://apps.atlasacademy.io/fgo-docs/deeper/battle/np.html" target="_blank" rel="noreferrer" className="underline">NP 환급 규칙</a>{data && <a href={data.sourceUrl} target="_blank" rel="noreferrer" className="underline">선택 서번트 원본</a>}</p>
  </section></NumberDraft.Provider></NumberValidity.Provider>;
}
function LabeledSelect(props: Parameters<typeof FgoSelect>[0]) { return <div className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>{props.label}</span><FgoSelect {...props} /></div>; }
function EnemyEditor({ enemy, np, prefix, onChange }: { enemy: FgoBattleEnemy; np?: FgoBattleNp; prefix: string; onChange: (enemy: FgoBattleEnemy) => void }) {
  return <fieldset className="min-w-0 space-y-3 rounded-lg border p-3"><legend className="max-w-full break-words px-1 text-xs">{prefix} · {enemy.name}</legend><div className={fieldGrid}>
    <FgoNumber label={`${prefix} HP`} value={enemy.hp} onChange={(hp) => onChange({ ...enemy, hp })} />
    <LabeledSelect label={`${prefix} 클래스`} value={enemy.className} onChange={(className) => onChange({ ...enemy, className, npRate: defaultEnemyNpRate(className) })} options={FGO_BATTLE_CLASSES.map((value) => ({ value, label: value }))} />
    <LabeledSelect label={`${prefix} 속성`} value={enemy.attribute} onChange={(attribute) => onChange({ ...enemy, attribute })} options={FGO_BATTLE_ATTRIBUTES.map((value) => ({ value, label: ({ human: "인", sky: "천", earth: "지", star: "성", beast: "수" })[value] }))} />
    <FgoNumber label={`${prefix} 환급 계수 (%)`} value={enemy.npRate} max={1000} onChange={(npRate) => onChange({ ...enemy, npRate })} />
    <LabeledSelect label={`${prefix} 브레이크 후 게이지 수`} value={String(enemy.breakBars?.length ?? 0)} options={[0, 1, 2, 3].map((value) => ({ value: String(value), label: value ? `${value}개 추가` : "브레이크 없음" }))} onChange={(value) => onChange({ ...enemy, breakBars: Array.from({ length: Number(value) }, (_, index) => enemy.breakBars?.[index] ?? 100000) })} />
    {enemy.breakBars?.map((hp, index) => <FgoNumber key={index} label={`${prefix} 브레이크 ${index + 1} 후 HP`} value={hp} onChange={(value) => onChange({ ...enemy, breakBars: enemy.breakBars!.map((current, i) => i === index ? value : current) })} />)}
    <LabeledSelect label={`${prefix} 거츠 수`} value={String(enemy.guts?.length ?? 0)} options={[0, 1, 2, 3].map((value) => ({ value: String(value), label: value ? `${value}회 · 확정 부활 HP 입력` : "거츠 없음" }))} onChange={(value) => onChange({ ...enemy, guts: Array.from({ length: Number(value) }, (_, index) => enemy.guts?.[index] ?? 1000) })} />
    {enemy.guts?.map((hp, index) => <FgoNumber key={`guts:${index}`} label={`${prefix} 거츠 ${index + 1} 후 HP`} value={hp} onChange={(value) => onChange({ ...enemy, guts: enemy.guts!.map((current, i) => i === index ? value : current) })} />)}
    <LabeledSelect label={`${prefix} 클래스 상성 적용`} value={enemy.classAffinity === undefined ? "source" : "manual"} options={[{ value: "source", label: "Atlas 클래스 관계표" }, { value: "manual", label: "특수 상성·버프 배율 직접 확인" }]} onChange={(value) => onChange({ ...enemy, classAffinity: value === "manual" ? 1 : undefined })} />
    {enemy.classAffinity !== undefined && <FgoNumber label={`${prefix} 직접 확인한 클래스 상성 (%)`} value={Math.round(enemy.classAffinity * 100)} max={1000} onChange={(value) => onChange({ ...enemy, classAffinity: value / 100 })} />}
    {np?.traitCount && <><LabeledSelect label={`${prefix} 특성 합산 개수 확인`} value={enemy.specialCount === undefined ? "unknown" : "known"} options={[{ value: "unknown", label: "미확인 · 계산 중단" }, { value: "known", label: "특성·상태 개수 직접 확인" }]} onChange={(value) => onChange({ ...enemy, specialCount: value === "known" ? 0 : undefined })} />{enemy.specialCount !== undefined && <FgoNumber label={`${prefix} 적용 특성·상태 개수`} value={enemy.specialCount} max={1000} onChange={(value) => onChange({ ...enemy, specialCount: value })} />}</>}
    {np?.specialDamage && <LabeledSelect label={`${prefix} ${np.specialDamage.condition || `특성 #${np.specialDamage.trait}`} 특공 조건`} value={enemy.conditionalNp ? "yes" : "no"} options={[{ value: "no", label: "미확인 / 비적용" }, { value: "yes", label: "조건 충족 확인 · 적용" }]} onChange={(value) => onChange({ ...enemy, conditionalNp: value === "yes" })} />}
    {np?.instantDeath && <>
      <LabeledSelect label={`${prefix} 즉사 무효`} value={enemy.deathImmune ? "yes" : "no"} options={[{ value: "no", label: "즉사 무효 없음 (입력 가정)" }, { value: "yes", label: "즉사 무효 확인" }]} onChange={(value) => onChange({ ...enemy, deathImmune: value === "yes" })} />
      {!np.instantDeath.ignoresDeathRate && <LabeledSelect label={`${prefix} 즉사율 확인`} value={enemy.deathRate == null ? "unknown" : "known"} options={[{ value: "unknown", label: "미확인" }, { value: "known", label: "직접 확인한 즉사율 입력" }]} onChange={(value) => onChange({ ...enemy, deathRate: value === "known" ? 100 : null })} />}
      {(np.instantDeath.ignoresDeathRate || enemy.deathRate != null) && <FgoNumber label={`${prefix} 즉사율 (‰ · 1 = 0.1%)`} value={np.instantDeath.ignoresDeathRate ? 1000 : Math.round(enemy.deathRate! * 10)} max={10000} disabled={np.instantDeath.ignoresDeathRate} onChange={(value) => onChange({ ...enemy, deathRate: value / 10 })} />}
      <FgoNumber label={`${prefix} 즉사 내성 (%) · 내성 감소 차감`} value={enemy.deathResist ?? 0} max={1000} onChange={(deathResist) => onChange({ ...enemy, deathResist })} />
    </>}
  </div>{np?.instantDeath && <p className="text-xs text-muted-foreground">적 즉사율은 클래스만으로 추정하지 않습니다. 즉사 무효 상태는 별도로 확인하세요. 내성 감소는 즉사 성공률 증가에 합산할 수 있습니다.</p>}</fieldset>;
}

const NumberValidity = createContext<(label: string, valid: boolean | undefined) => void>(() => {});
const NumberDraft = createContext<{ inputs: FgoBattleDraft["rawInputs"]; update: (label: string, input: { value: number; text: string }) => void }>({ inputs: {}, update: () => {} });
function FgoNumber({ draftKey, ...props }: Parameters<typeof BaseFgoNumber>[0] & { draftKey?: string }) {
  const report = useContext(NumberValidity);
  const draft = useContext(NumberDraft);
  const { label } = props;
  const inputKey = draftKey ?? label;
  useEffect(() => () => report(label, undefined), [report, label]);
  return <BaseFgoNumber {...props} input={draft.inputs[inputKey]} onInputChange={(input) => draft.update(inputKey, input)} onValidityChange={(valid) => report(label, valid)} />;
}
