"use client";

import { useState } from "react";

import { ComparisonSelect, UtilityFields, UtilitySection, UtilityTable } from "@/components/game-utilities/shared";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { calculateMonsterHunterDeficits, compareMonsterHunterSkills, MONSTER_HUNTER_UTILITY, type IntegerAmount } from "@/modules/game-hub/utilities/monster-hunter";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

function amountLabel(amount: IntegerAmount) {
  return amount.state === "known" ? amount.value : amount.state === "invalid" ? "입력 오류" : "미입력";
}

function DeficitSummary({ title, rows }: { title: string; rows: Array<Record<string, string>> }) {
  const result = calculateMonsterHunterDeficits(rows);
  return <UtilitySection title={`${title} 부족량`}>
    {result.unnamedRows > 0 && <p role="status" className="text-sm text-destructive">이름 없는 {result.unnamedRows}개 행은 계산에서 제외했습니다.</p>}
    {result.rows.length === 0 ? <p className="text-sm text-muted-foreground">계산할 {title}을 입력하세요.</p> : <Table>
      <TableCaption>부족량 = max(필요 합계 − 보유 합계, 0). 빈칸과 잘못된 수량은 계산하지 않습니다.</TableCaption>
      <TableHeader><TableRow><TableHead>이름</TableHead><TableHead>필요</TableHead><TableHead>보유</TableHead><TableHead>부족</TableHead></TableRow></TableHeader>
      <TableBody>{result.rows.map((row) => <TableRow key={row.key}><TableCell className="max-w-48 whitespace-normal break-words">{row.name}</TableCell><TableCell>{amountLabel(row.required)}</TableCell><TableCell>{amountLabel(row.owned)}</TableCell><TableCell>{row.shortage ?? "계산 불가"}</TableCell></TableRow>)}</TableBody>
    </Table>}
  </UtilitySection>;
}

export function MonsterHunterUtility({ profile, recordId, draft, records, disabled, onChange }: GameUtilityProps) {
  const [comparisonId, setComparisonId] = useState("");
  const candidates = records.filter((record) => record.gameKey === "monster-hunter" && record.id !== recordId);
  const comparison = candidates.find((record) => record.id === comparisonId);
  const result = compareMonsterHunterSkills(draft, comparison);
  const basicFields = profile.fields.filter((field) => ["weapon", "charm", "augments"].includes(field.key));

  return <div className="min-w-0 space-y-4">
    <UtilitySection title="장비 조건" description="기존 자유 서술 스킬은 자동 해석하지 않습니다. 아래 구조화 스킬 레벨에 직접 입력한 값만 계산합니다.">
      <UtilityFields fields={basicFields} value={draft.fields} disabled={disabled} onChange={(fields) => onChange({ ...draft, fields })} />
    </UtilitySection>
    <UtilityTable table={MONSTER_HUNTER_UTILITY.tables[0]} value={draft.tables.skillLevels ?? []} disabled={disabled} onChange={(rows) => onChange({ ...draft, tables: { ...draft.tables, skillLevels: rows } })} />
    <UtilitySection title="스킬 A/B 비교" description="A는 현재 편집 내용, B는 선택한 기록의 저장된 내용입니다. 차이 = A − B, 목표 부족량은 A 기준입니다. 미입력은 0으로 간주하지 않으므로 없는 스킬은 0을 직접 입력하세요.">
      <ComparisonSelect records={candidates} value={comparison?.id ?? ""} onChange={setComparisonId} disabled={disabled} label="비교할 저장 세팅 B" />
      {!comparison && <p className="text-sm text-muted-foreground">저장한 세팅을 선택하면 B와 비교할 수 있습니다.</p>}
      {!result.hasCurrentSkills && <p className="text-sm text-muted-foreground">현재 세팅 A의 구조화 스킬이 미입력 상태입니다.</p>}
      {comparison && !result.hasComparisonSkills && <p className="text-sm text-muted-foreground">비교 세팅 B의 구조화 스킬이 미입력 상태입니다.</p>}
      {(result.unnamedRowsA > 0 || result.unnamedRowsB > 0) && <p role="status" className="text-sm text-destructive">이름 없는 행은 비교에서 제외했습니다. A {result.unnamedRowsA}개 / B {result.unnamedRowsB}개</p>}
      {result.rows.length > 0 && <Table>
        <TableCaption>같은 이름은 공백·대소문자·전각 차이를 정규화해 합산합니다. 목표는 같은 스킬의 가장 높은 입력값입니다. 빈칸·오류가 있으면 결과를 확정하지 않습니다.</TableCaption>
        <TableHeader><TableRow><TableHead>스킬</TableHead><TableHead>A 레벨</TableHead><TableHead>B 레벨</TableHead><TableHead>차이 A−B</TableHead><TableHead>A 목표</TableHead><TableHead>A 부족</TableHead></TableRow></TableHeader>
        <TableBody>{result.rows.map((row) => <TableRow key={row.key}>
          <TableCell className="max-w-48 whitespace-normal break-words">{row.name}</TableCell><TableCell>{amountLabel(row.a)}</TableCell><TableCell>{amountLabel(row.b)}</TableCell>
          <TableCell>{row.delta === undefined ? "계산 불가" : row.delta > 0 ? `+${row.delta}` : row.delta}</TableCell><TableCell>{amountLabel(row.target)}</TableCell><TableCell>{row.shortage ?? "계산 불가"}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
    </UtilitySection>
    {MONSTER_HUNTER_UTILITY.tables.slice(1).map((table) => <div className="min-w-0 space-y-4" key={table.key}>
      <UtilityTable table={table} value={draft.tables[table.key] ?? []} disabled={disabled} onChange={(rows) => onChange({ ...draft, tables: { ...draft.tables, [table.key]: rows } })} />
      <DeficitSummary title={table.key === "decorations" ? "장식주" : "제작 재료"} rows={draft.tables[table.key] ?? []} />
    </div>)}
  </div>;
}
