"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { FgoCalendarData } from "@/modules/fgo/calendar-types";
import { createFgoEventDraft, createFgoEventPlanDraft, type FgoEventDraft, type FgoEventPlanDraft } from "@/modules/fgo/event-draft";
import { useFgoCalculatorDraft } from "./calculator-drafts";
import { fgoEventShopCosts, planFgoEvent } from "@/modules/fgo/event-planning";
import type { FgoEventCeBonus, FgoEventData, FgoQuestData } from "@/modules/fgo/event-types";
import { fgoDateKey } from "@/modules/fgo/summon-types";
import type { FgoCatalog, FgoRegion } from "@/modules/fgo/types";
import { FgoEmpty, FgoError, FgoImage, FgoNumber, FgoSearch, FgoSelect, fgoNumber, isFgoNumberTextValid } from "./primitives";

/** Request identity and abort both prevent superseded region/event responses leaking into a plan. */
function useEventRemote<T>(url: string | null) {
  const [attempt, setAttempt] = useState(0);
  const key = `${url}:${attempt}`;
  const [response, setResponse] = useState<{ key: string; value: T | null; error: string; loading: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => { if (!controller.signal.aborted) setResponse({ key, value: null, error: "", loading: true }); });
    requestJson<T>(url, { signal: controller.signal }, "이벤트 데이터를 불러오지 못했어요.")
      .then((value) => { if (!controller.signal.aborted) setResponse({ key, value, error: "", loading: false }); })
      .catch((reason) => { if (!controller.signal.aborted) setResponse({ key, value: null, error: getClientRequestMessage(reason, "이벤트 데이터를 불러오지 못했어요."), loading: false }); });
    return () => controller.abort();
  }, [key, url]);
  return { data: response?.key === key ? response.value : null, error: response?.key === key ? response.error : "", loading: Boolean(url && (response?.key !== key || response?.loading)), retry: () => setAttempt((value) => value + 1) };
}

export function FgoEventPlanner(props: { region: FgoRegion; catalog: FgoCatalog }) {
  return <EventPicker key={props.region} {...props} />;
}

function EventPicker({ region, catalog }: { region: FgoRegion; catalog: FgoCatalog }) {
  const [draft, setDraft] = useFgoCalculatorDraft("event", createFgoEventDraft);
  const { draftId, eventId } = draft;
  const draftInput = draft.rawInputs.draftId;
  const draftText = draftInput?.value === draftId ? draftInput.text : String(draftId);
  const draftValid = isFgoNumberTextValid(draftText, 2_147_483_647);
  const setEventId = (value: number) => setDraft((current) => ({ ...current, eventId: value }));
  const calendar = useEventRemote<FgoCalendarData>(`/api/v1/fgo/calendar?region=${region}&month=${fgoDateKey().slice(0, 7)}`);
  const event = useEventRemote<FgoEventData>(eventId ? `/api/v1/fgo/event?region=${region}&id=${eventId}` : null);
  const entries = calendar.data?.entries.filter((entry) => entry.kind === "event") ?? [];
  return <div className="space-y-5">
    <div><h2 className="text-lg font-semibold">이벤트 파밍·교환 계획</h2><p className="mt-1 text-sm leading-relaxed text-muted-foreground">실제 상점 비용과 공개 드롭 표본으로 한 노드에서 필요한 주회 수를 계산합니다. 입력은 계정의 저장 버튼으로 저장하고 다시 이어서 계획할 수 있습니다.</p></div>
    <div className="grid items-end gap-3 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">이달 서버 이벤트<FgoSelect label="파밍 이벤트 선택" value={String(eventId || "none")} onChange={(value) => { if (value !== "none") { setDraft((current) => { const rawInputs = { ...current.rawInputs }; delete rawInputs.draftId; return { ...current, eventId: Number(value), draftId: Number(value), rawInputs }; }); } }} options={[{ value: "none", label: calendar.loading ? "일정 불러오는 중…" : "이벤트를 선택하세요" }, ...entries.map((entry) => ({ value: entry.id.split(":").at(-1)!, label: entry.title }))]} /></label>
      <div className="flex min-w-0 items-end gap-2"><div className="min-w-0 flex-1"><FgoNumber label="이벤트 ID 직접 입력" value={draftId} max={2_147_483_647} input={draftInput} onInputChange={(input) => setDraft((current) => ({ ...current, rawInputs: { ...current.rawInputs, draftId: input } }))} onChange={(draftId) => setDraft((current) => ({ ...current, draftId }))} onValidityChange={() => {}} /></div><Button disabled={!draftValid || draftId <= 0} onClick={() => { if (eventId === draftId) event.retry(); else setEventId(draftId); }}>불러오기</Button></div>
    </div>
    {calendar.error && <FgoError message="서버 일정 조회에 실패했어요. 이벤트 ID로 조회할 수 있어요." onRetry={calendar.retry} />}
    {event.loading && <p role="status" className="text-sm text-muted-foreground">상점과 반복 퀘스트 불러오는 중…</p>}
    {event.error && <FgoError message={event.error} onRetry={event.retry} />}
    {event.data ? <EventPlan key={event.data.id} event={event.data} catalog={catalog} draft={draft} setDraft={setDraft} /> : !event.loading && !event.error && <FgoEmpty title="이벤트를 선택해 주세요" description="이달 일정에서 선택하거나 Atlas Academy의 이벤트 ID를 입력하세요. 종료된 이벤트도 자료 조회가 가능합니다." />}
  </div>;
}

type SetEventDraft = Dispatch<SetStateAction<FgoEventDraft>>;
type UpdatePlan = (update: (current: FgoEventPlanDraft) => FgoEventPlanDraft) => void;

function EventPlan({ event, catalog, draft, setDraft }: { event: FgoEventData; catalog: FgoCatalog; draft: FgoEventDraft; setDraft: SetEventDraft }) {
  // Defaults remain local until the first user edit; loading event data must not create an account change.
  const createInitial = () => createFgoEventPlanDraft(Math.min(87600, Math.max(0, Math.floor((Date.parse(event.endAt) - Date.now()) / 3_600_000))));
  const [initial] = useState(createInitial);
  const values = draft.plans[String(event.id)] ?? initial;
  const updatePlan: UpdatePlan = (update) => setDraft((current) => ({ ...current, plans: { ...current.plans, [event.id]: update(current.plans[String(event.id)] ?? createInitial()) } }));
  const { purchases, owned, bonuses, search, questKey, currentAp, hours, maxAp, percentageBonuses, pointTargets, pointBase, apDiscount, effectiveAp } = values;
  const pointCurrencies = [...event.currencies.filter((currency) => currency.kind === "point"), { id: 0, name: "직접 확인한 포인트", icon: "", traits: [], kind: "point" as const }];
  const numberProps = (key: string, onChange: (plan: FgoEventPlanDraft, value: number) => FgoEventPlanDraft) => ({
    input: values.rawInputs[key],
    onInputChange: (input: { value: number; text: string }) => updatePlan((current) => ({ ...current, rawInputs: { ...current.rawInputs, [key]: input } })),
    onChange: (next: number) => updatePlan((current) => onChange(current, next)),
    onValidityChange: () => {},
  });
  const numberValid = (key: string, value: number, max = 2_000_000_000) => {
    const raw = values.rawInputs[key];
    return isFgoNumberTextValid(raw?.value === value ? raw.text : String(value), max);
  };
  const questId = Number(questKey.split(":")[0]);
  const phase = Number(questKey.split(":")[1]);
  const quest = useEventRemote<FgoQuestData>(questId ? `/api/v1/fgo/quest?region=${event.region}&id=${questId}&phase=${phase}` : null);
  const valid = maxAp > 0 && numberValid("ap", currentAp) && numberValid("hours", hours, 87600) && numberValid("maxAp", maxAp, 1000) && (effectiveAp === null ? numberValid("apDiscount", apDiscount, 100) : numberValid("effectiveAp", effectiveAp, 1000))
    && event.shop.every((row) => numberValid(`purchase:${row.id}`, purchases[String(row.id)] ?? 0, row.limit > 0 ? row.limit : 1_000_000))
    && event.currencies.every((currency) => numberValid(`owned:${currency.id}`, owned[String(currency.id)] ?? 0) && numberValid(`bonus:${currency.id}`, bonuses[String(currency.id)] ?? 0, 1000) && numberValid(`percent:${currency.id}`, percentageBonuses[String(currency.id)] ?? 0, 10000))
    && pointCurrencies.every((currency) => numberValid(`pointTarget:${currency.id}`, pointTargets[String(currency.id)] ?? 0) && numberValid(`pointBase:${currency.id}`, pointBase[String(currency.id)] ?? 0) && numberValid(`owned:${currency.id}`, owned[String(currency.id)] ?? 0) && numberValid(`percent:${currency.id}`, percentageBonuses[String(currency.id)] ?? 0, 10000));
  let plan: ReturnType<typeof planFgoEvent> | null = null;
  if (valid) {
    try { plan = planFgoEvent(event, quest.data, { purchases, owned, bonuses, percentageBonuses, pointTargets, pointBase, apDiscount, effectiveAp, currentAp, remainingHours: hours, maxAp }); }
    catch { /* A changed upstream limit must not expose a stale or invalid calculation. */ }
  }
  const items = new Map([...event.currencies, ...pointCurrencies].map((currency) => [currency.id, currency]));
  const display = (value: number | null) => value === null ? "자료 부족" : fgoNumber(value);
  return <div className="space-y-5">
    <div className="rounded-xl border bg-card p-4"><h3 className="break-words font-semibold">{event.name}</h3><p className="mt-1 text-xs text-muted-foreground">{fgoDateKey(event.startAt)} ~ {fgoDateKey(event.endAt)} · {event.region}</p><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{event.notice}</p><a className="mt-2 inline-block text-xs underline" href={event.sourceUrl} target="_blank" rel="noopener noreferrer">이벤트 자료 출처</a></div>
    <section className="space-y-3"><h3 className="font-semibold">1. 교환 목표</h3><p className="text-xs text-muted-foreground">입력 단위는 교환 횟수입니다. 이미 구매한 횟수는 제외하고 남은 목표만 입력하세요.</p><FgoSearch value={search} onChange={(search) => updatePlan((current) => ({ ...current, search: search.slice(0, 64) }))} placeholder="교환 보상 검색" />
      <div className="grid gap-3 lg:grid-cols-2">{event.shop.filter((row) => row.name.includes(search)).map((row) => {
        const rewardId = row.rewardIds[0];
        const reward = catalog.items.find((item) => item.id === rewardId);
        const entity = [...catalog.equips, ...catalog.servants].find((entry) => entry.id === rewardId);
        const icon = reward?.icon ?? entity?.face ?? row.rewardIcon;
        return <article key={row.id} className="min-w-0 rounded-xl border bg-card p-3"><div className="flex items-start gap-3">{icon && <FgoImage src={icon} alt={row.name} className="size-12 shrink-0 rounded-lg" />}<div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{row.name} × {row.quantity}</p><p className="mt-1 break-words text-xs text-muted-foreground">1회: {fgoEventShopCosts(row).map((cost) => `${items.get(cost.currencyId)?.name ?? cost.currencyId} ${fgoNumber(cost.unitCost)}개`).join(" + ")} · 한도 {row.limit > 0 ? `${row.limit}회` : "제한 미표시"}</p>{row.conditions.length > 0 && <p className="mt-1 break-words text-xs text-amber-700 dark:text-amber-400">조건: {row.conditions.join(" / ")}</p>}</div></div><div className="mt-3"><FgoNumber label={`${row.name} 교환 횟수 (${row.id})`} value={purchases[String(row.id)] ?? 0} max={row.limit > 0 ? row.limit : 1_000_000} {...numberProps(`purchase:${row.id}`, (current, value) => ({ ...current, purchases: { ...current.purchases, [row.id]: value } }))} /></div></article>;
      })}</div>{!event.shop.length && <p className="text-sm text-muted-foreground">이 이벤트에 계산 가능한 아이템 상점이 없어요.</p>}
    </section>
    <section className="space-y-3"><h3 className="font-semibold">2. 보유 화폐와 드롭 보너스</h3><div className="grid gap-3 lg:grid-cols-2">{event.currencies.filter((currency) => currency.kind !== "point").map((currency) => <article key={currency.id} className="min-w-0 rounded-xl border p-3"><div className="mb-3 flex items-center gap-2"><FgoImage src={currency.icon} alt={currency.name} className="size-10 shrink-0 rounded-lg" /><span className="break-words text-sm font-medium">{currency.name}</span></div><div className="grid grid-cols-2 gap-3"><FgoNumber label={`${currency.name} 보유량`} value={owned[String(currency.id)] ?? 0} {...numberProps(`owned:${currency.id}`, (current, value) => ({ ...current, owned: { ...current.owned, [currency.id]: value } }))} /><FgoNumber label={`${currency.name} 묶음당 추가 개수`} value={bonuses[String(currency.id)] ?? 0} max={1000} {...numberProps(`bonus:${currency.id}`, (current, value) => ({ ...current, bonuses: { ...current.bonuses, [currency.id]: value } }))} /><FgoNumber label={`${currency.name} 획득량 증가 (%)`} value={percentageBonuses[String(currency.id)] ?? 0} max={10000} {...numberProps(`percent:${currency.id}`, (current, value) => ({ ...current, percentageBonuses: { ...current.percentageBonuses, [currency.id]: value } }))} /></div></article>)}</div>
      <p className="text-xs leading-relaxed text-muted-foreground">획득량 증가율은 확인된 효과만 입력하세요. 드롭 발생 확률이나 적 출현율 증가와 다릅니다.</p>
      <div className="grid gap-3 lg:grid-cols-2">{pointCurrencies.map((currency) => <article key={currency.id} className="min-w-0 space-y-3 rounded-xl border p-3"><div className="flex items-center gap-2">{currency.icon && <FgoImage src={currency.icon} alt={currency.name} className="size-10 shrink-0 rounded-lg" />}<h4 className="break-words text-sm font-medium">{currency.name}</h4></div><div className="grid gap-3 sm:grid-cols-2">
        <FgoNumber label={`${currency.name} 목표 누적량`} value={pointTargets[String(currency.id)] ?? 0} {...numberProps(`pointTarget:${currency.id}`, (current, value) => ({ ...current, pointTargets: { ...current.pointTargets, [currency.id]: value } }))} />
        <FgoNumber label={`${currency.name} 현재 누적량`} value={owned[String(currency.id)] ?? 0} {...numberProps(`owned:${currency.id}`, (current, value) => ({ ...current, owned: { ...current.owned, [currency.id]: value } }))} />
        <FgoNumber label={`${currency.name} 주회당 기본 기대량 (직접 확인)`} value={pointBase[String(currency.id)] ?? 0} {...numberProps(`pointBase:${currency.id}`, (current, value) => ({ ...current, pointBase: { ...current.pointBase, [currency.id]: value } }))} />
        <FgoNumber label={`${currency.name} 획득량 증가 (%)`} value={percentageBonuses[String(currency.id)] ?? 0} max={10000} {...numberProps(`percent:${currency.id}`, (current, value) => ({ ...current, percentageBonuses: { ...current.percentageBonuses, [currency.id]: value } }))} />
      </div><p className="text-xs leading-relaxed text-muted-foreground">현재 노드의 보너스 적용 전 평균 포인트를 확인해 입력하세요. 0이면 공개 표본을 사용하며, 표본도 없으면 자료 부족으로 표시합니다. 직접 입력 평균에는 증가율을 곱하므로 묶음별 반올림 차이가 있을 수 있습니다.</p></article>)}</div>
      <EventCePicker event={event} catalog={catalog} values={values} updatePlan={updatePlan} onApply={(bonuses) => updatePlan((current) => {
        const rawInputs = { ...current.rawInputs };
        const flat = { ...current.bonuses }, percent = { ...current.percentageBonuses };
        for (const bonus of bonuses) {
          const isPercent = bonus.kind === "percent";
          delete rawInputs[`${isPercent ? "percent" : "bonus"}:${bonus.itemId}`];
          const target = isPercent ? percent : flat;
          target[String(bonus.itemId)] = Math.min(isPercent ? 10000 : 1000, (current.limitBreak === "mlb" ? bonus.maxLimitBreak : bonus.normal) * current.copies);
        }
        return { ...current, bonuses: flat, percentageBonuses: percent, rawInputs };
      })} />
    </section>
    <section className="space-y-3"><h3 className="font-semibold">3. 주회 노드와 AP</h3><FgoSelect label="이벤트 주회 퀘스트" value={questKey} onChange={(questKey) => updatePlan((current) => {
        const rawInputs = { ...current.rawInputs };
        for (const key of Object.keys(rawInputs)) if (key.startsWith("pointBase:") || key === "effectiveAp") delete rawInputs[key];
        return { ...current, questKey, pointBase: {}, effectiveAp: null, rawInputs };
      })} options={[{ value: "none", label: "반복 퀘스트를 선택하세요" }, ...event.quests.flatMap((row) => row.phases.map((phase) => ({ value: `${row.id}:${phase}`, label: `${row.name} · Lv.${row.recommendLevel} · ${row.ap}AP${row.phases.length > 1 ? ` · ${phase}페이즈` : ""}` })))]} />
      {!event.quests.length && <p className="text-sm text-muted-foreground">공개된 반복 퀘스트가 없어요.</p>}
      {quest.loading && <p role="status" className="text-sm">드롭 통계 불러오는 중…</p>}{quest.error && <FgoError message={quest.error} onRetry={quest.retry} />}
      {quest.data && <div className="space-y-2 rounded-xl bg-muted/40 p-3"><p className="text-xs leading-relaxed text-muted-foreground">통계 출처: {quest.data.sourceRegion} · {quest.data.notice}</p><p className="text-sm">웨이브: {quest.data.waves.map((wave) => wave.enemies.length).join(" - ") || "미제공"}</p><a className="text-xs underline" href={quest.data.sourceUrl} target="_blank" rel="noopener noreferrer">퀘스트 전투·드롭 원문</a></div>}
      <p className="text-xs text-muted-foreground">노드를 바꾸면 직접 입력한 기본 포인트 기대량을 초기화합니다. AP와 포인트의 이벤트별 정수 처리 규칙은 자동 확인하지 않습니다. 게임에 표시된 할인 후 AP를 직접 입력하면 해당 값을 우선 적용합니다.</p><label className="grid gap-1.5 text-xs text-muted-foreground">AP 비용 적용 방식<FgoSelect label="AP 비용 적용 방식" value={effectiveAp === null ? "discount" : "confirmed"} onChange={(mode) => updatePlan((current) => {
        const rawInputs = { ...current.rawInputs };
        const effectiveAp = mode === "confirmed" ? (quest.data?.ap ?? 0) : null;
        if (effectiveAp === null) delete rawInputs.effectiveAp;
        else rawInputs.effectiveAp = { value: effectiveAp, text: "" };
        return { ...current, effectiveAp, rawInputs };
      })} options={[{ value: "discount", label: "할인율로 추정 (소수점 버림 가정)" }, { value: "confirmed", label: "게임에서 확인한 AP 직접 입력" }]} /></label><div className="grid gap-3 sm:grid-cols-2">{effectiveAp === null ? <FgoNumber label="확인한 AP 할인율 (%)" value={apDiscount} max={100} {...numberProps("apDiscount", (current, apDiscount) => ({ ...current, apDiscount }))} /> : <FgoNumber label="게임에서 확인한 주회당 AP" value={effectiveAp} max={1000} {...numberProps("effectiveAp", (current, effectiveAp) => ({ ...current, effectiveAp }))} />}<FgoNumber label="현재 사용 가능한 AP" value={currentAp} {...numberProps("ap", (current, currentAp) => ({ ...current, currentAp }))} /><FgoNumber label="앞으로 자연 회복할 시간" value={hours} max={87600} {...numberProps("hours", (current, hours) => ({ ...current, hours }))} /><FgoNumber label="금사과 1개 회복 AP (최대 AP)" value={maxAp} max={1000} {...numberProps("maxAp", (current, maxAp) => ({ ...current, maxAp }))} /></div>
    </section>
    {plan ? <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="이벤트 파밍 계산 결과"><h3 className="font-semibold">예상 파밍 결과</h3>{plan.currencies.map((currency) => <div key={currency.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"><span className="min-w-0 break-words">{items.get(currency.id)?.name} · 부족 {fgoNumber(currency.missing)}개</span><span>{currency.expectedPerRun === null ? "해당 노드 통계 없음" : `주회당 ${currency.expectedPerRun.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}개`} · {display(currency.runs)}회</span></div>)}{plan.apPerRun !== null && <p className="text-xs text-muted-foreground">주회당 {plan.apPerRun}AP · {effectiveAp === null ? `할인 ${apDiscount}% · 소수점 버림 가정` : "게임 표시 AP 직접 입력"}</p>}{!plan.currencies.length && <p className="text-sm text-muted-foreground">교환 목표 횟수를 입력하세요.</p>}
      <p className="break-words text-lg font-semibold">필요 {display(plan.runs)}회 · {display(plan.ap)}AP</p><p className="text-sm">현재·자연 회복 {fgoNumber(plan.naturalAp)}AP · 추가 {display(plan.extraAp)}AP</p><p className="text-sm">금사과만 사용하면 {display(plan.goldApples)}개 / 동사과만 사용하면 {display(plan.bronzeApples)}개</p><p className="text-xs leading-relaxed text-muted-foreground">화폐를 동시에 얻으므로 가장 오래 걸리는 화폐 기준입니다. 평균 드롭의 기대량으로 계산하며 완료를 보장하지 않습니다. 자연 회복은 5분에 1AP, 회복 손실·랭크업은 미반영입니다. 포인트와 화폐는 같은 노드의 동시 획득을 가정하며, 입력한 AP·획득량 보너스를 반영합니다. 획득량 %는 기본 기대량에 비례 적용한 추정치로 이벤트별 정수 처리에 따른 차이가 있을 수 있습니다.</p>
    </section> : <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">입력을 확인하세요. 수량은 범위 안의 정수, 금사과 회복 AP는 1 이상이어야 합니다. 올바른 입력 전에는 결과를 표시하지 않습니다.</p>}
  </div>;
}

function EventCePicker({ event, catalog, values, updatePlan, onApply }: { event: FgoEventData; catalog: FgoCatalog; values: FgoEventPlanDraft; updatePlan: UpdatePlan; onApply: (values: FgoEventCeBonus[]) => void }) {
  const { ceSearch: search, equipId, copies, limitBreak } = values;
  const copiesInput = values.rawInputs.copies;
  const copiesValid = isFgoNumberTextValid(copiesInput?.value === copies ? copiesInput.text : String(copies), 6);
  const remote = useEventRemote<{ bonuses: FgoEventCeBonus[]; notice: string }>(equipId ? `/api/v1/fgo/event?region=${event.region}&id=${event.id}&equipId=${equipId}` : null);
  const candidates = search.trim() ? catalog.equips.filter((row) => row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) || String(row.collectionNo) === search).slice(0, 8) : [];
  return <div className="space-y-3 rounded-xl border p-3"><h4 className="text-sm font-medium">보너스 예장 확인</h4><p className="text-xs leading-relaxed text-muted-foreground">예장을 이름·도감번호로 검색하면 실제 일반/최대해방 개수·포인트 증가율을 확인합니다. 이벤트 전체 예장 목록은 자동 제공하지 않습니다.</p><FgoSearch value={search} onChange={(ceSearch) => updatePlan((current) => ({ ...current, ceSearch: ceSearch.slice(0, 64) }))} placeholder="보너스 예장 이름 또는 도감번호" /><div className="grid gap-2 sm:grid-cols-2">{candidates.map((equip) => <Button key={equip.id} variant={equipId === equip.id ? "secondary" : "outline"} size="content" className="min-w-0 justify-start text-left" onClick={() => updatePlan((current) => ({ ...current, equipId: equip.id }))}><FgoImage src={equip.face} alt={equip.name} retry={false} className="size-10 shrink-0 rounded" /><span className="min-w-0 break-words">{equip.name}</span></Button>)}</div>
    {remote.loading && <p role="status" className="text-xs">예장 보너스 확인 중…</p>}{remote.error && <FgoError message={remote.error} onRetry={remote.retry} />}
    {remote.data && <div className="space-y-3"><p className="text-xs text-muted-foreground">{remote.data.notice}</p>{remote.data.bonuses.map((bonus) => <p key={`${bonus.itemId}:${bonus.kind ?? "flat"}`} className="text-sm">{bonus.name} · {event.currencies.find((row) => row.id === bonus.itemId)?.name}: 일반 +{bonus.normal}{bonus.kind === "percent" ? "%" : ""} / 최대해방 +{bonus.maxLimitBreak}{bonus.kind === "percent" ? "% (포인트 획득량)" : ""}</p>)}{!remote.data.bonuses.length ? <p className="text-sm">이 이벤트의 개수·포인트 보너스가 확인되지 않았어요. 게임에서 확인한 값을 직접 입력할 수 있어요.</p> : <><div className="grid gap-3 sm:grid-cols-2"><FgoSelect label="보너스 예장 해방 상태" value={limitBreak} onChange={(limitBreak) => updatePlan((current) => ({ ...current, limitBreak: limitBreak === "mlb" ? "mlb" : "normal" }))} options={[{ value: "normal", label: "일반" }, { value: "mlb", label: "최대해방" }]} /><FgoNumber label="같은 보너스 예장 장착 수" value={copies} max={6} input={copiesInput} onInputChange={(input) => updatePlan((current) => ({ ...current, rawInputs: { ...current.rawInputs, copies: input } }))} onChange={(copies) => updatePlan((current) => ({ ...current, copies }))} onValidityChange={() => {}} /></div><Button variant="outline" disabled={!copiesValid} onClick={() => onApply(remote.data!.bonuses)}>이 예장 구성으로 보너스 설정</Button><p className="text-xs text-muted-foreground">확인된 대상의 개수 또는 증가율 합계를 바꿉니다. 다른 예장·파티·서포트 보너스는 해당 입력에 직접 합산하세요.</p></>}</div>}
  </div>;
}
