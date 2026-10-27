"use client";

import { CheckCheck, ExternalLink, ListChecks } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { GameProfile, GameRecordInput, GameReference, GameTable } from "@/modules/game-hub/types";

export function GameRecordDetails({ profile, record, reference, controls, pending, onGoalChange }: {
  profile: GameProfile;
  record: GameRecordInput;
  reference?: GameReference;
  controls: readonly { input: string; action: string }[];
  pending: boolean;
  onGoalChange?: (index: number, complete: boolean) => void;
}) {
  const goals = (record.tables.goals ?? []).filter((row) => row.target?.trim());
  const completed = goals.filter((row) => row.state === "완료").length;
  return (
    <Tabs defaultValue={profile.primaryTable} className="min-w-0">
      <TabsList className="w-full flex-wrap justify-start gap-1 group-data-horizontal/tabs:h-auto" aria-label="기록 상세 항목">
        {profile.tables.map((table) => <TabsTrigger className="flex-auto" key={table.key} value={table.key}>{table.label}</TabsTrigger>)}
        {controls.length > 0 && <TabsTrigger className="flex-auto" value="controls">키마 조작</TabsTrigger>}
        {profile.key !== "rimworld" && <TabsTrigger className="flex-auto" value="notes">운용 메모</TabsTrigger>}
      </TabsList>
      {profile.tables.map((table) => (
        <TabsContent key={table.key} value={table.key} className="mt-5 min-w-0 space-y-6">
          {table.key === profile.primaryTable && (
            <dl className="grid gap-3 sm:grid-cols-2">
              {profile.fields.filter((field) => record.fields[field.key]?.trim()).map((field) => <div key={field.key} className={field.multiline ? "rounded-lg bg-muted/45 p-3 sm:col-span-2" : "min-w-0 rounded-lg bg-muted/45 p-3"}><dt className="mb-1.5 text-xs text-muted-foreground">{field.label}</dt><dd className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{record.fields[field.key]}</dd></div>)}
            </dl>
          )}
          <div><h3 className="font-semibold">{table.label}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{table.description}</p></div>
          {table.key === "goals" ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3"><Progress value={goals.length ? completed / goals.length * 100 : 0} className="h-2" aria-label="준비 목표 진행률" /><span className="shrink-0 text-xs tabular-nums">{completed} / {goals.length}</span></div>
              {goals.length === 0 && <EmptyRows label="아직 준비 목표가 없습니다. 수정 화면에서 필요한 항목을 추가하세요." />}
              {(record.tables.goals ?? []).map((row, index) => row.target?.trim() && <label key={index} className="flex items-start gap-3 rounded-lg border p-4"><Checkbox aria-label={`${row.target} 완료`} checked={row.state === "완료"} disabled={pending || !onGoalChange} onCheckedChange={(value) => onGoalChange?.(index, value === true)} className="mt-0.5 shrink-0" /><span className={row.state === "완료" ? "min-w-0 break-words text-sm leading-6 text-muted-foreground line-through" : "min-w-0 break-words text-sm leading-6"}>{row.target}</span></label>)}
              {reference && <p className="text-xs text-muted-foreground">내 세팅으로 저장하면 준비 상태를 체크할 수 있습니다.</p>}
            </div>
          ) : table.key === profile.secondaryTable ? (
            <Timeline table={table} rows={record.tables[table.key] ?? []} keyboard={profile.key === "monster-hunter"} />
          ) : profile.key === "monster-hunter" ? (
            <EquipmentTable table={table} rows={record.tables[table.key] ?? []} />
          ) : (
            <RosterCards table={table} rows={record.tables[table.key] ?? []} />
          )}
        </TabsContent>
      ))}
      {controls.length > 0 && <TabsContent value="controls" className="mt-5 space-y-4"><div><h3 className="font-semibold">키보드 · 마우스 기본 조작</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">기본 키 설정 기준입니다. +는 동시 입력, →는 순서대로 입력합니다.</p></div><div className="grid gap-2">{controls.map((control) => <div key={control.input} className="grid gap-2 rounded-lg border px-4 py-3 sm:grid-cols-[minmax(0,1fr)_2fr]"><kbd className="break-words font-mono text-xs leading-6">{control.input}</kbd><span className="text-sm leading-6">{control.action}</span></div>)}</div></TabsContent>}
      {profile.key !== "rimworld" && <TabsContent value="notes" className="mt-5"><h3 className="mb-4 font-semibold">운용 메모</h3>{record.notes ? <p className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{record.notes}</p> : <EmptyRows label="실전에서 확인한 점과 대체 구성을 기록해보세요." />}</TabsContent>}
      {reference && <aside className="mt-5 space-y-3 border-t pt-5"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">원문 참고 자료</Badge><span className="text-xs text-muted-foreground">{reference.sourceDate} 원문 기준 · 최신 패치 재검증 전</span></div>{reference.cautions.map((note) => <p key={note} className="text-xs leading-5 text-muted-foreground">{note}</p>)}<div className="flex flex-wrap gap-x-4 gap-y-2"><a href={reference.sourceUrl} className="inline-flex items-center gap-1 text-xs underline underline-offset-4">{reference.sourceLabel}<ExternalLink className="size-3" /></a>{reference.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-4">{source.label}<ExternalLink className="size-3" /></a>)}</div></aside>}
    </Tabs>
  );
}

function filledRows(rows: Array<Record<string, string>>) {
  return rows.filter((row) => Object.values(row).some((value) => value.trim()));
}

function EmptyRows({ label }: { label: string }) {
  return <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-7 text-center"><ListChecks className="size-6 text-muted-foreground" /><p className="text-sm leading-6 text-muted-foreground">{label}</p></div>;
}

function EquipmentTable({ table, rows }: { table: GameTable; rows: Array<Record<string, string>> }) {
  const filled = filledRows(rows);
  if (!filled.length) return <EmptyRows label="수정 화면에서 장비를 추가하세요." />;
  return <Table><TableHeader><TableRow>{table.columns.map((column) => <TableHead key={column.key}>{column.label}</TableHead>)}</TableRow></TableHeader><TableBody>{filled.map((row, index) => <TableRow key={index}>{table.columns.map((column, colIndex) => <TableCell key={column.key} className={colIndex === 0 ? "w-14 align-top font-medium" : "min-w-28 whitespace-pre-wrap break-words align-top leading-6 [overflow-wrap:anywhere]"}>{row[column.key] || "—"}</TableCell>)}</TableRow>)}</TableBody></Table>;
}

function RosterCards({ table, rows }: { table: GameTable; rows: Array<Record<string, string>> }) {
  const filled = filledRows(rows);
  if (!filled.length) return <EmptyRows label={`${table.rowLabel}을 추가해 구성을 완성해보세요.`} />;
  return <div className="grid gap-3 sm:grid-cols-2">{filled.map((row, index) => <div key={index} className="min-w-0 rounded-xl border p-4"><p className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="grid size-6 place-items-center rounded-md bg-muted font-mono">{String(index + 1).padStart(2, "0")}</span>{table.rowLabel}</p><dl className="space-y-2">{table.columns.map((column) => <div key={column.key} className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] gap-2"><dt className="text-xs leading-6 text-muted-foreground">{column.label}</dt><dd className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{row[column.key] || "—"}</dd></div>)}</dl></div>)}</div>;
}

function Timeline({ table, rows, keyboard }: { table: GameTable; rows: Array<Record<string, string>>; keyboard: boolean }) {
  const filled = filledRows(rows);
  if (!filled.length) return <EmptyRows label={`${table.rowLabel}을 추가해 플레이 흐름을 기록하세요.`} />;
  return <ol className="space-y-3">{filled.map((row, index) => <li key={index} className="relative flex min-w-0 gap-3 rounded-xl border p-4"><span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-foreground font-mono text-xs text-background">{index + 1}</span><dl className="min-w-0 flex-1 space-y-3">{table.columns.filter((column) => row[column.key]?.trim()).map((column, columnIndex) => <div key={column.key}><dt className="mb-1 text-[11px] text-muted-foreground">{column.label}</dt><dd className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{keyboard && column.key === "input" ? <kbd className="inline-block rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs">{row[column.key]}</kbd> : columnIndex === 0 ? <strong className="font-medium">{row[column.key]}</strong> : row[column.key]}</dd></div>)}</dl>{table.key === "journal" && <CheckCheck className="hidden size-4 text-muted-foreground sm:block" />}</li>)}</ol>;
}
