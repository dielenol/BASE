"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

export type CareerMutation = (path: string, payload: unknown, method?: "POST" | "PATCH" | "DELETE") => Promise<unknown>;
export function useCareerMutation(onSaved: () => void): { mutate: CareerMutation; pending: boolean; error: string; success: string } {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const mutate: CareerMutation = async (path, payload, method = "POST") => {
    setPending(true); setError(""); setSuccess("");
    try {
      const result = await requestJson(`/api/v1/career${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }, "저장하지 못했습니다. 입력 내용을 유지했으니 다시 시도하세요.");
      setSuccess("저장했습니다."); onSaved(); return result;
    } catch (cause) { setError(getClientRequestMessage(cause, "저장하지 못했습니다. 다시 시도하세요.")); throw cause; }
    finally { setPending(false); }
  };
  return { mutate, pending, error, success };
}
export function Feedback({ error, success }: { error: string; success: string }) {
  return <>{error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}{success && <p role="status" className="text-sm text-muted-foreground">{success}</p>}</>;
}
export function Field({ label, value, onChange, multiline = false, required = false, type = "text", placeholder, disabled = false }: {
  label: string; value: string; onChange: (value: string) => void; multiline?: boolean; required?: boolean; type?: string; placeholder?: string; disabled?: boolean;
}) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label>{multiline ? <Textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} required={required} maxLength={8000} placeholder={placeholder} disabled={disabled} rows={4} /> : <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} type={type} required={required} maxLength={4000} placeholder={placeholder} disabled={disabled} />}</div>;
}
export function Choice({ label, value, onChange, options, disabled = false }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label><SearchableSelect id={id} className="w-full" value={value} onValueChange={onChange} options={options} disabled={disabled} /></div>;
}
export function Section({ title, description, children, actions }: { title: string; description?: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 [overflow-wrap:anywhere] sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-heading text-lg font-medium tracking-tight">{title}</h2>{description && <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>}</div>{actions}</div>{children}</section>;
}
export function SaveButton({ pending, children = "저장" }: { pending: boolean; children?: ReactNode }) { return <Button type="submit" disabled={pending}>{pending ? "저장 중…" : children}</Button>; }
