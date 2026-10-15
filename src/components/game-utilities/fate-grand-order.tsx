"use client";

import { UtilitySection, UtilityTable } from "@/components/game-utilities/shared";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { calculateFgoNpLedger, FGO_ACTIONS, FGO_ACTORS, FGO_CONDITIONS } from "@/modules/game-hub/utilities/fate-grand-order";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

const gauge = (value: number | undefined) => value === undefined ? "미확인" : `${value}%`;

export function FgoUtility({ draft, disabled, onChange }: GameUtilityProps) {
  const actors = draft.tables.npActors ?? [];
  const actions = draft.tables.npActions ?? [];
  const conditions = draft.tables.npConditions ?? [];
  const ledger = calculateFgoNpLedger(actors, actions, conditions);
  const updateTable = (key: string, value: Array<Record<string, string>>) => onChange({ ...draft, tables: { ...draft.tables, [key]: value } });
  return <div className="space-y-5">
    <UtilityTable table={FGO_ACTORS} value={actors} onChange={(rows) => updateTable("npActors", rows)} disabled={disabled} />
    <UtilityTable table={FGO_ACTIONS} value={actions} onChange={(rows) => updateTable("npActions", rows)} disabled={disabled} />
    <UtilityTable table={FGO_CONDITIONS} value={conditions} onChange={(rows) => updateTable("npConditions", rows)} disabled={disabled} />
    <UtilitySection title="NP 원장 계산 결과" description="보구 성공 시 보유 NP 전부를 소모하고 입력한 보구 환급만 더합니다. 부족하면 보구·환급 모두 실행하지 않습니다. 충전 및 환급은 NP 상한을 넘을 수 없으며 넘친 수치는 따로 표시합니다. 입력 누락이나 잘못된 행 이후 해당 서번트 상태는 미확인입니다.">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite"><Badge variant={ledger.ready ? "secondary" : "outline"}>{ledger.ready ? "입력한 NP·필수 조건 충족" : "부족하거나 확인할 조건 있음"}</Badge><span className="text-sm">보구 성공 {ledger.successfulNps} / {ledger.plannedNps}회</span></div>
      <p className="text-sm">3턴 확인: {ledger.threeTurnReady ? "1·2·3턴 보구와 입력 조건 충족" : `${ledger.successfulTurns.length} / 3개 턴에서 보구 성공 · 전체 조건 추가 확인`}</p>
      <p className="text-xs leading-6 text-muted-foreground">이 결과는 입력한 NP 수치와 체크 상태만 검산합니다. 피해량·적 처치·오버킬·카드 배치·확률 환급·실제 3턴 클리어를 보장하지 않습니다. 스킬별 실제 충전과 서포트·예장 조건은 직접 입력하세요.</p>
      {ledger.actors.map((actor, index) => <div key={index} className="rounded-lg border p-3 text-sm"><p className="break-all font-medium">{actor.name} · 시작 {gauge(actor.gauge)} / 상한 {gauge(actor.cap)}</p>{actor.startOverflow > 0 && <p className="text-xs text-muted-foreground">시작 NP 상한 초과 {actor.startOverflow}% 제외</p>}{actor.errors.map((error) => <p key={error} className="text-xs text-destructive">{error}</p>)}</div>)}
      {!ledger.actions.length ? <p className="text-sm text-muted-foreground">서번트의 시작 NP와 순서대로 실행할 행동을 입력하세요.</p> : <Table><TableHeader><TableRow><TableHead>순서 · 턴/웨이브</TableHead><TableHead>서번트</TableHead><TableHead>이월 → 충전 후</TableHead><TableHead>필요 / 부족</TableHead><TableHead>소모 / 환급·획득</TableHead><TableHead>종료 NP</TableHead><TableHead>초과 손실</TableHead><TableHead>결과</TableHead></TableRow></TableHeader><TableBody>{ledger.actions.map((action) => <TableRow key={action.index}><TableCell>{action.index + 1} · {action.turn ?? "?"}턴 / {action.wave ?? "?"}W</TableCell><TableCell className="max-w-40 break-all whitespace-normal">{action.actor}</TableCell><TableCell>{gauge(action.start)} → {gauge(action.before)}</TableCell><TableCell>{action.usesNp ? `${gauge(action.required)} / ${gauge(action.deficit)}` : "보구 미사용"}</TableCell><TableCell>{gauge(action.consumed)} / {gauge(action.usesNp ? action.refund : action.gain)}</TableCell><TableCell>{gauge(action.end)}</TableCell><TableCell>{gauge(action.overflow)}</TableCell><TableCell className="min-w-40 whitespace-normal">{action.success ? action.usesNp ? "보구 성공" : "충전·획득 적용" : action.errors.join(" · ")}</TableCell></TableRow>)}</TableBody></Table>}
      <div className="flex flex-wrap gap-2">{ledger.endActors.map((actor, index) => <Badge variant="outline" key={index}>{actor.name}: 최종 {gauge(actor.gauge)}</Badge>)}</div>
    </UtilitySection>
    <UtilitySection title="필수 조건 확인 결과">
      {!ledger.conditions.length && <p className="text-sm text-muted-foreground">필수 조건을 입력하고 실제 확보 조건까지 확인하세요.</p>}
      {ledger.conditions.map((condition, index) => <p key={index} className="break-all text-sm">{condition.name} · {condition.complete ? "충족" : condition.status === "충족" ? "조건 정보 미입력" : condition.status}</p>)}
    </UtilitySection>
  </div>;
}
