"use client";

import { Link2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { requestJson } from "@/lib/client-request";

type ResponseData = { links: Array<{ id: string; title: string; href: string }>; options: Array<{ id: string; title: string }> };

export function RelatedKnowledge({ entityType, entityId }: { entityType: "document" | "project" | "lesson"; entityId: string }) {
  const [data, setData] = useState<ResponseData>({ links: [], options: [] });
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [targetType, setTargetType] = useState<"project" | "lesson">("project");
  const [revision, setRevision] = useState(0);
  const [resolvedKey, setResolvedKey] = useState("");
  const [pending, startTransition] = useTransition();
  const requestKey = `${entityType}:${entityId}:${query}:${targetType}:${revision}`;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ entityType, entityId, q: query, targetType });
        const result = await requestJson<ResponseData>(`/api/v1/knowledge/links?${params}`, { signal: controller.signal });
        if (!controller.signal.aborted) { setData(result); setError(undefined); setResolvedKey(requestKey); }
      } catch (reason) { if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : "연결을 불러오지 못했습니다."); setResolvedKey(requestKey); } }
    }, query ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [entityType, entityId, query, targetType, revision, requestKey]);

  function mutate(body: unknown, method: "POST" | "DELETE") {
    startTransition(async () => {
      try {
        await requestJson("/api/v1/knowledge/links", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        setRevision((n) => n + 1); setOpen(false); setQuery("");
      } catch (reason) { toast.error(reason instanceof Error ? reason.message : "연결을 저장하지 못했습니다."); }
    });
  }

  return <section className="my-4 rounded-xl border p-3" aria-label={entityType === "document" ? "연결된 프로젝트와 수업" : "관련 지식 문서"}>
    <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto flex items-center gap-2 text-sm font-medium"><Link2 className="size-4" />{entityType === "document" ? "연결된 프로젝트와 수업" : "관련 지식 문서"}</h3><Button variant="outline" size="sm" onClick={() => setOpen(true)} disabled={pending}><Plus /> 연결</Button></div>
    {error ? <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span>{error}</span><Button variant="ghost" size="sm" onClick={() => setRevision((n) => n + 1)}>다시 시도</Button></div>
      : <ul className="mt-2 space-y-1">{data.links.map((link) => <li key={link.id} className="flex min-w-0 items-center gap-2"><Link href={link.href} className="min-w-0 flex-1 truncate text-sm text-primary underline underline-offset-2">{link.title}</Link><Button variant="ghost" size="icon-sm" aria-label={`${link.title} 연결 해제`} disabled={pending} onClick={() => mutate({ id: link.id }, "DELETE")}><X /></Button></li>)}</ul>}
    {!error && data.links.length === 0 && <p className="mt-2 text-xs text-muted-foreground">필요한 자료를 연결하면 양쪽 화면에서 바로 열 수 있습니다.</p>}
    <CommandDialog open={open} onOpenChange={setOpen} title="자료 연결" description="연결할 문서, 프로젝트 또는 수업을 검색하세요." showCloseButton>
      {entityType === "document" && <div className="px-3 pt-3"><Select value={targetType} onValueChange={(value) => setTargetType(value as "project" | "lesson")} disabled={pending}><SelectTrigger aria-label="연결 대상 유형"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="project">프로젝트</SelectItem><SelectItem value="lesson">수업</SelectItem></SelectContent></Select></div>}
      <Command shouldFilter={false}><CommandInput value={query} onValueChange={setQuery} maxLength={200} placeholder="연결할 항목 검색" disabled={pending} /><CommandList aria-busy={resolvedKey !== requestKey}>
        {resolvedKey !== requestKey ? <p role="status" className="p-4 text-sm">검색 중…</p> : error ? <p role="alert" className="p-4 text-sm">{error}</p> : data.options.length === 0 ? <p className="p-4 text-sm text-muted-foreground">검색 결과가 없습니다. 다른 검색어로 찾아보세요.</p> : data.options.map((option) => <CommandItem key={option.id} value={option.id} disabled={pending} onSelect={() => mutate(entityType === "document" ? { documentId: entityId, target: { entityType: targetType, entityId: option.id } } : { documentId: option.id, target: { entityType, entityId } }, "POST")}>{option.title}</CommandItem>)}
      </CommandList></Command>
    </CommandDialog>
  </section>;
}
