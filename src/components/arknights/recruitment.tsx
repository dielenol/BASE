"use client";

import { Users } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ArknightsCatalog } from "@/modules/arknights/catalog-types";
import { getRecruitmentResults } from "@/modules/arknights/planning";
import type { ArknightsAccountState } from "@/modules/arknights/state";
import { Choice, Empty, OperatorAvatar } from "./primitives";

export function RecruitmentDialog({ catalog, state, onClose }: { catalog: ArknightsCatalog; state: ArknightsAccountState; onClose: () => void }) {
  const [tags, setTags] = useState<string[]>([]);
  const [hours, setHours] = useState("9");
  const results = tags.length ? getRecruitmentResults(catalog, tags, state.roster, Number(hours)) : [];
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle className="flex items-center gap-2"><Users className="size-5 text-cyan-600" />공개모집 태그 계산</DialogTitle><DialogDescription>화면에 나온 태그를 최대 5개 선택하세요. 최소 희귀도는 선택 태그가 유지되는 경우이며, 실제 모집에서는 태그가 탈락할 수 있습니다.</DialogDescription></DialogHeader><div className="flex flex-wrap items-end gap-3"><div className="w-40"><Choice label="모집 시간" value={hours} onChange={setHours} options={[{ value: "9", label: "9시간 · 일반 모집" }, { value: "3", label: "3시간 · 로봇 포함" }]} /></div><Button variant="ghost" size="content" onClick={() => setTags([])} disabled={!tags.length}>선택 초기화</Button><p className="self-center text-xs text-muted-foreground">{tags.length} / 5 선택</p></div><div className="flex flex-wrap gap-1.5">{catalog.recruitmentTags.map((tag) => <Button key={tag.id} variant={tags.includes(tag.id) ? "default" : "outline"} size="content" aria-pressed={tags.includes(tag.id)} disabled={tags.length >= 5 && !tags.includes(tag.id)} onClick={() => setTags(tags.includes(tag.id) ? tags.filter((value) => value !== tag.id) : [...tags, tag.id])} className={tags.includes(tag.id) ? "bg-cyan-700 text-white hover:bg-cyan-800 dark:bg-cyan-600" : "text-xs"}>{tag.name}</Button>)}</div>
    {!tags.length ? <Empty>태그를 선택하면 가능한 조합과 오퍼레이터가 표시됩니다.</Empty> : !results.length ? <Empty>일치하는 모집 조합이 없습니다. 시간과 태그를 확인하세요.</Empty> : <div className="space-y-3">{results.slice(0, 20).map((result) => <article key={result.tags.join("|")} className="rounded-xl border p-3"><div className="mb-3 flex flex-wrap items-center gap-1.5">{result.tags.map((tag) => <Badge key={tag} variant="outline">{catalog.recruitmentTags.find((item) => item.id === tag)?.name ?? tag}</Badge>)}<Badge className="bg-cyan-700 text-white">최소 {result.guaranteedRarity}★</Badge><span className="text-[10px] text-muted-foreground">미보유 {result.unownedCount}명 · 후보 {result.operators.length}명</span></div><div className="flex flex-wrap gap-2">{result.operators.map((operator) => <div key={operator.id} className={`flex w-[4.5rem] flex-col items-center rounded-lg p-1.5 ${state.roster[operator.id] ? "bg-muted/35" : "bg-cyan-500/10 ring-1 ring-cyan-500/30"}`}><OperatorAvatar operator={operator} className="size-12" /><span className="mt-1 w-full truncate text-center text-[10px]" title={operator.name}>{operator.name}</span>{!state.roster[operator.id] && <span className="text-[9px] text-cyan-700 dark:text-cyan-400">미보유</span>}</div>)}</div></article>)}</div>}
    <p className="text-[10px] leading-relaxed text-muted-foreground">채용 후보는 한국 서버 스냅샷 기준입니다. 고급특별채용·특별채용 태그와 1★ 로봇의 시간 조건을 확인하세요. 태그 탈락 및 태그별 출현 확률은 예측하지 않습니다.</p>
  </DialogContent></Dialog>;
}
