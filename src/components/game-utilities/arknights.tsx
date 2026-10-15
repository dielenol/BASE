"use client";

import { useState } from "react";

import { ComparisonSelect, UtilitySection, UtilityTable } from "@/components/game-utilities/shared";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ARKNIGHTS_ALTERNATIVES, ARKNIGHTS_ROSTER, checkArknightsAlternatives, compareArknightsSquad, type OperatorCheck } from "@/modules/game-hub/utilities/arknights";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

function TrainingResult({ check }: { check: OperatorCheck }) {
  return <div className="space-y-2 rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap items-center gap-2"><strong className="break-all">{check.operator}</strong><Badge variant={check.status === "충족" ? "secondary" : "outline"}>{check.status}</Badge><span className="text-xs text-muted-foreground">보유: {check.ownership}</span></div>
    <ul className="grid gap-1 text-xs sm:grid-cols-2">{check.training.map((item) => <li key={item.label}>{item.label}: 현재 {item.actual ?? "미입력"} / 필요 {item.required ?? "미입력"} · {item.status}{item.deficit ? ` (${item.deficit} 부족)` : ""}</li>)}</ul>
  </div>;
}

export function ArknightsUtility({ profile, draft, recordId, records, disabled, onChange }: GameUtilityProps) {
  const [sourceId, setSourceId] = useState("");
  const [confirmCopy, setConfirmCopy] = useState(false);
  const squad = draft.tables.squad ?? [];
  const roster = draft.tables.roster ?? [];
  const alternatives = draft.tables.alternatives ?? [];
  const updateTable = (key: string, value: Array<Record<string, string>>) => onChange({ ...draft, tables: { ...draft.tables, [key]: value } });
  const sources = records.filter((record) => record.id !== recordId && record.gameKey === "arknights" && record.tables.roster?.length);
  const source = sources.find((record) => record.id === sourceId);
  const copyRoster = () => { if (source && !disabled) updateTable("roster", source.tables.roster.map((row) => ({ ...row }))); };
  const checks = compareArknightsSquad(squad, roster);
  const replacements = checkArknightsAlternatives(squad, roster, alternatives);
  const squadTable = profile.tables.find((table) => table.key === "squad");
  return <div className="space-y-5">
    {squadTable && <UtilityTable table={squadTable} value={squad} onChange={(rows) => updateTable("squad", rows)} disabled={disabled} />}
    <UtilitySection title="저장한 보유 목록 가져오기" description="다른 공략의 보유·육성 현황을 현재 공략에 복사합니다. 가져온 뒤 각각 독립적으로 저장되며, 원본이 바뀌어도 자동으로 갱신되지 않습니다.">
      <ComparisonSelect records={sources} value={sourceId} onChange={setSourceId} disabled={disabled} label="보유 목록 원본 공략" />
      <Button type="button" variant="outline" disabled={disabled || !source} onClick={() => roster.length ? setConfirmCopy(true) : copyRoster()}>보유 목록 가져오기</Button>
      <AlertDialog open={confirmCopy} onOpenChange={setConfirmCopy}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>현재 보유 목록을 교체할까요?</AlertDialogTitle><AlertDialogDescription>{source?.title}의 목록으로 현재 공략의 {roster.length}개 행을 교체합니다. 공략 편성과 대체 후보는 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={disabled}>취소</AlertDialogCancel><AlertDialogAction disabled={disabled || !source} onClick={copyRoster}>목록 교체</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </UtilitySection>
    <UtilityTable table={ARKNIGHTS_ROSTER} value={roster} onChange={(rows) => updateTable("roster", rows)} disabled={disabled} />
    <UtilitySection title="공략 요구와 내 육성 비교" description="이름의 앞뒤 공백·대소문자·전각 표기를 정규화한 뒤 정확히 일치하는 오퍼레이터만 비교합니다. 스킬·모듈 종류는 편성 설명과 직접 대조하세요. 정예가 높으면 이전 정예의 레벨 요구를 충족한 것으로 봅니다. 빈 수치는 미입력으로 남습니다.">
      <p className="text-sm">{checks.length ? `${checks.filter((check) => check.status === "충족").length} / ${checks.length}명 보유·수치 요구 충족` : "위 편성에 오퍼레이터와 요구 수치를 입력하세요."}</p>
      {checks.map((check, index) => <TrainingResult key={index} check={check} />)}
      {checks.some((check) => check.ownership === "중복 이름") && <p className="text-sm text-destructive">보유 목록에 같은 이름이 여러 번 있습니다. 사용할 육성 상태 한 행으로 정리해야 판정할 수 있습니다.</p>}
    </UtilitySection>
    <UtilityTable table={ARKNIGHTS_ALTERNATIVES} value={alternatives} onChange={(rows) => updateTable("alternatives", rows)} disabled={disabled} />
    <UtilitySection title="대체 후보 확인" description="육성 수치가 충족되어도 같은 역할을 보장하지 않습니다. 아래 조건과 실제 스테이지 배치·스킬을 직접 확인한 뒤 채택하세요.">
      {!replacements.length && <p className="text-sm text-muted-foreground">대체 후보를 입력하면 보유·육성 상태를 확인할 수 있습니다.</p>}
      {replacements.map((candidate, index) => <div key={index} className="space-y-2"><p className="break-all text-sm">{candidate.original} → {candidate.check.operator}</p>{!candidate.requirementFound && <p className="text-xs text-destructive">원래 편성의 이름이 없거나 중복되어 요구 수치를 확인할 수 없습니다.</p>}<TrainingResult check={candidate.check} /><p className="break-all text-xs text-muted-foreground">조건: {candidate.conditions}</p></div>)}
    </UtilitySection>
  </div>;
}
