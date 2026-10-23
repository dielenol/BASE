"use client";

import { ArrowUpRight, Download, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { assessLegacySquad, importLegacyRoster } from "@/modules/arknights/legacy";
import type { ArknightsCatalog, ArknightsOperator } from "@/modules/arknights/catalog-types";
import type { ArknightsAccountState, OperatorProgress } from "@/modules/arknights/state";
import type { GameRecord } from "@/modules/game-hub/types";
import { Choice, Empty, Panel } from "./primitives";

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
  return <div className="space-y-4"><div className="grid items-start gap-4 lg:grid-cols-2"><Panel title="기존 편성과 연결" eyebrow="ROSTER BRIDGE" description="기록별 유틸의 보유 목록을 가져오고, 공략 편성의 필요 조건을 비교합니다. 현재 보유 정보는 덮어쓰지 않으며 해석하지 못한 행은 원본에 남습니다.">
    {!records.length ? <Empty>저장한 공략이 없습니다. 아래 공략노트에서 편성을 기록한 뒤 연결할 수 있습니다.</Empty> : <div className="space-y-4"><Choice label="원본 공략 선택" value={sourceId} onChange={(value) => { setSourceId(value); setNotice(""); }} options={records.map((item) => ({ value: item.id, label: item.title }))} /><Button variant="outline" size="content" disabled={disabled || !record} onClick={importRoster}><Download />없는 오퍼레이터만 가져오기</Button>{notice && <p role="status" className="rounded-lg bg-cyan-500/7 p-3 text-xs leading-relaxed">{notice}</p>}{rows.length > 0 ? <div className="space-y-2">{rows.map((row, index) => {
      const operator = catalog.operators.find((item) => item.id === row.operatorId);
      return <div key={`${row.name}-${index}`} className="rounded-lg border p-3"><div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 text-xs font-medium break-words">{row.name}</span><Badge variant={row.status === "ready" ? "secondary" : "outline"}>{({ ready: "준비 완료", training: "육성 필요", unowned: "미보유", unknown: "확인 필요" })[row.status]}</Badge></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{row.detail}</p>{operator && (row.status === "training" || row.status === "unowned") && <Button variant="link" size="content" className="mt-1 px-0 text-cyan-700 dark:text-cyan-400" disabled={disabled} onClick={() => onGoal(operator, row.target)}><Plus />육성 목표로 추가</Button>}</div>;
    })}</div> : <p className="text-xs text-muted-foreground">이 공략에 비교할 편성 행이 없습니다.</p>}</div>}
    </Panel><Panel title="더 깊은 공략 도구" eyebrow="FIELD RESOURCES" description="전투 시뮬레이션·기지 최적화·통합전략의 상세 계산은 전문 도구를 연결합니다."><div className="space-y-2">{[{ name: "Terra Archive", description: "오퍼레이터·재료 데이터와 참고 자료", url: "https://terra-archive.net/" }, { name: "PRTS Map", description: "스테이지 맵과 적 정보", url: "https://map.ark-nights.com/" }, { name: "ARKREC", description: "고난도 편성·클리어 기록", url: "https://arkrec.com/" }].map((resource) => <Button asChild variant="outline" size="content" key={resource.name} className="w-full justify-between p-3"><a href={resource.url} target="_blank" rel="noreferrer"><span className="min-w-0 text-left"><span className="block text-sm font-medium">{resource.name}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{resource.description}</span></span><ArrowUpRight className="shrink-0" /></a></Button>)}</div></Panel></div>{notes}</div>;
}
