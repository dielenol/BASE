"use client";

import { Check, Compass, Flag, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CatalogImage } from "@/components/limbus/catalog-image";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { giftDependencies, packMatchesDifficulty, recommendPacks } from "@/modules/limbus/planning";
import { keywordName, type LimbusCatalog, type LimbusGift } from "@/modules/limbus/types";
import type { LimbusRun, LimbusWorkspace } from "@/modules/limbus/workspace";

type Props = { catalog: LimbusCatalog; state: LimbusWorkspace; onChange: (next: LimbusWorkspace) => void; disabled: boolean };

export function LimbusDungeon({ catalog, state, onChange, disabled }: Props) {
  const [query, setQuery] = useState("");
  const [keyword, setKeyword] = useState("all");
  const [page, setPage] = useState(0);
  const [gift, setGift] = useState<LimbusGift | null>(null);
  const [reset, setReset] = useState(false);
  const run = state.run;
  const keywords = [...new Set(catalog.gifts.flatMap((item) => item.keywords))].sort();
  const match = query.trim().toLocaleLowerCase();
  const gifts = catalog.gifts.filter((item) => (!match || `${item.name} ${item.nameEn} ${item.description} ${item.keywords.map(keywordName).join(" ")}`.toLocaleLowerCase().includes(match)) && (keyword === "all" || item.keywords.includes(keyword)));
  const packs = recommendPacks(state, catalog);

  function patchRun(patch: Partial<LimbusRun>) {
    const next: LimbusRun = run ?? { id: crypto.randomUUID(), deckId: state.selectedDeckId, difficulty: "normal", floor: 1, targetGiftIds: [], ownedGiftIds: [], floorPacks: {}, notes: "" };
    onChange({ ...state, run: { ...next, ...patch } });
  }
  function toggleGift(id: string, key: "targetGiftIds" | "ownedGiftIds") {
    const current = run?.[key] ?? [];
    if (!current.includes(id) && current.length >= 300) { toast.error("기프트는 각각 300개까지 기록할 수 있습니다."); return; }
    patchRun({ [key]: current.includes(id) ? current.filter((value) => value !== id) : [...current, id] });
  }

  return <div className="space-y-6" data-testid="limbus-dungeon">
    <section className="rounded-2xl border bg-card p-4 sm:p-6" aria-labelledby="md-run-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="mb-1 font-mono text-[10px] tracking-widest text-muted-foreground">MIRROR DUNGEON</p><h2 id="md-run-title" className="text-lg font-semibold">{run ? "진행 중인 탐색" : "다음 탐색을 준비하세요"}</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">목표 기프트를 정하고, 얻은 재료와 현재 층을 기록하세요.</p></div>
        {run ? <Button variant="outline" disabled={disabled} onClick={() => setReset(true)}><Trash2 />탐색 초기화</Button> : <Button disabled={disabled} onClick={() => patchRun({})}><Compass />탐색 시작</Button>}
      </div>
      {run && <div className="mt-5 space-y-4">
        <div className="grid min-w-0 gap-4 sm:grid-cols-3">
          <div className="min-w-0 space-y-2"><Label htmlFor="run-deck">탐색 덱</Label><Select value={run.deckId ?? "none"} disabled={disabled} onValueChange={(value) => patchRun({ deckId: value === "none" ? null : value })}><SelectTrigger id="run-deck" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">덱 지정 안 함</SelectItem>{state.decks.map((deck) => <SelectItem key={deck.id} value={deck.id}>{deck.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="run-difficulty">난이도</Label><Select value={run.difficulty} disabled={disabled} onValueChange={(value: "normal" | "hard") => patchRun({ difficulty: value })}><SelectTrigger id="run-difficulty" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="normal">노말</SelectItem><SelectItem value="hard">하드</SelectItem></SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="run-floor">현재 층</Label><Input id="run-floor" type="number" min={1} max={20} value={run.floor} disabled={disabled} onChange={(event) => patchRun({ floor: Math.max(1, Math.min(20, Number(event.target.value) || 1)) })} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-2"><Label htmlFor="run-pack">현재 층 테마팩</Label><SearchableSelect id="run-pack" ariaLabel="현재 층 테마팩" value={run.floorPacks[String(run.floor)] ?? ""} disabled={disabled} placeholder="테마팩을 검색하세요" options={[{ value: "", label: "선택 안 함" }, ...catalog.themePacks.filter((pack) => packMatchesDifficulty(pack, run.difficulty) && (pack.floors.length === 0 || pack.floors.includes(run.floor))).map((pack) => ({ value: pack.id, label: pack.name, description: `출현 층 ${pack.floors.join(", ") || "정보 없음"}` }))]} onValueChange={(value) => { const floorPacks = { ...run.floorPacks }; if (value) floorPacks[String(run.floor)] = value; else delete floorPacks[String(run.floor)]; patchRun({ floorPacks }); }} /></div>
          <div className="space-y-2"><Label htmlFor="run-notes">탐색 메모</Label><Textarea id="run-notes" value={run.notes} maxLength={10_000} disabled={disabled} placeholder="스킬 교체, 다음 층 계획, 주의할 기믹" onChange={(event) => patchRun({ notes: event.target.value })} rows={2} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <GiftStrip title="목표 기프트" ids={run.targetGiftIds} catalog={catalog} onOpen={setGift} empty="아래 도감에서 목표를 추가하세요." />
          <GiftStrip title="획득한 기프트" ids={run.ownedGiftIds} catalog={catalog} onOpen={setGift} empty="기프트를 얻으면 획득을 체크하세요." />
        </div>
      </div>}
    </section>

    <Tabs defaultValue="gifts" className="gap-4">
      <TabsList className="w-full group-data-horizontal/tabs:h-auto flex-wrap justify-start gap-1 p-1"><TabsTrigger value="gifts" className="min-h-10">기프트·합성</TabsTrigger><TabsTrigger value="packs" className="min-h-10">테마팩</TabsTrigger><TabsTrigger value="events" className="min-h-10">이벤트 선택지</TabsTrigger></TabsList>
      <TabsContent value="gifts" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div className="space-y-2"><Label htmlFor="gift-query">기프트 검색</Label><div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground sm:top-2" /><Input id="gift-query" className="pl-9" placeholder="이름, 효과, 키워드 검색" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} /></div></div>
          <div className="space-y-2"><Label htmlFor="gift-keyword">기프트 키워드</Label><Select value={keyword} onValueChange={(value) => { setKeyword(value); setPage(0); }}><SelectTrigger id="gift-keyword" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">모든 키워드</SelectItem>{keywords.map((value) => <SelectItem key={value} value={value}>{keywordName(value)}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <p className="text-xs text-muted-foreground">{gifts.length}개 · 기프트를 열면 효과와 합성 재료를 볼 수 있습니다.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {gifts.slice(page * 24, (page + 1) * 24).map((item) => <article key={item.id} className="flex min-w-0 flex-col rounded-xl border bg-card p-3">
            <Button variant="ghost" size="content" className="w-full flex-col gap-2 p-0 text-center" onClick={() => setGift(item)} aria-label={`${item.name} 기프트 상세`}><CatalogImage src={item.image} alt={item.name} className="aspect-square w-20 bg-transparent" sizes="80px" /><span className="w-full break-words text-sm leading-5">{item.name}</span></Button>
            <div className="my-3 flex flex-wrap justify-center gap-1"><Badge variant="outline">{item.tierLabel ?? `${item.tier}등급`}</Badge>{item.keywords.slice(0, 2).map((value) => <Badge key={value} variant="secondary">{keywordName(value)}</Badge>)}</div>
            <div className="mt-auto grid grid-cols-1 gap-2 border-t pt-3 sm:grid-cols-2"><Button size="content" variant={run?.targetGiftIds.includes(item.id) ? "secondary" : "outline"} aria-pressed={run?.targetGiftIds.includes(item.id) ?? false} disabled={disabled} className="min-h-11 whitespace-nowrap text-xs sm:min-h-9" onClick={() => toggleGift(item.id, "targetGiftIds")}><Flag className="size-3" />목표</Button><Button size="content" variant={run?.ownedGiftIds.includes(item.id) ? "secondary" : "outline"} aria-pressed={run?.ownedGiftIds.includes(item.id) ?? false} disabled={disabled} className="min-h-11 whitespace-nowrap text-xs sm:min-h-9" onClick={() => toggleGift(item.id, "ownedGiftIds")}><Check className="size-3" />획득</Button></div>
          </article>)}
        </div>
        {gifts.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">검색 조건에 맞는 기프트가 없습니다.</p>}
        <div className="flex items-center justify-center gap-4"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</Button><span className="text-xs tabular-nums">{page + 1} / {Math.max(1, Math.ceil(gifts.length / 24))}</span><Button variant="outline" disabled={(page + 1) * 24 >= gifts.length} onClick={() => setPage(page + 1)}>다음</Button></div>
      </TabsContent>
      <TabsContent value="packs" className="space-y-5">
        <div><h3 className="font-semibold">목표 기프트로 찾는 테마팩</h3><p className="mt-1 text-xs leading-6 text-muted-foreground">목표와 합성 재료 후보가 포함된 팩을 표시합니다. 대체 재료와 드롭 확률에 따라 실제 경로는 달라질 수 있습니다.</p></div>
        {packs.length > 0 ? <div className="grid gap-3 md:grid-cols-2">{packs.slice(0, 12).map(({ pack, giftIds }) => <article key={pack.id} className="flex min-w-0 gap-4 rounded-xl border bg-card p-4">{pack.image && <CatalogImage src={pack.image} alt={pack.name} className="aspect-[3/4] w-16 shrink-0" sizes="64px" />}<div className="min-w-0 flex-1"><h4 className="break-words font-medium">{pack.name}</h4><p className="my-2 text-xs text-muted-foreground">출현 층 {pack.floors.join(", ") || "정보 없음"} · 재료 후보 {giftIds.length}개</p><p className="text-xs leading-5">{giftIds.map((id) => catalog.gifts.find((entry) => entry.id === id)?.name ?? id).join(" · ")}</p>{run && <Button className="mt-3" size="content" variant="outline" disabled={disabled || (pack.floors.length > 0 && !pack.floors.includes(run.floor))} onClick={() => patchRun({ floorPacks: { ...run.floorPacks, [String(run.floor)]: pack.id } })}>{run.floor}층에 배치</Button>}</div></article>)}</div> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">목표 기프트를 추가하면 관련 테마팩을 찾을 수 있습니다. 팩 정보가 없는 기프트도 있습니다.</p>}
        <div className="rounded-xl border bg-card p-4"><h3 className="mb-3 font-semibold">저장한 층별 계획</h3><p className="mb-3 text-xs leading-6 text-muted-foreground">난이도를 바꿔도 계획은 유지됩니다. 변경한 난이도의 출현 목록과 맞는지 확인하세요.</p>{run && Object.keys(run.floorPacks).length ? <ul className="space-y-2">{Object.entries(run.floorPacks).sort(([a], [b]) => Number(a) - Number(b)).map(([floor, id]) => <li key={floor} className="flex items-center gap-3 text-sm"><Badge variant="outline">{floor}층</Badge><span className="min-w-0 flex-1 break-words">{catalog.themePacks.find((pack) => pack.id === id)?.name ?? id}</span><Button size="icon" variant="ghost" aria-label={`${floor}층 계획 삭제`} disabled={disabled} onClick={() => { const floorPacks = { ...run.floorPacks }; delete floorPacks[floor]; patchRun({ floorPacks }); }}><Trash2 /></Button></li>)}</ul> : <p className="text-sm text-muted-foreground">현재 층 테마팩을 선택해 계획을 남기세요.</p>}</div>
      </TabsContent>
      <TabsContent value="events"><ChoiceEvents catalog={catalog} /></TabsContent>
    </Tabs>

    <Dialog open={!!gift} onOpenChange={(open) => { if (!open) setGift(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">{gift && <><DialogHeader><div className="flex items-center gap-4"><CatalogImage src={gift.image} alt={gift.name} className="aspect-square w-20 shrink-0" sizes="80px" /><div className="min-w-0"><DialogTitle className="break-words leading-7">{gift.name}</DialogTitle><DialogDescription className="mt-1">{gift.tierLabel ?? `${gift.tier}등급`} · {gift.keywords.map(keywordName).join(" / ") || "범용"}</DialogDescription></div></div></DialogHeader><p className="whitespace-pre-wrap text-sm leading-7">{gift.description}</p>{gift.upgrades.map((text, index) => <div key={index} className="rounded-lg border p-3"><h4 className="mb-2 text-xs font-semibold">강화 {index + 1}</h4><p className="whitespace-pre-wrap text-sm leading-6">{text}</p></div>)}<div><h3 className="mb-3 font-semibold">합성 재료</h3>{gift.recipes.length ? gift.recipes.map((recipe, index) => <div key={index} className="mb-3 space-y-2 rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">조합 {index + 1}</p>{recipe.map((ingredient, ingredientIndex) => <div key={ingredientIndex}>{typeof ingredient !== "string" && <p className="mb-2 text-xs font-medium">아래 중 {ingredient.count}개</p>}<div className="flex flex-wrap gap-2">{(typeof ingredient === "string" ? [ingredient] : ingredient.options).map((id) => { const item = catalog.gifts.find((entry) => entry.id === id); return <Button key={id} size="content" variant="outline" disabled={!item} onClick={() => { if (item) setGift(item); }}>{item && <CatalogImage src={item.image} alt="" className="aspect-square w-8 shrink-0" sizes="32px" />}<span className="break-words">{item?.name ?? `자료 없음 (${id})`}</span>{run?.ownedGiftIds.includes(id) && <Check className="size-3" />}</Button>; })}</div></div>)}</div>) : <p className="text-sm text-muted-foreground">등록된 합성식이 없습니다. 이벤트·상점·테마팩 획득 정보를 확인하세요.</p>}</div><div className="flex flex-wrap gap-2"><Button disabled={disabled} onClick={() => toggleGift(gift.id, "targetGiftIds")}><Plus />{run?.targetGiftIds.includes(gift.id) ? "목표에서 제외" : "목표에 추가"}</Button><Label className="flex min-h-11 items-center gap-3 rounded-lg border px-3"><Checkbox checked={run?.ownedGiftIds.includes(gift.id) ?? false} disabled={disabled} onCheckedChange={() => toggleGift(gift.id, "ownedGiftIds")} />획득 완료</Label></div>{gift.recipes.length > 0 && <p className="text-xs text-muted-foreground">재료를 누르면 하위 합성식을 계속 확인할 수 있습니다. 전체 재료 후보 {Math.max(0, giftDependencies([gift.id], catalog).size - 1)}개.</p>}</>}</DialogContent></Dialog>
    <AlertDialog open={reset} onOpenChange={setReset}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>새 탐색을 시작할까요?</AlertDialogTitle><AlertDialogDescription>현재 층, 목표와 획득 기프트, 탐색 메모를 초기화합니다. 저장된 덱은 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => { onChange({ ...state, run: null }); setReset(false); }}>탐색 초기화</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function GiftStrip({ title, ids, catalog, onOpen, empty }: { title: string; ids: string[]; catalog: LimbusCatalog; onOpen: (gift: LimbusGift) => void; empty: string }) {
  return <div className="rounded-xl bg-muted/40 p-3"><h3 className="mb-3 text-xs font-semibold">{title} <span className="text-muted-foreground">{ids.length}</span></h3>{ids.length ? <div className="flex flex-wrap gap-2">{ids.map((id) => { const item = catalog.gifts.find((gift) => gift.id === id); return item ? <Button key={id} size="icon" variant="ghost" className="size-12" aria-label={`${item.name} 상세`} onClick={() => onOpen(item)}><CatalogImage src={item.image} alt={item.name} className="aspect-square w-10" sizes="40px" /></Button> : <Badge key={id} variant="outline">자료 없음 {id}</Badge>; })}</div> : <p className="text-xs leading-6 text-muted-foreground">{empty}</p>}</div>;
}

function ChoiceEvents({ catalog }: { catalog: LimbusCatalog }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const match = query.trim().toLocaleLowerCase();
  const events = catalog.choiceEvents.filter((event) => `${event.name} ${event.nameEn ?? ""} ${event.description} ${event.choices.map((choice) => `${choice.label} ${choice.result}`).join(" ")}`.toLocaleLowerCase().includes(match));
  const event = catalog.choiceEvents.find((item) => item.id === selected);
  return <div className="space-y-4"><div className="space-y-2"><Label htmlFor="md-event-query">이벤트·선택지 검색</Label><Input id="md-event-query" placeholder="이벤트 이름, 선택지 문구, 보상으로 검색" value={query} onChange={(e) => setQuery(e.target.value)} /></div><p className="text-xs text-muted-foreground">{events.length}개 · 선택지 결과에는 스포일러가 포함될 수 있습니다.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{events.slice(0, 60).map((item) => <Button key={item.id} size="content" variant="outline" className="min-h-20 justify-start text-left" onClick={() => setSelected(item.id)}>{item.image && <CatalogImage src={item.image} alt="" className="aspect-square w-12 shrink-0" sizes="48px" />}<span className="min-w-0 break-words">{item.name}<span className="mt-1 block text-xs font-normal text-muted-foreground">선택지 {item.choices.length}개</span></span></Button>)}</div>{events.length > 60 && <p className="text-xs text-muted-foreground">처음 60개를 표시합니다. 검색어를 입력해 범위를 좁히세요.</p>}{events.length === 0 && <p className="p-8 text-center text-muted-foreground">일치하는 이벤트가 없습니다.</p>}<Dialog open={!!event} onOpenChange={(open) => { if (!open) setSelected(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">{event && <><DialogHeader><DialogTitle>{event.name}</DialogTitle><DialogDescription>거울 던전 이벤트와 선택 결과</DialogDescription></DialogHeader>{event.image && <CatalogImage src={event.image} alt={event.name} className="aspect-video w-full" sizes="600px" />}<p className="whitespace-pre-wrap text-sm leading-7">{event.description}</p>{event.choices.map((choice, index) => <section key={index} className="rounded-xl border p-4"><h4 className="mb-2 font-medium">{choice.label}</h4><p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{choice.result}</p></section>)}</>}</DialogContent></Dialog></div>;
}
