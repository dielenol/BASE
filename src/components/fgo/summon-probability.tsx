"use client";

import { useEffect, useState, type SetStateAction } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { fgoBannerRate, fgoCopyDistribution, fgoElevenPullDistribution, fgoGuaranteedPoolDistribution, fgoOrdinaryDraws, fgoPaidDailyDraws } from "@/modules/fgo/summon-advanced-engine";
import type { FgoCopyDistribution, FgoElevenSlotKind, FgoSummonBannerData } from "@/modules/fgo/summon-advanced-types";
import type { FgoCatalog, FgoRegion } from "@/modules/fgo/types";
import { createFgoProbabilityDraft, type FgoProbabilityDraft } from "@/modules/fgo/probability-draft";
import { FgoImage, FgoNumber, FgoSelect, fgoNumber, isFgoNumberTextValid } from "./primitives";
import { useFgoCalculatorDraft } from "./calculator-drafts";

type Mode = "ordinary" | "daily" | "guaranteed" | "eleven";
const slotOrders = [
  { value: "ordinary-rarity-servant", label: "일반 → ★4+ → 서번트" },
  { value: "ordinary-servant-rarity", label: "일반 → 서번트 → ★4+" },
  { value: "rarity-ordinary-servant", label: "★4+ → 일반 → 서번트" },
  { value: "rarity-servant-ordinary", label: "★4+ → 서번트 → 일반" },
  { value: "servant-ordinary-rarity", label: "서번트 → 일반 → ★4+" },
  { value: "servant-rarity-ordinary", label: "서번트 → ★4+ → 일반" },
];
const sourceLinks = [
  { label: "한국 소환 확률표", url: "https://guide.netmarble.com/fgok/1830" },
  { label: "일본 소환 규칙·일일 유료·반복 천장", url: "https://news.fate-go.jp/2024/9th_pickup2/" },
  { label: "일본 확정 소환 FAQ", url: "https://faq.fate-go.jp/faq/show/1457?site_domain=default" },
  { label: "일본 11연 보장 안내", url: "https://news.fate-go.jp/2026/09/halloween2026_cp_pu/" },
];
const percent = (value: number) => `${(value * 100).toLocaleString("ko-KR", { maximumFractionDigits: 6 })}%`;
const validRate = (value: string) => /^\d+(\.\d{0,6})?$/.test(value) && Number(value) <= 100;
export function FgoSummonProbability(props: { region: FgoRegion; catalog: FgoCatalog }) {
  return <ProbabilityCalculator key={props.region} {...props} />;
}
function ProbabilityCalculator({ region, catalog }: { region: FgoRegion; catalog: FgoCatalog }) {
  const [draft, setDraft] = useFgoCalculatorDraft("probability", () => createFgoProbabilityDraft(region));
  const { source, bannerId, variantIndex, targetId, mode, rateText, rarityRateText, servantRateText, slotOrder, extraGuaranteedSlots, values, pity } = draft;
  function setField<K extends keyof FgoProbabilityDraft>(key: K, next: SetStateAction<FgoProbabilityDraft[K]>) {
    setDraft((current) => ({ ...current, [key]: typeof next === "function" ? (next as (value: FgoProbabilityDraft[K]) => FgoProbabilityDraft[K])(current[key]) : next }));
  }
  const setSource = (value: string) => setField("source", value === "JP" ? "JP" : "manual");
  const setBannerId = (value: string) => setField("bannerId", value);
  const setVariantIndex = (value: string) => setField("variantIndex", value);
  const setTargetId = (value: string) => setField("targetId", value);
  const setMode = (value: Mode) => setField("mode", value);
  const setRateText = (value: string) => setField("rateText", value);
  const setRarityRateText = (value: string) => setField("rarityRateText", value);
  const setServantRateText = (value: string) => setField("servantRateText", value);
  const setSlotOrder = (value: string) => setField("slotOrder", value as FgoProbabilityDraft["slotOrder"]);
  const setValues = (value: SetStateAction<FgoProbabilityDraft["values"]>) => setField("values", value);
  const setPity = (value: boolean) => setField("pity", value);
  const [data, setData] = useState<FgoSummonBannerData | null>(null);
  const [loading, setLoading] = useState(source === "JP");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (source !== "JP") return;
    const controller = new AbortController();
    void fetch("/api/v1/fgo/summon-banners?region=JP", { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("일본 배너 참고 데이터를 불러오지 못했습니다.");
      const next = await response.json() as FgoSummonBannerData;
      if (!controller.signal.aborted) setData(next);
    }).catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "배너를 불러오지 못했습니다."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [source, retry]);
  const banner = source === "JP" ? data?.banners.find((row) => row.id === bannerId) : undefined;
  const entities = banner ? [...banner.servants, ...banner.equips] : source === "manual" ? [...catalog.servants, ...catalog.equips] : [];
  const target = entities.find((entity) => `${entity.kind}:${entity.id}` === targetId);
  const variant = banner?.variants[Number(variantIndex)];
  const referenceRate = target && variant ? fgoBannerRate(variant.groups, target.collectionNo, target.kind === "servant") : null;
  const rateValid = validRate(rateText);
  const rarityEligible = Boolean(target && target.rarity >= 4);
  const servantEligible = target?.kind === "servant" && target.rarity >= 3;
  const slotsValid = mode === "guaranteed" ? extraGuaranteedSlots.every((slot) => validRate(slot.rateText)) : mode !== "eleven" || Boolean(target && (!rarityEligible || validRate(rarityRateText)) && (!servantEligible || validRate(servantRateText)));
  const activeKeys = mode === "ordinary" ? ["quartz", "tickets", "bonusProgress", ...(pity ? ["pityProgress"] : [])] : mode === "eleven" ? ["quartz", ...(pity ? ["pityProgress"] : [])] : mode === "daily" ? ["paidQuartz", "days", ...(pity ? ["pityProgress"] : [])] : ["paidQuartz", "poolCount", "targetCount", "guaranteedDraws", "cost", "ordinaryDraws"];
  const badNumber = activeKeys.some((key) => {
    const input = draft.rawInputs[`${mode}:${key}`];
    if (!input || input.value !== values[key as keyof typeof values]) return false;
    const max = key === "quartz" ? 30_000 : key === "bonusProgress" ? 9 : key === "pityProgress" ? 329 : key === "guaranteedDraws" ? 5 : key === "poolCount" || key === "targetCount" ? 1000 : 10_000;
    return !isFgoNumberTextValid(input.text, max);
  });
  const canPity = mode !== "guaranteed" && target?.kind !== "equip" && (!target || target.rarity === 5);
  let result: FgoCopyDistribution | null = null;
  let summary = "";
  let calculationError = "";
  if (rateValid && slotsValid && !badNumber) {
    try {
      if (mode === "ordinary") {
        const pulls = fgoOrdinaryDraws(values.quartz, values.tickets, values.bonusProgress);
        result = fgoCopyDistribution(pulls.draws, Number(rateText) / 100, { enabled: pity && canPity, progress: values.pityProgress });
        summary = `${fgoNumber(pulls.draws)}회 · 기본 ${fgoNumber(pulls.base)} + 보너스 ${fgoNumber(pulls.bonus)} · 성정석 ${fgoNumber(pulls.quartzSpent)}개 사용`;
      } else if (mode === "eleven") {
        const batches = Math.floor(values.quartz / 30);
        result = fgoElevenPullDistribution(batches, { ordinaryRate: Number(rateText) / 100, rarityRate: rarityEligible ? Number(rarityRateText) / 100 : 0, servantRate: servantEligible ? Number(servantRateText) / 100 : 0, order: slotOrder.split("-") as FgoElevenSlotKind[] }, { enabled: pity && canPity, progress: values.pityProgress });
        summary = `직접 입력 슬롯 모델 · ${fgoNumber(batches)}묶음 · ${fgoNumber(batches * 11)}회 · 성정석 ${fgoNumber(batches * 30)}개 사용 · 남은 성정석 ${fgoNumber(values.quartz % 30)}개`;
      } else if (mode === "daily") {
        const pulls = fgoPaidDailyDraws(values.paidQuartz, values.days);
        result = fgoCopyDistribution(pulls.draws, Number(rateText) / 100, { enabled: pity && canPity, progress: values.pityProgress });
        summary = `${fgoNumber(pulls.draws)}회 · 유료 성정석 ${fgoNumber(pulls.paidQuartzSpent)}개 사용 · 보너스 없음`;
      } else {
        if (values.cost < 1) throw new RangeError("확정 소환 비용은 유료 성정석 1개 이상으로 입력하세요.");
        if (values.paidQuartz < values.cost) throw new RangeError("유료 성정석 예산이 확정 소환 비용보다 부족합니다.");
        if (values.guaranteedDraws < 1) throw new RangeError("기본 확정 슬롯은 1~5회로 입력하세요.");
        result = fgoGuaranteedPoolDistribution(values.targetCount, values.poolCount, values.guaranteedDraws, values.ordinaryDraws, Number(rateText) / 100, extraGuaranteedSlots.map((slot) => Number(slot.rateText) / 100));
        summary = `확정 슬롯 ${values.guaranteedDraws}회 (${values.targetCount}/${values.poolCount})${extraGuaranteedSlots.length ? ` + 다른 보장 슬롯 ${extraGuaranteedSlots.length}회` : ""} + 일반 추첨 ${values.ordinaryDraws}회 · 유료 성정석 ${values.cost}개 사용`;
      }
    } catch (reason) { calculationError = reason instanceof Error ? reason.message : "입력 범위를 확인하세요."; }
  }
  function field(key: keyof typeof values, label: string, max: number) {
    const rawKey = `${mode}:${key}`;
    return <FgoNumber key={rawKey} label={label} value={values[key]} max={max} input={draft.rawInputs[rawKey]} onInputChange={(input) => setDraft((current) => ({ ...current, rawInputs: { ...current.rawInputs, [rawKey]: input } }))} onChange={(value) => setValues((current) => ({ ...current, [key]: value }))} />;
  }
  function changePity(enabled: boolean) {
    setPity(enabled);
  }
  function changeMode(next: Mode) {
    if (next === mode) return;
    setMode(next); setPity(false);
  }
  function changeTarget(value: string) { setTargetId(value); setRarityRateText(""); setServantRateText(""); setField("extraGuaranteedSlots", (slots) => slots.map((slot) => ({ ...slot, rateText: "" }))); changePity(false); }
  function clearTarget() { changeTarget(""); }
  return <div className="space-y-6">
    <Alert><AlertTitle>복수 획득 확률·유료 소환 비교</AlertTitle><AlertDescription>선택 대상의 추가 1~5개 획득 확률을 계산합니다. 이 도구의 예산은 계정 재화와 소환 계획을 변경하지 않습니다. 기본 0.8%와 확정 풀·비용은 예시이므로 게임 내 확률표와 소환 안내로 확인하세요.</AlertDescription></Alert>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">배너와 픽업 대상</h2>
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">확률 자료<FgoSelect label="확률 자료" value={source} onChange={(value) => { setSource(value); setLoading(value === "JP"); setError(""); setBannerId(""); clearTarget(); }} options={[{ value: "manual", label: `${region} 직접 입력` }, { value: "JP", label: "일본 배너 참고 (한국 일정 아님)" }]} /></label>
      {source === "JP" && <>
        <p className="text-xs leading-relaxed text-muted-foreground">일본 배너·일본 도감으로만 표시합니다. 한국 개최일·확률을 뜻하지 않습니다. Chaldea 커뮤니티 자료의 그룹 가중치를 확률(%)로 해석하고 그룹 내부는 균등 배분합니다. 공식 개별 확률을 확보한 경우 아래에 직접 입력하세요.</p>
        {loading && <p role="status" className="text-sm text-muted-foreground">일본 배너를 불러오는 중…</p>}
        {error && <div role="alert" className="space-y-2 text-sm text-destructive"><p>{error}</p><Button variant="outline" onClick={() => { setLoading(true); setError(""); setRetry((value) => value + 1); }}>배너 다시 불러오기</Button></div>}
        <SearchableSelect ariaLabel="일본 참고 배너" placeholder="일본 배너 선택" value={bannerId} className="h-auto min-h-9 whitespace-normal text-left" onValueChange={(value) => { setBannerId(value); setVariantIndex("0"); clearTarget(); }} options={(data?.banners ?? []).map((row) => ({ value: row.id, label: row.name, description: row.start ? `일본 시작 ${new Date(row.start * 1000).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" })}` : "일본 일정 미상" }))} />
        {banner && <>
          <p className="break-words text-sm">{banner.name} {banner.sourceUrl && <a className="underline underline-offset-4" href={banner.sourceUrl} target="_blank" rel="noopener noreferrer">공식 안내</a>}</p>
          {banner.variants.length > 0 ? <FgoSelect label="일본 배너 세부 픽업" value={variantIndex} onChange={(value) => { setVariantIndex(value); setRarityRateText(""); setServantRateText(""); setField("extraGuaranteedSlots", (slots) => slots.map((slot) => ({ ...slot, rateText: "" }))); changePity(false); }} options={banner.variants.map((row, index) => ({ value: String(index), label: row.title }))} /> : <p className="text-sm text-muted-foreground">이 배너에는 확률 자료가 없습니다. 공식 개별 확률을 직접 입력하세요.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{[...banner.servants, ...banner.equips].map((entity) => <article key={`${entity.kind}:${entity.id}`} className="min-w-0 space-y-2 rounded-lg border p-2"><FgoImage src={entity.face} alt={entity.name} className="aspect-square rounded" /><p className="break-words text-xs">{entity.kind === "equip" ? "픽업 개념예장" : "픽업 서번트"} · ★{entity.rarity} {entity.name}</p></article>)}</div>
          {(banner.missingServants.length > 0 || banner.missingEquips.length > 0) && <p className="text-xs text-muted-foreground">도감에서 확인되지 않은 대상: 서번트 {banner.missingServants.join(", ") || "없음"} / 예장 {banner.missingEquips.join(", ") || "없음"} (일본 도감 번호). 이미지를 추정하지 않습니다.</p>}
        </>}
      </>}
      <SearchableSelect ariaLabel="확률 계산 대상" placeholder={mode === "eleven" ? "11연 슬롯 계산 대상 선택 (필수)" : source === "manual" ? "서번트 또는 개념예장 선택 (선택 사항)" : "일본 배너의 계산 대상 선택"} value={targetId} className="h-auto min-h-9 whitespace-normal text-left" onValueChange={changeTarget} options={entities.map((entity) => ({ value: `${entity.kind}:${entity.id}`, label: entity.name, description: `${entity.kind === "equip" ? "개념예장" : "서번트"} · ★${entity.rarity} · No.${entity.collectionNo}` }))} />
      {target && <div className="flex items-center gap-3"><FgoImage src={target.face} alt={`계산 대상 ${target.name}`} className="size-16 shrink-0 rounded" /><p className="min-w-0 break-words text-sm">{target.name} · 추가 획득 확률</p></div>}
      {referenceRate !== null && <div className="flex flex-wrap items-center gap-2 text-sm"><span>자료 기반 개별 확률 가정: {referenceRate.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}%</span><Button variant="outline" size="sm" onClick={() => setRateText(String(Number(referenceRate.toFixed(6))))}>참고 확률 적용</Button></div>}
    </section>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">소환 방식·예산</h2>
      <FgoSelect label="소환 방식" value={mode} onChange={(value) => changeMode(value as Mode)} options={[{ value: "ordinary", label: "단차 성정석·호부 (10+1)" }, { value: "daily", label: "유료 일일 1회 (유료 1개/일)" }, { value: "guaranteed", label: "복주머니·복수 보장 풀" }, { value: "eleven", label: "11연 슬롯 모델 (직접 입력)" }]} />
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">{mode === "guaranteed" ? "확정 외 일반 추첨 개별 확률 (%)" : "대상 개별 확률 (%)"}<Input aria-label="대상 개별 확률 (%)" inputMode="decimal" maxLength={64} value={rateText} aria-invalid={!rateValid} onChange={(event) => setRateText(event.target.value)} />{!rateValid && <span role="alert" className="text-destructive">0~100%, 소수 여섯째 자리까지 입력하세요.</span>}</label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {mode === "ordinary" && <>{field("quartz", "일반 성정석 예산", 30_000)}{field("tickets", "호부 예산", 10_000)}{field("bonusProgress", "10+1 보너스 진행 (0~9)", 9)}</>}
        {mode === "eleven" && field("quartz", "11연 성정석 예산", 30_000)}
        {mode === "daily" && <>{field("paidQuartz", "유료 성정석 예산", 10_000)}{field("days", "같은 배너의 이용 가능 일수", 10_000)}</>}
        {mode === "guaranteed" && <>{field("paidQuartz", "유료 성정석 예산", 10_000)}{field("cost", "확정 소환 유료 성정석 비용", 10_000)}{field("poolCount", "확정 풀 전체 대상 수", 1000)}{field("targetCount", "확정 풀 중 원하는 대상 수", 1000)}{field("guaranteedDraws", "같은 풀의 확정 슬롯 수 (1~5)", 5)}{field("ordinaryDraws", "확정 슬롯 외 일반 추첨 횟수", 10_000)}</>}
      </div>
      {mode === "ordinary" && <p className="text-xs leading-relaxed text-muted-foreground">1회 소환을 반복하는 모델입니다. 10회마다 추가되는 보너스 1회는 11연 묶음의 레어리티·서번트 보장과 별개입니다. 11연으로 사용할 예산은 소환 방식을 바꿔 계산하세요.</p>}
      {mode === "eleven" && <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm leading-relaxed">11연마다 일반 9슬롯 + ★4 이상 보장 1슬롯 + ★3 이상 서번트 보장 1슬롯으로 나누는 사용자 모델입니다. 성정석 30개당 한 묶음만 계산하며 남은 재화·호부·단차 보너스를 추가하지 않습니다.</p>
        <p className="text-xs leading-relaxed text-muted-foreground">공식 안내는 두 보장을 명시하지만 슬롯별 대상 확률과 내부 배치 순서는 공개하지 않습니다. 아래 확률·순서는 직접 정하는 가정이며, 결과는 해당 모델의 계산값입니다. 배너 참고 확률에서 보장 슬롯 확률을 추정하지 않습니다.</p>
        {!target && <p role="alert" className="text-sm text-muted-foreground">먼저 계산 대상을 선택하고 적용 가능한 보장 슬롯의 대상 개별 확률을 입력하세요.</p>}
        {target && <div className="grid gap-3 sm:grid-cols-2">{[
          { label: "★4 이상 보장 슬롯의 대상 확률 (%)", eligible: rarityEligible, text: rarityRateText, set: setRarityRateText, reason: "★3 이하 대상은 이 슬롯에서 획득할 수 없어 0%를 적용합니다." },
          { label: "서번트 보장 슬롯의 대상 확률 (%)", eligible: servantEligible, text: servantRateText, set: setServantRateText, reason: "★3 이상 서번트 외 대상은 이 슬롯에서 획득할 수 없어 0%를 적용합니다." },
        ].map((slot) => <label key={slot.label} className="grid min-w-0 content-start gap-1.5 text-xs text-muted-foreground"><span>{slot.label}</span><Input aria-label={slot.label} inputMode="decimal" maxLength={64} value={slot.eligible ? slot.text : "0"} disabled={!slot.eligible} aria-invalid={slot.eligible && !validRate(slot.text)} placeholder="직접 입력" onChange={(event) => slot.set(event.target.value)} />{!slot.eligible ? <span>{slot.reason}</span> : !validRate(slot.text) && <span role="alert" className="text-destructive">0~100%, 소수 여섯째 자리까지 직접 입력하세요.</span>}</label>)}</div>}
        <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>슬롯 진행 순서 가정 (일반은 9회)</span><FgoSelect label="11연 슬롯 진행 순서" value={slotOrder} onChange={setSlotOrder} options={slotOrders} /></label>
        {pity && canPity && <p className="text-xs leading-relaxed text-muted-foreground">천장도 입력한 슬롯 순서대로 진행하며 330번째 슬롯의 대상 확률을 100%로 바꿉니다. 획득마다 천장 진행을 초기화합니다. 이 상호작용도 사용자 모델 가정이며 실제 게임의 비공개 배치를 재현하지 않습니다. 공식 안내에서는 11연의 두 보장이 천장과 별도로 유효합니다.</p>}
      </div>}
      {mode === "daily" && <p className="text-xs leading-relaxed text-muted-foreground">유료 성정석과 이용 가능 일수 중 작은 수만큼 계산합니다. 같은 배너에서 하루 1회·유료 1개를 가정하며 10+1 보너스를 더하지 않습니다. 일본 공식 안내는 일일 유료 소환의 천장 참여를 명시합니다. 한국은 해당 배너 안내를 확인하세요.</p>}
      {mode === "guaranteed" ? <div className="space-y-3 rounded-lg border p-3">
        <p className="text-xs leading-relaxed text-muted-foreground">같은 풀에서 확정되는 1~5회는 대상 수 ÷ 전체 수로 각각 추첨합니다. 2기 확정은 슬롯 수를 2로 입력하세요. 서로 다른 보장 풀이나 가중치가 다른 슬롯은 아래에 대상의 개별 확률을 추가하세요. 중복 획득을 허용하는 독립 추첨 모델이며, 각 보장 슬롯과 일반 추첨은 한 번씩만 세어야 합니다. 비용은 전체 소환 1묶음 기준이며 보유 예산만큼 자동 반복하지 않습니다.</p>
        {extraGuaranteedSlots.map((slot, index) => <div key={slot.id} className="flex min-w-0 flex-wrap items-start gap-2">
          <label className="grid min-w-0 flex-1 basis-56 gap-1.5 text-xs text-muted-foreground"><span>추가 보장 {index + 1} 대상 개별 확률 (%)</span><Input aria-label={`추가 보장 ${index + 1} 대상 개별 확률 (%)`} inputMode="decimal" maxLength={64} value={slot.rateText} aria-invalid={!validRate(slot.rateText)} placeholder="해당 슬롯의 확률 직접 입력" onChange={(event) => setField("extraGuaranteedSlots", (slots) => slots.map((row) => row.id === slot.id ? { ...row, rateText: event.target.value } : row))} />{!validRate(slot.rateText) && <span role="alert" className="text-destructive">0~100%, 소수 여섯째 자리까지 입력하세요.</span>}</label>
          <Button variant="outline" className="mt-5" aria-label={`추가 보장 ${index + 1} 삭제`} onClick={() => setField("extraGuaranteedSlots", (slots) => slots.filter((row) => row.id !== slot.id))}>삭제</Button>
        </div>)}
        <Button variant="outline" disabled={extraGuaranteedSlots.length >= 10} onClick={() => { const id = crypto.randomUUID(); setField("extraGuaranteedSlots", (slots) => [...slots, { id, rateText: "" }]); }}>다른 보장 슬롯 추가</Button>
        <p className="text-xs leading-relaxed text-muted-foreground">일반 추첨은 0회로 시작합니다. 배너별 실제 보장 조건·개별 확률·일반 추첨 횟수를 확인해 입력하세요. 대상이 나올 수 없는 슬롯은 0%입니다. 11연 내부 배치나 중복 제한 규칙을 자동 추정하지 않습니다.</p>
      </div> : <>
        <label className="flex items-start gap-3 text-sm"><Checkbox aria-label="반복 330회 확정 소환 적용" disabled={!canPity} checked={pity && canPity} onCheckedChange={(checked) => changePity(checked === true)} /><span>선택 대상이 단독 픽업 SSR이며 반복 330회 보장이 적용됨을 확인했습니다.</span></label>
        {pity && canPity && <>{field("pityProgress", "현재 픽업 미획득 천장 진행 (0~329)", 329)}<p className="text-xs text-muted-foreground">대상 획득마다 진행을 0으로 되돌리고 330번째에 보장합니다. 일본은 2024-08-04 이후 개편 규칙입니다. 과거 배너나 한국 배너는 실제 적용 여부를 확인하세요.</p></>}
      </>}
      {(!rateValid || !slotsValid || badNumber || calculationError) && <p role="alert" className="text-sm text-destructive">{calculationError || "입력을 수정하면 계산 결과를 표시합니다."}</p>}
      {result && <div aria-label="복수 획득 확률 결과" className="space-y-3 rounded-lg bg-muted/40 p-4"><p className="break-words text-sm font-medium">{summary}</p><dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[1, 2, 3, 4, 5].map((count) => <div key={count} className="min-w-0"><dt className="text-xs text-muted-foreground">최소 {count}{target?.kind === "equip" ? "장" : "개"} 추가 획득</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{percent(result.atLeast[count])}</dd></div>)}</dl></div>}
      <p className="text-xs leading-relaxed text-muted-foreground">각 슬롯은 입력한 대상 확률로 독립 추첨하며, 선택한 반복 천장만 예외로 처리합니다. 11연 슬롯 모델은 직접 입력한 두 보장 슬롯 확률과 순서를 적용합니다. 예장에는 SSR 천장을 적용하지 않습니다. 실제 배너의 전체 분포와 다를 수 있으며 총 추첨 10,000회 이하를 지원합니다.</p>
    </section>
    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{sourceLinks.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{link.label}</a>)}{data && source === "JP" && <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Chaldea 배너 자료 (일본 참고)</a>}</div>
  </div>;
}
