"use client";

import { useId, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import { Textarea } from "@/components/ui/textarea";
import type { GameField, GameRecord, GameTable } from "@/modules/game-hub/types";

export function UtilitySection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="min-w-0 space-y-4 rounded-xl border p-3 sm:p-5"><div><h3 className="font-semibold">{title}</h3>{description && <p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>}</div>{children}</section>;
}

export function UtilityFields({ fields, value, onChange, disabled = false }: {
  fields: readonly GameField[];
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return <fieldset disabled={disabled} className="grid min-w-0 gap-4 sm:grid-cols-2">{fields.map((field) => {
    const fieldId = `${id}-${field.key}`;
    const update = (next: string) => onChange({ ...value, [field.key]: next });
    return <div key={field.key} className={field.multiline ? "min-w-0 space-y-2 sm:col-span-2" : "min-w-0 space-y-2"}>
      <Label htmlFor={fieldId}>{field.label}</Label>
      {field.options ? <Select disabled={disabled} value={value[field.key] || "__empty"} onValueChange={(next) => update(next === "__empty" ? "" : next)}><SelectTrigger id={fieldId} className="w-full"><SelectValue placeholder="미지정" /></SelectTrigger><SelectContent><SelectItem value="__empty">미지정</SelectItem>{field.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select>
        : field.multiline ? <Textarea id={fieldId} value={value[field.key] ?? ""} maxLength={4000} placeholder={field.placeholder} onChange={(event) => update(event.target.value)} />
          : <Input id={fieldId} type={field.inputType ?? "text"} min={field.min} max={field.max} step={field.step} value={value[field.key] ?? ""} maxLength={4000} placeholder={field.placeholder} onChange={(event) => update(event.target.value)} />}
    </div>;
  })}</fieldset>;
}

export function UtilityTable({ table, value, onChange, disabled = false }: {
  table: GameTable;
  value: Array<Record<string, string>>;
  onChange: (value: Array<Record<string, string>>) => void;
  disabled?: boolean;
}) {
  return <UtilitySection title={table.label} description={table.description}><StructuredListEditor columns={table.columns} rowLabel={table.rowLabel} value={value} onChange={onChange} disabled={disabled} maxRows={table.maxRows} /></UtilitySection>;
}

export function ComparisonSelect({ records, value, onChange, disabled = false, label = "비교 대상" }: {
  records: readonly GameRecord[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const id = useId();
  return <div className="min-w-0 space-y-2"><Label htmlFor={id}>{label}</Label><Select disabled={disabled} value={value || "__empty"} onValueChange={(next) => onChange(next === "__empty" ? "" : next)}><SelectTrigger id={id} className="w-full"><SelectValue placeholder="저장한 기록 선택" /></SelectTrigger><SelectContent><SelectItem value="__empty">선택 안 함</SelectItem>{records.map((record) => <SelectItem key={record.id} value={record.id}>{record.title}</SelectItem>)}</SelectContent></Select></div>;
}
