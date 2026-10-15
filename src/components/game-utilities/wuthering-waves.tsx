"use client";

import { useId, useState } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";
import { compareEchoes, ECHO_CANDIDATES, ECHO_WEIGHT_FIELDS, STAT_TARGETS, statDeficit } from "@/modules/game-hub/utilities/wuthering-waves";
import { UtilityFields, UtilitySection, UtilityTable } from "./shared";

const display = (value: number | undefined) => value === undefined ? "계산 불가" : value.toLocaleString("ko-KR", { maximumFractionDigits: 4 });
export function WutheringWavesUtility({ draft, onChange, disabled }: GameUtilityProps) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const id = useId();
  const candidates = draft.tables.echoCandidates ?? [];
  const left = a === "" ? undefined : candidates[Number(a)];
  const right = b === "" ? undefined : candidates[Number(b)];
  const comparison = left && right ? compareEchoes(left, right, draft.fields) : undefined;
  const updateTable = (key: string, rows: Array<Record<string, string>>) => onChange({ ...draft, tables: { ...draft.tables, [key]: rows } });
  return <div className="space-y-5">
    <UtilitySection title="부 옵션 가중치" description="사용자가 정한 가중합 = Σ(부 옵션 수치 × 가중치). 공식 전투력·실제 피해량이 아닙니다. 기본값은 치명타 확률 × 2 + 치명타 피해 × 1이며 나머지는 0입니다. 세트 효과·주 옵션·공명자 특성은 점수에 포함하지 않습니다.">
      <UtilityFields fields={ECHO_WEIGHT_FIELDS} value={Object.fromEntries(ECHO_WEIGHT_FIELDS.map((field) => [field.key, draft.fields[field.key] ?? field.initialValue ?? ""]))} onChange={(fields) => onChange({ ...draft, fields: { ...draft.fields, ...fields } })} disabled={disabled} />
    </UtilitySection>
    <UtilityTable table={ECHO_CANDIDATES} value={candidates} onChange={(rows) => updateTable("echoCandidates", rows)} disabled={disabled} />
    <UtilitySection title="에코 A / B 비교" description="B − A 점수와 각 옵션 차이를 확인하세요. 빈 부 옵션은 없음(0)으로 처리되므로 미확인 옵션은 확인 후 입력하세요.">
      <div className="grid gap-4 sm:grid-cols-2">{[{ label: "후보 A", value: a, set: setA }, { label: "후보 B", value: b, set: setB }].map((selection, index) => <div key={selection.label} className="min-w-0 space-y-2"><Label htmlFor={`${id}-${index}`}>{selection.label}</Label><Select value={selection.value || "__empty"} onValueChange={(value) => selection.set(value === "__empty" ? "" : value)} disabled={disabled}><SelectTrigger id={`${id}-${index}`} className="w-full"><SelectValue placeholder="후보 선택" /></SelectTrigger><SelectContent><SelectItem value="__empty">선택 안 함</SelectItem>{candidates.map((candidate, candidateIndex) => <SelectItem key={candidateIndex} value={String(candidateIndex)}>{candidateIndex + 1}. {candidate.name || "이름 없는 후보"}</SelectItem>)}</SelectContent></Select></div>)}</div>
      {comparison ? <div className="space-y-3" aria-live="polite"><p className="font-medium">A {display(comparison.left.score)} / B {display(comparison.right.score)} / B − A {display(comparison.delta)}</p>{comparison.warnings.map((warning) => <p key={warning} className="text-sm text-amber-700 dark:text-amber-300">{warning}</p>)}{[...comparison.left.errors.map((error) => `A: ${error}`), ...comparison.right.errors.map((error) => `B: ${error}`)].map((error) => <p key={error} role="alert" className="text-sm text-destructive">{error}</p>)}<Table><TableHeader><TableRow><TableHead>부 옵션</TableHead><TableHead>A</TableHead><TableHead>B</TableHead><TableHead>B − A</TableHead></TableRow></TableHeader><TableBody>{comparison.left.terms.map((term, index) => { const other = comparison.right.terms[index]; return <TableRow key={term.key}><TableCell>{term.label}</TableCell><TableCell>{left?.[term.key]?.trim() ? display(term.value) : "없음 (0)"}</TableCell><TableCell>{right?.[term.key]?.trim() ? display(other.value) : "없음 (0)"}</TableCell><TableCell>{display(term.value !== undefined && other.value !== undefined ? other.value - term.value : undefined)}</TableCell></TableRow>; })}</TableBody></Table></div> : <p className="text-sm text-muted-foreground">비교할 후보 두 개를 선택하세요.</p>}
    </UtilitySection>
    <UtilityTable table={STAT_TARGETS} value={draft.tables.statTargets ?? []} onChange={(rows) => updateTable("statTargets", rows)} disabled={disabled} />
    {(draft.tables.statTargets ?? []).length > 0 && <UtilitySection title="목표까지 남은 수치"><Table><TableHeader><TableRow><TableHead>능력치</TableHead><TableHead>현재</TableHead><TableHead>목표</TableHead><TableHead>부족분</TableHead><TableHead>달성</TableHead></TableRow></TableHeader><TableBody>{draft.tables.statTargets.map((row, index) => { const result = statDeficit(row); return <TableRow key={index}><TableCell>{row.stat || `${index + 1}번 능력치`}</TableCell><TableCell>{display(result.current)}</TableCell><TableCell>{display(result.target)}</TableCell><TableCell>{display(result.deficit)}</TableCell><TableCell>{result.deficit === undefined ? "입력 확인" : result.achieved ? "달성" : "미달"}</TableCell></TableRow>; })}</TableBody></Table></UtilitySection>}
  </div>;
}
