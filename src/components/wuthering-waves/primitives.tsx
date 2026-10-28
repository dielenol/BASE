"use client";

import Image from "next/image";
import { useId, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { WuwaEntity } from "@/modules/wuthering-waves/catalog-types";

export function WuwaIcon({ entity, size = 80, className }: { entity: Pick<WuwaEntity, "icon" | "name">; size?: number; className?: string }) {
  return <Image src={entity.icon} alt={entity.name} width={size} height={size} unoptimized className={cn("shrink-0 object-contain", className)} />;
}

export function WuwaPanel({ title, description, action, children, className }: { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("min-w-0 rounded-2xl border border-border/70 bg-card p-4 sm:p-5", className)}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="text-base font-semibold tracking-tight">{title}</h2>{description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{description}</p>}</div>
      {action}
    </div>{children}
  </section>;
}

export function WuwaEmpty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-sm leading-relaxed text-muted-foreground">{children}</div>;
}

export function WuwaChoice({ label, value, onChange, options, disabled, id }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean; id?: string }) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={fieldId} className="text-xs text-muted-foreground">{label}</Label><Select value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger id={fieldId} aria-label={label} className="w-full min-w-0"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

export function WuwaNumberField({ label, value, onChange, min = 0, max = 999999999, disabled, id }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean; id?: string }) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={fieldId} className="text-xs text-muted-foreground">{label}</Label><Input id={fieldId} aria-label={label} type="number" min={min} max={max} step={1} value={value} disabled={disabled} onChange={(event) => {
    const next = Number(event.target.value);
    if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.floor(next))));
  }} /></div>;
}
