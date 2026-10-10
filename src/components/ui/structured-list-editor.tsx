"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId } from "react";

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
  function move(index: number, offset: number) {
    const next = [...value];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }
  function update(index: number, key: string, nextValue: string) {
    onChange(value.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: nextValue } : row));
  }
  return (
    <div className="space-y-3">
      {value.map((row, index) => (
        <fieldset key={index} disabled={disabled} className="min-w-0 rounded-xl border bg-background p-3 sm:p-4">
          <legend className="px-1 text-xs font-medium">{rowLabel} {index + 1}</legend>
          <div className="mb-3 flex flex-wrap items-center justify-end gap-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 위로`} disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 아래로`} disabled={disabled || index === value.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${rowLabel} ${index + 1} 제거`} disabled={disabled} onClick={() => onChange(value.filter((_, rowIndex) => rowIndex !== index))}><Trash2 /></Button>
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
                    <Input id={fieldId} value={row[column.key] ?? ""} maxLength={4000} placeholder={column.placeholder} onChange={(event) => update(index, column.key, event.target.value)} />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      {value.length === 0 && <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">{rowLabel}을 추가해 순서대로 정리하세요.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" disabled={disabled || value.length >= maxRows} onClick={() => onChange([...value, Object.fromEntries(columns.map((column) => [column.key, ""]))])}><Plus />{rowLabel} 추가</Button>
        <span className="text-xs tabular-nums text-muted-foreground">{value.length} / {maxRows}</span>
      </div>
    </div>
  );
}
