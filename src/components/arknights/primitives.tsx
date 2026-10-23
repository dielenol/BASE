import Image from "next/image";
import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { ArknightsItem, ArknightsOperator } from "@/modules/arknights/catalog-types";

export const professionNames: Record<string, string> = { PIONEER: "뱅가드", WARRIOR: "가드", TANK: "디펜더", SNIPER: "스나이퍼", CASTER: "캐스터", MEDIC: "메딕", SUPPORT: "서포터", SPECIAL: "스페셜리스트" };
export const numberText = (value: number) => Math.floor(value).toLocaleString("ko-KR");
export const dayText = (value: string) => value.slice(0, 10).replaceAll("-", ".");

export function Panel({ title, eyebrow, description, action, className, children }: { title: string; eyebrow?: string; description?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return <section className={cn("min-w-0 rounded-2xl border border-border/70 bg-card p-4 sm:p-5", className)}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">{eyebrow && <p className="mb-1 text-[10px] font-semibold tracking-[0.18em] text-cyan-600 dark:text-cyan-400">{eyebrow}</p>}<h2 className="text-base font-semibold tracking-tight">{title}</h2>{description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{description}</p>}</div>{action}
    </div>{children}
  </section>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-sm leading-relaxed text-muted-foreground">{children}</div>;
}
export function Field({ label, children, className, htmlFor }: { label: string; children: ReactNode; className?: string; htmlFor?: string }) {
  return <div className={cn("min-w-0 space-y-1.5", className)}><Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}
export function NumberField({ label, value, onChange, min = 0, max = 999999999, disabled, id }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean; id?: string }) {
  return <Field label={label} htmlFor={id}><Input id={id} aria-label={label} type="number" min={min} max={max} step={1} value={value} disabled={disabled} onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.floor(next)))); }} /></Field>;
}
export function Choice({ label, value, onChange, options, disabled, id }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean; id?: string }) {
  return <Field label={label} htmlFor={id}><Select value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger id={id} aria-label={label} className="w-full min-w-0"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></Field>;
}
export function OperatorAvatar({ operator, className, size = 96 }: { operator: ArknightsOperator; className?: string; size?: number }) {
  return <Image src={operator.avatar} width={size} height={size} alt="" className={cn("object-contain", className)} />;
}
export function MaterialCost({ costs, items, limit }: { costs: Record<string, number>; items: ArknightsItem[]; limit?: number }) {
  const entries = Object.entries(costs).filter(([, quantity]) => quantity > 0);
  return <div className="flex flex-wrap gap-2">{entries.slice(0, limit).map(([id, quantity]) => {
    const item = items.find((candidate) => candidate.id === id);
    return <div key={id} className="flex min-w-0 items-center gap-1.5 rounded-lg bg-muted/60 px-2 py-1.5" title={item?.name ?? id}>{item?.icon && <Image src={item.icon} width={28} height={28} alt="" className="size-7 object-contain" />}<span className="text-xs tabular-nums"><span className="sr-only">{item?.name ?? id} </span>{numberText(quantity)}</span></div>;
  })}{limit && entries.length > limit ? <span className="self-center text-xs text-muted-foreground">+{entries.length - limit}종</span> : null}</div>;
}
