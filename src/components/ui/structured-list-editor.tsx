"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type StructuredListColumn = {
  key: string;
  label: string;
  placeholder?: string;
  options?: readonly string[];
  multiline?: boolean;
  inputType?: "number";
  min?: number;
  max?: number;
  step?: number | "any";
  initialValue?: string;
};

export function StructuredListEditor({
  columns, value, onChange, rowLabel, disabled = false, maxRows = 40,
}: {
  columns: readonly StructuredListColumn[];
  value: Array<Record<string, string>>;
  onChange: (value: Array<Record<string, string>>) => void;
  rowLabel: string;
  disabled?: boolean;
  maxRows?: number;
}) {
  const id = useId();
  const pageSize = 20;
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(value.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageStart = currentPage * pageSize;
  const container = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number | null>(null);
  useEffect(() => {
    if (focusRow.current === null) return;
    if (focusRow.current === -1) container.current?.querySelector<HTMLButtonElement>("[data-add-row]")?.focus();
    else {
      const row = container.current?.querySelector(`fieldset[data-row-index="${focusRow.current}"]`);
      const target = row?.querySelector<HTMLElement>("input, textarea, [role=combobox]") ?? row?.querySelector<HTMLElement>("button:not(:disabled)");
      target?.focus();
    }
    focusRow.current = null;
  }, [currentPage, value]);
  function changePage(next: number) {
    focusRow.current = next * pageSize;
    setPage(next);
  }
  function remove(index: number) {
    const next = value.filter((_, rowIndex) => rowIndex !== index);
    const nextPage = Math.min(currentPage, Math.max(0, Math.ceil(next.length / pageSize) - 1));
    setPage(nextPage);
    focusRow.current = next.length ? Math.min(index, next.length - 1) : -1;
    onChange(next);
  }
  function add() {
    setPage(Math.floor(value.length / pageSize));
    focusRow.current = value.length;
    onChange([...value, Object.fromEntries(columns.map((column) => [column.key, column.initialValue ?? ""]))]);
  }
  function move(index: number, offset: number) {
    const next = [...value];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setPage(Math.floor((index + offset) / pageSize));
    focusRow.current = index + offset;
    onChange(next);
  }
  function update(index: number, key: string, nextValue: string) {
    onChange(value.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: nextValue } : row));
  }
  return (
    <div ref={container} className="space-y-3">
      <div id={`${id}-rows`} className="space-y-3">
      {value.slice(pageStart, pageStart + pageSize).map((row, localIndex) => {
        const index = pageStart + localIndex;
        return (
        <fieldset key={index} data-row-index={index} disabled={disabled} className="min-w-0 rounded-xl border bg-background p-3 sm:p-4">
          <legend className="px-1 text-xs font-medium">{rowLabel} {index + 1}</legend>
          <div className="mb-3 flex flex-wrap items-center justify-end gap-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 위로`} disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 아래로`} disabled={disabled || index === value.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 제거`} disabled={disabled} onClick={() => remove(index)}><Trash2 /></Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {columns.map((column) => {
              const fieldId = `${id}-${index}-${column.key}`;
              return (
                <div key={column.key} className={column.multiline ? "min-w-0 space-y-1.5 sm:col-span-2" : "min-w-0 space-y-1.5"}>
                  <Label htmlFor={fieldId}>{column.label}</Label>
                  {column.options ? (
                    <Select value={row[column.key] || "__empty"} disabled={disabled} onValueChange={(next) => update(index, column.key, next === "__empty" ? "" : next)}>
                      <SelectTrigger id={fieldId} className="w-full"><SelectValue placeholder="선택" /></SelectTrigger>
                      <SelectContent><SelectItem value="__empty">미지정</SelectItem>{column.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : column.multiline ? (
                    <Textarea id={fieldId} value={row[column.key] ?? ""} maxLength={4000} placeholder={column.placeholder} onChange={(event) => update(index, column.key, event.target.value)} />
                  ) : (
                    <Input id={fieldId} type={column.inputType ?? "text"} min={column.min} max={column.max} step={column.step} value={row[column.key] ?? ""} maxLength={4000} placeholder={column.placeholder} onChange={(event) => update(index, column.key, event.target.value)} />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ); })}
      </div>
      {value.length === 0 && <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">{rowLabel}을 추가해 순서대로 정리하세요.</p>}
      {pageCount > 1 && <nav aria-label={`${rowLabel} 목록 페이지`} className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" aria-label={`${rowLabel} 이전 페이지`} aria-controls={`${id}-rows`} disabled={disabled || currentPage === 0} onClick={() => changePage(currentPage - 1)}>이전</Button>
        <span role="status" className="text-xs tabular-nums text-muted-foreground">{currentPage + 1} / {pageCount}페이지 · {pageStart + 1}–{Math.min(pageStart + pageSize, value.length)} / {value.length}개</span>
        <Button type="button" variant="outline" size="sm" aria-label={`${rowLabel} 다음 페이지`} aria-controls={`${id}-rows`} disabled={disabled || currentPage === pageCount - 1} onClick={() => changePage(currentPage + 1)}>다음</Button>
      </nav>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" data-add-row variant="outline" disabled={disabled || value.length >= maxRows} onClick={add}><Plus />{rowLabel} 추가</Button>
        <span className="text-xs tabular-nums text-muted-foreground">{value.length} / {maxRows}</span>
      </div>
    </div>
  );
}
