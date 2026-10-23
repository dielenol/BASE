"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { fgoBannerRate, fgoCopyDistribution, fgoGuaranteedPoolDistribution, fgoOrdinaryDraws, fgoPaidDailyDraws } from "@/modules/fgo/summon-advanced-engine";
import type { FgoCopyDistribution, FgoSummonBannerData } from "@/modules/fgo/summon-advanced-types";
import type { FgoCatalog, FgoRegion } from "@/modules/fgo/types";
import { FgoImage, FgoNumber, FgoSelect, fgoNumber } from "./primitives";

type Mode = "ordinary" | "daily" | "guaranteed";
const sourceLinks = [
  { label: "한국 소환 확률표", url: "https://guide.netmarble.com/fgok/1830" },
  { label: "일본 소환 규칙·일일 유료·반복 천장", url: "https://news.fate-go.jp/2024/9th_pickup2/" },
  { label: "일본 확정 소환 FAQ", url: "https://faq.fate-go.jp/faq/show/1457?site_domain=default" },
];
const percent = (value: number) => `${(value * 100).toLocaleString("ko-KR", { maximumFractionDigits: 6 })}%`;
export function FgoSummonProbability(props: { region: FgoRegion; catalog: FgoCatalog }) {
  return <ProbabilityCalculator key={props.region} {...props} />;
}
function ProbabilityCalculator({ region, catalog }: { region: FgoRegion; catalog: FgoCatalog }) {
  const [source, setSource] = useState(region === "JP" ? "JP" : "manual");
  const [data, setData] = useState<FgoSummonBannerData | null>(null);
  const [loading, setLoading] = useState(region === "JP");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [bannerId, setBannerId] = useState("");
  const [variantIndex, setVariantIndex] = useState("0");
  const [targetId, setTargetId] = useState("");
  const [mode, setMode] = useState<Mode>("ordinary");
  const [rateText, setRateText] = useState("0.8");
  const [values, setValues] = useState({ quartz: 300, tickets: 0, bonusProgress: 0, pityProgress: 0, paidQuartz: 15, days: 15, poolCount: 5, targetCount: 1, cost: 15, ordinaryDraws: 0 });
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const [pity, setPity] = useState(false);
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
  const rateValid = /^\d+(\.\d{0,6})?$/.test(rateText) && Number(rateText) <= 100;
  const activeKeys = mode === "ordinary" ? ["quartz", "tickets", "bonusProgress", ...(pity ? ["pityProgress"] : [])] : mode === "daily" ? ["paidQuartz", "days", ...(pity ? ["pityProgress"] : [])] : ["paidQuartz", "poolCount", "targetCount", "cost", "ordinaryDraws"];
  const badNumber = activeKeys.some((key) => invalid[`${mode}:${key}`]);
  const canPity = mode !== "guaranteed" && target?.kind !== "equip" && (!target || target.rarity === 5);
  let result: FgoCopyDistribution | null = null;
  let summary = "";
  let calculationError = "";
  if (rateValid && !badNumber) {
    try {
      if (mode === "ordinary") {
        const pulls = fgoOrdinaryDraws(values.quartz, values.tickets, values.bonusProgress);
        result = fgoCopyDistribution(pulls.draws, Number(rateText) / 100, { enabled: pity && canPity, progress: values.pityProgress });
        summary = `${fgoNumber(pulls.draws)}회 · 기본 ${fgoNumber(pulls.base)} + 보너스 ${fgoNumber(pulls.bonus)} · 성정석 ${fgoNumber(pulls.quartzSpent)}개 사용`;
      } else if (mode === "daily") {
        const pulls = fgoPaidDailyDraws(values.paidQuartz, values.days);
        result = fgoCopyDistribution(pulls.draws, Number(rateText) / 100, { enabled: pity && canPity, progress: values.pityProgress });
        summary = `${fgoNumber(pulls.draws)}회 · 유료 성정석 ${fgoNumber(pulls.paidQuartzSpent)}개 사용 · 보너스 없음`;
      } else {
        if (values.cost < 1) throw new RangeError("확정 소환 비용은 유료 성정석 1개 이상으로 입력하세요.");
        if (values.paidQuartz < values.cost) throw new RangeError("유료 성정석 예산이 확정 소환 비용보다 부족합니다.");
        result = fgoGuaranteedPoolDistribution(values.targetCount, values.poolCount, 1, values.ordinaryDraws, Number(rateText) / 100);
        summary = `확정 슬롯 1회 (${values.targetCount}/${values.poolCount}) + 일반 추첨 ${values.ordinaryDraws}회 · 유료 성정석 ${values.cost}개 사용`;
      }
    } catch (reason) { calculationError = reason instanceof Error ? reason.message : "입력 범위를 확인하세요."; }
  }
  function field(key: keyof typeof values, label: string, max: number) {
    return <FgoNumber key={`${mode}:${key}`} label={label} value={values[key]} max={max} onChange={(value) => setValues((current) => ({ ...current, [key]: value }))} onValidityChange={(valid) => setInvalid((current) => ({ ...current, [`${mode}:${key}`]: !valid }))} />;
  }
  function changePity(enabled: boolean) {
    setPity(enabled);
    // Hiding the optional input discards its local raw draft; match its next mount.
    if (!enabled) setInvalid((current) => ({ ...current, [`${mode}:pityProgress`]: false }));
  }
  function changeMode(next: Mode) {
    if (next === mode) return;
    setMode(next); setPity(false);
    // Every numeric input is keyed by mode and remounts from its canonical value.
    // The probability text stays mounted and retains its own validity.
    setInvalid({});
  }
  function clearTarget() { setTargetId(""); changePity(false); }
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
          {banner.variants.length > 0 ? <FgoSelect label="일본 배너 세부 픽업" value={variantIndex} onChange={(value) => { setVariantIndex(value); changePity(false); }} options={banner.variants.map((row, index) => ({ value: String(index), label: row.title }))} /> : <p className="text-sm text-muted-foreground">이 배너에는 확률 자료가 없습니다. 공식 개별 확률을 직접 입력하세요.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{[...banner.servants, ...banner.equips].map((entity) => <article key={`${entity.kind}:${entity.id}`} className="min-w-0 space-y-2 rounded-lg border p-2"><FgoImage src={entity.face} alt={entity.name} className="aspect-square rounded" /><p className="break-words text-xs">{entity.kind === "equip" ? "픽업 개념예장" : "픽업 서번트"} · ★{entity.rarity} {entity.name}</p></article>)}</div>
          {(banner.missingServants.length > 0 || banner.missingEquips.length > 0) && <p className="text-xs text-muted-foreground">도감에서 확인되지 않은 대상: 서번트 {banner.missingServants.join(", ") || "없음"} / 예장 {banner.missingEquips.join(", ") || "없음"} (일본 도감 번호). 이미지를 추정하지 않습니다.</p>}
        </>}
      </>}
      <SearchableSelect ariaLabel="확률 계산 대상" placeholder={source === "manual" ? "서번트 또는 개념예장 선택 (선택 사항)" : "일본 배너의 계산 대상 선택"} value={targetId} className="h-auto min-h-9 whitespace-normal text-left" onValueChange={(value) => { setTargetId(value); changePity(false); }} options={entities.map((entity) => ({ value: `${entity.kind}:${entity.id}`, label: entity.name, description: `${entity.kind === "equip" ? "개념예장" : "서번트"} · ★${entity.rarity} · No.${entity.collectionNo}` }))} />
      {target && <div className="flex items-center gap-3"><FgoImage src={target.face} alt={`계산 대상 ${target.name}`} className="size-16 shrink-0 rounded" /><p className="min-w-0 break-words text-sm">{target.name} · 추가 획득 확률</p></div>}
      {referenceRate !== null && <div className="flex flex-wrap items-center gap-2 text-sm"><span>자료 기반 개별 확률 가정: {referenceRate.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}%</span><Button variant="outline" size="sm" onClick={() => setRateText(String(Number(referenceRate.toFixed(6))))}>참고 확률 적용</Button></div>}
    </section>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">소환 방식·예산</h2>
      <FgoSelect label="소환 방식" value={mode} onChange={(value) => changeMode(value as Mode)} options={[{ value: "ordinary", label: "일반 성정석·호부 (10+1)" }, { value: "daily", label: "유료 일일 1회 (유료 1개/일)" }, { value: "guaranteed", label: "복주머니·확정 풀 (확정 슬롯 1개)" }]} />
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">{mode === "guaranteed" ? "확정 외 일반 추첨 개별 확률 (%)" : "대상 개별 확률 (%)"}<Input aria-label="대상 개별 확률 (%)" inputMode="decimal" value={rateText} aria-invalid={!rateValid} onChange={(event) => setRateText(event.target.value)} />{!rateValid && <span role="alert" className="text-destructive">0~100%, 소수 여섯째 자리까지 입력하세요.</span>}</label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {mode === "ordinary" && <>{field("quartz", "일반 성정석 예산", 30_000)}{field("tickets", "호부 예산", 10_000)}{field("bonusProgress", "10+1 보너스 진행 (0~9)", 9)}</>}
        {mode === "daily" && <>{field("paidQuartz", "유료 성정석 예산", 10_000)}{field("days", "같은 배너의 이용 가능 일수", 10_000)}</>}
        {mode === "guaranteed" && <>{field("paidQuartz", "유료 성정석 예산", 10_000)}{field("cost", "확정 소환 유료 성정석 비용", 10_000)}{field("poolCount", "확정 풀 전체 대상 수", 1000)}{field("targetCount", "확정 풀 중 원하는 대상 수", 1000)}{field("ordinaryDraws", "확정 슬롯 외 일반 추첨 횟수", 10_000)}</>}
      </div>
      {mode === "daily" && <p className="text-xs leading-relaxed text-muted-foreground">유료 성정석과 이용 가능 일수 중 작은 수만큼 계산합니다. 같은 배너에서 하루 1회·유료 1개를 가정하며 10+1 보너스를 더하지 않습니다. 일본 공식 안내는 일일 유료 소환의 천장 참여를 명시합니다. 한국은 해당 배너 안내를 확인하세요.</p>}
      {mode === "guaranteed" ? <p className="text-xs leading-relaxed text-muted-foreground">확정 슬롯 1개를 대상 수 ÷ 전체 수로 균등 추첨한다고 가정합니다. 풀별 개별 가중치가 같을 때만 유효합니다. 비용·풀 크기·일반 추첨 수는 해당 복주머니 안내에서 직접 확인하세요. 일반 추첨은 0회로 시작하며 입력한 개별 확률만 적용합니다. SSR 2기 확정 등 다른 보장은 모델링하지 않습니다.</p> : <>
        <label className="flex items-start gap-3 text-sm"><Checkbox aria-label="반복 330회 확정 소환 적용" disabled={!canPity} checked={pity && canPity} onCheckedChange={(checked) => changePity(checked === true)} /><span>선택 대상이 단독 픽업 SSR이며 반복 330회 보장이 적용됨을 확인했습니다.</span></label>
        {pity && canPity && <>{field("pityProgress", "현재 픽업 미획득 천장 진행 (0~329)", 329)}<p className="text-xs text-muted-foreground">대상 획득마다 진행을 0으로 되돌리고 330번째에 보장합니다. 일본은 2024-08-04 이후 개편 규칙입니다. 과거 배너나 한국 배너는 실제 적용 여부를 확인하세요.</p></>}
      </>}
      {(!rateValid || badNumber || calculationError) && <p role="alert" className="text-sm text-destructive">{calculationError || "입력을 수정하면 계산 결과를 표시합니다."}</p>}
      {result && <div aria-label="복수 획득 확률 결과" className="space-y-3 rounded-lg bg-muted/40 p-4"><p className="break-words text-sm font-medium">{summary}</p><dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[1, 2, 3, 4, 5].map((count) => <div key={count} className="min-w-0"><dt className="text-xs text-muted-foreground">최소 {count}{target?.kind === "equip" ? "장" : "개"} 추가 획득</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{percent(result.atLeast[count])}</dd></div>)}</dl></div>}
      <p className="text-xs leading-relaxed text-muted-foreground">독립 추첨 가정: 개별 확률이 일정하다고 봅니다. 11연의 ★4 이상 1장·★3 이상 서번트 1기 보장 슬롯과 슬롯별 확률 변화는 반영하지 않아 실제 게임 전체 분포와 다를 수 있습니다. 예장에는 SSR 천장을 적용하지 않습니다. 총 추첨 10,000회 이하를 지원합니다.</p>
    </section>
    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{sourceLinks.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{link.label}</a>)}{data && source === "JP" && <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Chaldea 배너 자료 (일본 참고)</a>}</div>
  </div>;
}
