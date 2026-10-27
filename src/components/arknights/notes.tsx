"use client";

import { ArrowUpRight, Download, Plus } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { assessLegacySquad, importLegacyRoster } from "@/modules/arknights/legacy";
import type { ArknightsCatalog, ArknightsOperator } from "@/modules/arknights/catalog-types";
import type { ArknightsAccountState, OperatorProgress } from "@/modules/arknights/state";
import { activeArknightsDeadlines, ARKNIGHTS_GUIDE_REFERENCES, ARKNIGHTS_RESEARCH_AS_OF, type ResearchSource } from "@/modules/arknights/research";
import type { GameRecord } from "@/modules/game-hub/types";
import { Choice, Panel } from "./primitives";

export function NotesPanel({ catalog, state, records, notes, onChange, onGoal, disabled }: { catalog: ArknightsCatalog; state: ArknightsAccountState; records: GameRecord[]; notes: ReactNode; onChange: (state: ArknightsAccountState) => void; onGoal: (operator: ArknightsOperator, target?: OperatorProgress) => void; disabled: boolean }) {
  const [sourceId, setSourceId] = useState(records[0]?.id ?? "");
  const [notice, setNotice] = useState("");
  const record = records.find((item) => item.id === sourceId);
  const rows = record ? assessLegacySquad(catalog, state, record) : [];
  function importRoster() {
    if (!record) return;
    const result = importLegacyRoster(catalog, state, record);
    onChange(result.state);
    setNotice(`${result.imported}명을 추가했습니다.${result.skipped.length ? ` 제외된 행: ${result.skipped.join(" · ")}.` : ""} 기존 보유 정보와 원본 공략은 보존됩니다. 변경사항을 저장하세요.`);
  }
  return <div className="space-y-4"><ReferenceGuides />{notes}<div className="grid items-start gap-4 lg:grid-cols-2">{records.length > 0 && <Panel title="기존 편성과 연결" description="기록별 유틸의 보유 목록을 가져오고, 공략 편성의 필요 조건을 비교합니다. 현재 보유 정보는 덮어쓰지 않으며 해석하지 못한 행은 원본에 남습니다.">
    <div className="space-y-4"><Choice label="원본 공략 선택" value={sourceId} onChange={(value) => { setSourceId(value); setNotice(""); }} options={records.map((item) => ({ value: item.id, label: item.title }))} /><Button variant="outline" size="content" disabled={disabled || !record} onClick={importRoster}><Download />없는 오퍼레이터만 가져오기</Button>{notice && <p role="status" className="rounded-lg bg-cyan-500/7 p-3 text-xs leading-relaxed">{notice}</p>}{rows.length > 0 ? <div className="space-y-2">{rows.map((row, index) => {
      const operator = catalog.operators.find((item) => item.id === row.operatorId);
      return <div key={`${row.name}-${index}`} className="rounded-lg border p-3"><div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 text-xs font-medium break-words">{row.name}</span><Badge variant={row.status === "ready" ? "secondary" : "outline"}>{({ ready: "준비 완료", training: "육성 필요", unowned: "미보유", unknown: "확인 필요" })[row.status]}</Badge></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{row.detail}</p>{operator && (row.status === "training" || row.status === "unowned") && <Button variant="link" size="content" className="mt-1 px-0 text-cyan-700 dark:text-cyan-400" disabled={disabled} onClick={() => onGoal(operator, row.target)}><Plus />육성 목표로 추가</Button>}</div>;
    })}</div> : <p className="text-xs text-muted-foreground">이 공략에 비교할 편성 행이 없습니다.</p>}</div>
    </Panel>}<Panel title="더 깊은 공략 도구" description="전투 시뮬레이션·기지 최적화·통합전략의 상세 계산은 전문 도구를 연결합니다."><div className="space-y-2">{[{ name: "Terra Archive", description: "오퍼레이터·재료 데이터와 참고 자료", url: "https://terra-archive.net/" }, { name: "PRTS Map", description: "스테이지 맵과 적 정보", url: "https://map.ark-nights.com/" }, { name: "ARKREC", description: "고난도 편성·클리어 기록", url: "https://arkrec.com/" }].map((resource) => <Button asChild variant="outline" size="content" key={resource.name} className="w-full justify-between p-3"><a href={resource.url} target="_blank" rel="noreferrer"><span className="min-w-0 text-left"><span className="block text-sm font-medium">{resource.name}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{resource.description}</span></span><ArrowUpRight className="shrink-0" /></a></Button>)}</div></Panel></div></div>;
}


function subscribeToMinute(onChange: () => void) {
  const timer = window.setInterval(onChange, 1_000);
  document.addEventListener("visibilitychange", onChange);
  return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onChange); };
}
const minuteSnapshot = () => Math.floor(Date.now() / 60_000) * 60_000;
const serverSnapshot = () => 0;

function SourceLinks({ sources }: { sources: ResearchSource[] }) {
  return <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{sources.map((source) => <Button key={source.url} asChild variant="link" size="content" className="px-0 text-xs"><a href={source.url} target="_blank" rel="noreferrer">{source.label}<ArrowUpRight /></a></Button>)}</div>;
}

function ReferenceGuides() {
  const now = useSyncExternalStore(subscribeToMinute, minuteSnapshot, serverSnapshot);
  const deadlines = now ? activeArknightsDeadlines(now) : [];
  const categoryNames = { daily: "일간", weekly: "주간", monthly: "월간", permanent: "상시", progression: "진행 가이드" };
  return <Panel title="복귀·진행 가이드" description={`${ARKNIGHTS_RESEARCH_AS_OF} 기준 공개 자료. 일일·주간 재화와 기한이 있는 보상부터 챙기고, 상시 보상은 필요한 만큼 진행하세요.`}>
    {deadlines.length > 0 && <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4"><h3 className="text-sm font-semibold">먼저 확인할 기간 한정 보상</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">한국 시간 기준 참고 기한입니다. 한국 공식 공지·게임 내 표시를 우선하세요. 종료된 항목은 자동으로 숨깁니다.</p><div className="mt-3 space-y-3">{deadlines.map((item) => <article key={item.id} className="border-t border-amber-500/15 pt-3"><h4 className="text-xs font-semibold">{item.title}</h4><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.body}</p><SourceLinks sources={item.sources} /></article>)}</div></div>}
    <div className="grid items-start gap-3 lg:grid-cols-2">{ARKNIGHTS_GUIDE_REFERENCES.map((guide) => <article key={guide.id} className="min-w-0 rounded-xl border p-4"><Badge variant="outline">{categoryNames[guide.category]}</Badge><h3 className="mt-3 text-sm font-semibold">{guide.title}</h3><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{guide.body}</p><SourceLinks sources={guide.sources} /></article>)}</div>
    <p className="mt-4 text-xs leading-relaxed text-muted-foreground">아래 개인 공략노트에는 진행 중인 스테이지, 실패 원인과 실제 사용한 편성을 남겨두세요. 참고 가이드는 개인 기록이나 보유 정보를 변경하지 않습니다.</p>
  </Panel>;
}
