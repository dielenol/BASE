"use client";

import { useId, useMemo, useState } from "react";

import { CatalogImage } from "@/components/limbus/catalog-image";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  calculateBannerExtraction, createExtractionBanner, EXTRACTION_POOL_DATE, extractionTargetKey,
  LIMBUS_EXTRACTION_SOURCES, MAX_EXTRACTION_DRAWS,
  type ExtractionBanner, type ExtractionPreset, type ExtractionRates, type ExtractionTarget,
} from "@/modules/limbus/extraction";
import { sinnerName, type LimbusCatalog } from "@/modules/limbus/types";

type Props = { catalog: LimbusCatalog; ownedEgos: Readonly<Record<string, { threadspin: number }>>; lunacy: number };
type RateDraft = Record<keyof ExtractionRates, string>;
const panel = "min-w-0 space-y-4 rounded-xl border bg-card p-4";
const format = (value: number) => value.toLocaleString("ko-KR");
const percentage = (value: number) => `${(value * 100).toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
const parse = (value: string) => value.trim() === "" ? NaN : Number(value);
const rateDraft = (rates: ExtractionRates) => Object.fromEntries(Object.entries(rates).map(([key, value]) => [key, String(Number((value * 100).toFixed(8)))])) as RateDraft;
const parseRates = (rates: RateDraft) => Object.fromEntries(Object.entries(rates).map(([key, value]) => [key, parse(value) / 100])) as ExtractionRates;
const rateLabels = { ego: "E.G.O", identity3: "000 인격", identity2: "00 인격", identity1: "0 인격", other: "아나운서·기타" } as const;
const presets = [
  { value: "standard", label: "통상 추출", description: "균등 풀 · 이상 없음" },
  { value: "featured", label: "특정 추출 · 아나운서 없음", description: "등급별 픽업군 50% · 이상 교환 선택" },
  { value: "featured-announcer", label: "특정 추출 · 아나운서 포함", description: "아나운서 1.3% · 픽업군 50%" },
  { value: "walpurgis", label: "발푸르기스 규칙", description: "전용 인격·E.G.O 풀 추가 · 아나운서 1.3%" },
] as const;

function NumericField({ label, value, onValueChange, min = 0, max, decimal = false, disabled = false }: { label: string; value: string; onValueChange: (value: string) => void; min?: number; max: number; decimal?: boolean; disabled?: boolean }) {
  const id = useId();
  const numeric = parse(value);
  const valid = Number.isFinite(numeric) && numeric >= min && numeric <= max && (decimal || Number.isInteger(numeric));
  return <div className="min-w-0 space-y-2"><Label htmlFor={id} className="leading-snug">{label}</Label><Input id={id} type="text" inputMode={decimal ? "decimal" : "numeric"} value={value} disabled={disabled} aria-invalid={!valid} onChange={(event) => onValueChange(event.target.value)} /></div>;
}

function withTargetFeatured(banner: ExtractionBanner, target: ExtractionTarget): ExtractionBanner {
  return {
    ...banner,
    identities: banner.identities.map((entry) => ({ ...entry, featured: target.kind === "identity" && entry.id === target.id })),
    egos: banner.egos.map((entry) => ({ ...entry, featured: target.kind === "ego" && entry.id === target.id })),
  };
}

export function LimbusExtractionCalculator({ catalog, ownedEgos, lunacy }: Props) {
  const fieldId = useId();
  const [settings, setSettings] = useState(() => {
    const base = createExtractionBanner(catalog, "featured");
    const target: ExtractionTarget = { kind: "identity", id: base.identities.find((entry) => entry.rarity === 3)?.id ?? catalog.identities[0]?.id ?? "" };
    return { preset: "featured" as ExtractionPreset, banner: withTargetFeatured(base, target), target, rates: rateDraft(base.rates), depletedRates: rateDraft(base.depletedRates), share: "50", draws: "100", mode: "deca" as "single" | "deca", initialIdeality: "0", useExchange: false };
  });
  const [poolSearch, setPoolSearch] = useState("");
  const { preset, target, mode, useExchange } = settings;
  const targetKey = extractionTargetKey(target);
  const ownedEgoIds = useMemo(() => Object.keys(ownedEgos), [ownedEgos]);
  const selected = target.kind === "identity" ? catalog.identities.find((entry) => entry.id === target.id) : catalog.egos.find((entry) => entry.id === target.id);
  const targetInPool = (target.kind === "identity" ? settings.banner.identities : settings.banner.egos).some((entry) => entry.id === target.id);
  const targetCanExchange = settings.banner.ideality && targetInPool && (target.kind === "ego" || catalog.identities.find((entry) => entry.id === target.id)?.rarity === 3);
  const banner = useMemo(() => ({ ...settings.banner, rates: parseRates(settings.rates), depletedRates: parseRates(settings.depletedRates), featuredShare: parse(settings.share) / 100, exchangeTargetKeys: settings.useExchange && targetCanExchange ? [targetKey] : [] }), [settings.banner, settings.rates, settings.depletedRates, settings.share, settings.useExchange, targetCanExchange, targetKey]);
  const result = useMemo(() => calculateBannerExtraction({ banner, target, ownedEgoIds, draws: parse(settings.draws), mode, initialIdeality: parse(settings.initialIdeality), useExchange: useExchange && targetCanExchange, lunacy }), [banner, target, ownedEgoIds, settings.draws, mode, settings.initialIdeality, useExchange, targetCanExchange, lunacy]);
  const targetOptions = useMemo(() => [
    ...catalog.identities.map((entry) => ({ value: `identity:${entry.id}`, label: `${sinnerName(entry.sinnerId)} · ${entry.name}`, description: `${"0".repeat(entry.rarity)} 인격`, keywords: [entry.nameEn, entry.id], icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0 aspect-square" sizes="32px" /> })),
    ...catalog.egos.map((entry) => ({ value: `ego:${entry.id}`, label: `${sinnerName(entry.sinnerId)} · ${entry.name}`, description: `${entry.rank} E.G.O${ownedEgos[entry.id] ? " · 보유" : ""}`, keywords: [entry.nameEn, entry.id], icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0 aspect-square" sizes="32px" /> })),
  ], [catalog.identities, catalog.egos, ownedEgos]);
  const normalTotal = Object.values(banner.rates).reduce((sum, rate) => sum + rate, 0);
  const depletedTotal = Object.values(banner.depletedRates).reduce((sum, rate) => sum + rate, 0);
  const query = poolSearch.trim().toLocaleLowerCase();
  const poolEntryVisible = (entry: { name: string; nameEn: string; id: string; sinnerId: number }) => !query || `${entry.name} ${entry.nameEn} ${entry.id} ${sinnerName(entry.sinnerId)}`.toLocaleLowerCase().includes(query);

  function changePreset(value: string) {
    if (!presets.some((entry) => entry.value === value)) return;
    const preset = value as ExtractionPreset;
    const next = createExtractionBanner(catalog, preset);
    setSettings((current) => ({ ...current, preset, banner: preset === "standard" ? next : withTargetFeatured(next, current.target), rates: rateDraft(next.rates), depletedRates: rateDraft(next.depletedRates), share: "50", initialIdeality: "0", useExchange: false }));
  }

  function changeTarget(value: string) {
    const separator = value.indexOf(":");
    const kind = value.slice(0, separator);
    if (kind !== "identity" && kind !== "ego") return;
    const target: ExtractionTarget = { kind, id: value.slice(separator + 1) };
    setSettings((current) => ({ ...current, target, useExchange: false }));
  }

  function changePool(kind: "identity" | "ego", id: string, included: boolean) {
    setSettings((current) => {
      const next = { ...current.banner };
      const featured = false;
      if (kind === "ego") next.egos = included ? [...next.egos.filter((entry) => entry.id !== id), { id, featured }] : next.egos.filter((entry) => entry.id !== id);
      else {
        const entry = catalog.identities.find((entry) => entry.id === id);
        if (!entry) return current;
        next.identities = included ? [...next.identities.filter((entry) => entry.id !== id), { id, rarity: entry.rarity, featured }] : next.identities.filter((entry) => entry.id !== id);
      }
      return { ...current, banner: next, useExchange: current.target.kind === kind && current.target.id === id ? false : current.useExchange };
    });
  }

  function changeFeatured(kind: "identity" | "ego", id: string, featured: boolean) {
    setSettings((current) => ({ ...current, banner: kind === "ego" ? { ...current.banner, egos: current.banner.egos.map((entry) => entry.id === id ? { ...entry, featured } : entry) } : { ...current.banner, identities: current.banner.identities.map((entry) => entry.id === id ? { ...entry, featured } : entry) } }));
  }

  return <div className="min-w-0 space-y-4">
    <section className={panel} aria-label="배너 추출 설정">
      <div><h3 className="font-semibold">배너와 보유 풀을 반영한 추출 계획</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">규칙 프리셋 · 풀 기준 {EXTRACTION_POOL_DATE}. 게임 내 출현 목록·확률·이상 교환 대상을 확인해 조정하세요. 실시간 배너 목록이 아닙니다.</p></div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-2"><Label htmlFor={`${fieldId}-preset`}>배너 규칙</Label><SearchableSelect id={`${fieldId}-preset`} options={presets} value={preset} onValueChange={changePreset} ariaLabel="추출 배너 규칙" /></div>
        <div className="min-w-0 space-y-2"><Label htmlFor={`${fieldId}-target`}>획득 목표</Label><SearchableSelect id={`${fieldId}-target`} options={targetOptions} value={targetKey} onValueChange={changeTarget} ariaLabel="추출 획득 목표" searchPlaceholder="이름 · 수감자 · 게임 ID 검색" placeholder="목표 선택" /></div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">목표를 바꿔도 추출 풀·픽업 구성은 유지됩니다. 통상 외 프리셋을 선택하면 풀 안의 현재 목표 하나를 픽업으로 설정합니다.</p>
      {selected && <div className="flex min-w-0 items-start gap-3 rounded-lg bg-muted/40 p-3"><CatalogImage src={selected.image} alt={selected.name} className="w-16 shrink-0" sizes="64px" /><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{sinnerName(selected.sinnerId)} · {selected.name}</p><p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{target.kind === "ego" && ownedEgos[target.id] ? "이미 보유한 E.G.O · 중복 추출 풀에서 제외" : targetInPool ? "설정한 추출 풀에 포함" : "설정한 추출 풀에 없음 · 풀 편집에서 출현 여부 확인"}</p></div></div>}
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <NumericField label="추출 횟수" value={settings.draws} max={MAX_EXTRACTION_DRAWS} onValueChange={(draws) => setSettings({ ...settings, draws })} />
        <div className="min-w-0 space-y-2"><Label htmlFor={`${fieldId}-mode`}>추출 방식</Label><SearchableSelect id={`${fieldId}-mode`} options={[{ value: "deca", label: "10연차 · 10회 단위", description: "광기 또는 10회 추출권 · 마지막 00 이상 보장" }, { value: "single", label: "단챠 · 1회 단위", description: "개별 추출권 10장 사용도 보장 없음" }]} value={mode} onValueChange={(value) => { if (value === "single" || value === "deca") setSettings({ ...settings, mode: value }); }} ariaLabel="추출 방식" /></div>
        <NumericField label="이 배너의 기존 이상" value={settings.initialIdeality} max={1_000_000} disabled={!banner.ideality} onValueChange={(initialIdeality) => setSettings({ ...settings, initialIdeality })} />
        <NumericField label="픽업군 비중 (%)" value={settings.share} max={100} decimal disabled={preset === "standard"} onValueChange={(share) => setSettings({ ...settings, share })} />
      </div>
      <div className="flex min-w-0 items-start gap-3"><Switch id="limbus-extraction-exchange" checked={useExchange && targetCanExchange} disabled={!targetCanExchange} onCheckedChange={(useExchange) => setSettings({ ...settings, useExchange })} className="mt-0.5 shrink-0" /><Label htmlFor="limbus-extraction-exchange" className="min-w-0 leading-relaxed">목표가 이 배너의 이상 교환 목록에 있음 · 200 이상 교환 포함</Label></div>
      <p className="text-xs leading-relaxed text-muted-foreground">이상은 배너마다 별도 적립되며 배너 변경 시 입력을 초기화합니다. 직접 획득해도 이상은 초기화되지 않고, 종료 시 남은 이상은 끈으로 전환됩니다. 200회째의 자동 확정 추출은 아닙니다.</p>
    </section>

    <section className={panel} aria-label="배너 추출 결과" aria-live="polite">
      <h3 className="font-semibold">목표 획득 확률</h3>
      {!result.valid ? <div role="alert" className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><p className="font-medium">입력을 수정하면 확률을 계산합니다.</p>{result.errors.map((error) => <p key={error}>{error}</p>)}</div> : <>
        {result.alreadyOwned && <p className="rounded-lg bg-muted/50 p-3 text-sm">이미 보유한 E.G.O입니다. 획득 완료를 100%로 표시하며 추가 추출 성공에는 포함하지 않습니다.</p>}
        <dl className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">{[
          ["교환 포함 획득", result.successProbability], ["추출로 직접 획득", result.directProbability], ["교환으로 추가 획득", result.exchangeProbability], ["최종 미획득", result.missProbability],
        ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-muted/50 p-3"><dt className="break-words text-xs leading-relaxed text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{percentage(Number(value))}</dd></div>)}</dl>
        <div className="space-y-2 text-sm leading-relaxed"><p>시작 1회 목표 확률 <strong className="tabular-nums">{percentage(result.initialTargetRate)}</strong>{mode === "deca" && <> · 10연차 마지막 <strong className="tabular-nums">{percentage(result.guaranteedTargetRate)}</strong></>}</p><p>설정한 E.G.O {format(banner.egos.length)}개 중 보유 {format(banner.egos.length - result.remainingEgos)}개 제외 · 미보유 {format(result.remainingEgos)}개 (픽업군 {format(result.remainingFeaturedEgos)}개)</p><p>{banner.ideality ? `계획 후 이상 ${format(result.idealityAfterDraws)}개${result.exchangeAfterDraws !== null ? ` · 교환까지 추가 ${format(result.exchangeAfterDraws)}회` : " · 교환 포함 여부를 확인하세요"}` : "통상 추출에는 이상 교환이 없습니다."}</p></div>
        <dl className="grid min-w-0 grid-cols-2 gap-3"><div className="min-w-0"><dt className="text-xs text-muted-foreground">계획 광기 비용</dt><dd className="mt-1 break-words font-semibold tabular-nums">{format(result.lunacyCost)}</dd></div><div className="min-w-0"><dt className="text-xs text-muted-foreground">보유 광기로 가능한 추출</dt><dd className="mt-1 break-words font-semibold tabular-nums">{format(result.affordableDraws)}회</dd></div></dl>
        <p className="text-sm leading-relaxed">{result.lunacyShortage > 0 ? `보유 ${format(lunacy)}광기 · 계획 대비 ${format(result.lunacyShortage)}광기 부족` : `보유 ${format(lunacy)}광기 · 계획 비용 충족`}</p>
      </>}
      <p className="text-xs leading-relaxed text-muted-foreground">비용은 일반 광기 추출 1회 130 · 10회 1,300 기준입니다. 유료 일일 할인과 추출권 잔액은 계산하지 않습니다. E.G.O 획득 때마다 남은 풀을 다시 배분하고, 모두 소진하면 소진 후 확률표를 적용합니다.</p>
    </section>

    <Collapsible className={panel}>
      <CollapsibleTrigger asChild><Button type="button" variant="outline" size="content" className="w-full justify-between text-left">추출 풀·픽업 대상 편집<span className="shrink-0 text-xs text-muted-foreground">인격 {banner.identities.length} · E.G.O {banner.egos.length}</span></Button></CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">기본·시즌 패스·콜라보 보상 등은 통상 풀에서 제외되어 있습니다. 특정 수감자·진영·이벤트 배너의 추가 대상과 같은 등급의 모든 픽업 대상을 직접 반영하세요. 픽업군/기타군은 각각 균등 배분하며 한쪽 E.G.O 군이 소진되면 남은 군이 E.G.O 확률 전체를 받습니다. 보유 상태는 도감 기록을 사용합니다.</p>
        <div className="space-y-2"><Label htmlFor="limbus-extraction-pool-search">풀 대상 검색</Label><Input id="limbus-extraction-pool-search" value={poolSearch} placeholder="이름 · 수감자 · 게임 ID" onChange={(event) => setPoolSearch(event.target.value)} /></div>
        <Tabs defaultValue="egos" className="min-w-0"><TabsList className="w-full"><TabsTrigger value="egos">E.G.O 풀</TabsTrigger><TabsTrigger value="identities">인격 풀</TabsTrigger></TabsList>
          <TabsContent value="egos"><div className="max-h-80 space-y-2 overflow-y-auto pr-1">{catalog.egos.filter(poolEntryVisible).map((entry) => {
            const included = banner.egos.find((ego) => ego.id === entry.id);
            return <div key={entry.id} role="group" aria-label={`${sinnerName(entry.sinnerId)} ${entry.name} E.G.O 풀 설정`} className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg border p-3"><CatalogImage src={entry.image} alt="" className="size-9 shrink-0 aspect-square" sizes="36px" /><div className="min-w-0 flex-1 basis-28"><p className="break-words text-sm">{sinnerName(entry.sinnerId)} · {entry.name}</p><p className="mt-1 text-xs text-muted-foreground">{entry.rank} · {ownedEgos[entry.id] ? "보유: 계산에서 제외" : "미보유"}</p></div><div className="flex flex-wrap items-center gap-x-4 gap-y-3"><label className="flex min-h-9 items-center gap-2 text-xs"><Checkbox checked={Boolean(included)} onCheckedChange={(checked) => changePool("ego", entry.id, checked === true)} aria-label={`${entry.name} E.G.O 풀 포함`} />포함</label><label className="flex min-h-9 items-center gap-2 text-xs"><Checkbox checked={included?.featured ?? false} disabled={!included || preset === "standard"} onCheckedChange={(checked) => changeFeatured("ego", entry.id, checked === true)} aria-label={`${entry.name} E.G.O 픽업군`} />픽업</label></div></div>;
          })}</div></TabsContent>
          <TabsContent value="identities"><div className="max-h-80 space-y-2 overflow-y-auto pr-1">{catalog.identities.filter(poolEntryVisible).map((entry) => {
            const included = banner.identities.find((identity) => identity.id === entry.id);
            return <div key={entry.id} role="group" aria-label={`${sinnerName(entry.sinnerId)} ${entry.name} 인격 풀 설정`} className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg border p-3"><CatalogImage src={entry.image} alt="" className="size-9 shrink-0 aspect-square" sizes="36px" /><div className="min-w-0 flex-1 basis-28"><p className="break-words text-sm">{sinnerName(entry.sinnerId)} · {entry.name}</p><p className="mt-1 text-xs text-muted-foreground">{"0".repeat(entry.rarity)} 인격 · {entry.id}</p></div><div className="flex flex-wrap items-center gap-x-4 gap-y-3"><label className="flex min-h-9 items-center gap-2 text-xs"><Checkbox checked={Boolean(included)} onCheckedChange={(checked) => changePool("identity", entry.id, checked === true)} aria-label={`${entry.name} 인격 풀 포함`} />포함</label><label className="flex min-h-9 items-center gap-2 text-xs"><Checkbox checked={included?.featured ?? false} disabled={!included || preset === "standard"} onCheckedChange={(checked) => changeFeatured("identity", entry.id, checked === true)} aria-label={`${entry.name} 인격 픽업군`} />픽업</label></div></div>;
          })}</div></TabsContent>
        </Tabs>
      </CollapsibleContent>
    </Collapsible>

    <Collapsible className={panel}>
      <CollapsibleTrigger asChild><Button type="button" variant="outline" size="content" className="w-full justify-start text-left">배너 확률표·보장 규칙 편집</Button></CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">게임의 상세 확률표를 옮겨 적으세요. 각 표의 합계는 100%, E.G.O 소진 후 E.G.O는 0%여야 계산합니다. 10연차 보장 회차는 0 인격 확률만 00 인격으로 옮기며 E.G.O·000 확률은 유지합니다.</p>
        {(["rates", "depletedRates"] as const).map((group) => <fieldset key={group} className="min-w-0 space-y-3"><legend className="text-sm font-medium">{group === "rates" ? "E.G.O가 남아 있을 때" : "E.G.O 소진 후"} · 합계 {Number.isFinite(group === "rates" ? normalTotal : depletedTotal) ? percentage(group === "rates" ? normalTotal : depletedTotal) : "입력 확인"}</legend><div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">{(Object.keys(rateLabels) as (keyof ExtractionRates)[]).map((key) => <NumericField key={key} label={`${group === "rates" ? "일반" : "소진 후"} ${rateLabels[key]} (%)`} value={settings[group][key]} max={100} decimal onValueChange={(value) => setSettings({ ...settings, [group]: { ...settings[group], [key]: value } })} />)}</div></fieldset>)}
        <div className="flex items-start gap-3"><Switch id="limbus-extraction-guarantee" checked={banner.guaranteeTenth} onCheckedChange={(guaranteeTenth) => setSettings({ ...settings, banner: { ...settings.banner, guaranteeTenth } })} className="mt-0.5 shrink-0" /><Label htmlFor="limbus-extraction-guarantee" className="leading-relaxed">10연차 마지막 1회에 00 이상 보장 적용</Label></div>
      </CollapsibleContent>
    </Collapsible>
    <p className="break-words text-xs leading-relaxed text-muted-foreground">출처: <a href={LIMBUS_EXTRACTION_SOURCES.rules} target="_blank" rel="noreferrer" className="underline underline-offset-2">고정 버전 추출 규칙</a> · <a href={LIMBUS_EXTRACTION_SOURCES.pool} target="_blank" rel="noreferrer" className="underline underline-offset-2">추출 풀 자료</a> · <a href={LIMBUS_EXTRACTION_SOURCES.guide} target="_blank" rel="noreferrer" className="underline underline-offset-2">이상·비용 안내</a>. 균등 배분 가능한 두 E.G.O 군과 인격 등급별 픽업군을 지원합니다. 특수 확정권·신규 관리자 확정·가중치가 서로 다른 개별 대상은 전용 규칙이 필요합니다.</p>
  </div>;
}
