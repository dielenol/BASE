"use client";

import { FileText, Folder, ListTodo, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { requestJson } from "@/lib/client-request";
import type { SearchResult } from "@/modules/search/types";

const groups = [
  { kind: "task", title: "할 일", Icon: ListTodo, href: "/tasks" },
  { kind: "project", title: "프로젝트", Icon: Folder, href: "/projects" },
  { kind: "document", title: "문서", Icon: FileText, href: "/knowledge" },
] as const;

export function GlobalSearch() {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement>(null);
  // The dialog has no DialogTrigger, so it records where focus should come back to.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<{ query: string; results: SearchResult[]; error?: string }>({ query: "", results: [] });
  const [retry, setRetry] = useState(0);
  const trimmed = query.trim();
  const pending = !!trimmed && response.query !== trimmed;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const active = document.activeElement;
        if (active instanceof HTMLElement && !active.closest('[role="dialog"]')) returnFocusRef.current = active;
        setOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open || !trimmed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await requestJson<{ results: SearchResult[] }>(`/api/v1/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setResponse({ query: trimmed, results: result.results });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ query: trimmed, results: [], error: error instanceof Error ? error.message : "검색하지 못했습니다." });
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [trimmed, open, retry]);

  function navigate(href: string) { setOpen(false); router.push(href); }

  return <>
    {/* An icon on phones, a search field look on desktop; the dialog is the same everywhere. */}
    <Button
      variant="outline"
      className="size-10 rounded-full px-0 text-muted-foreground sm:size-10 lg:h-9 lg:w-full lg:max-w-md lg:justify-start lg:rounded-lg lg:px-3"
      ref={triggerRef}
      onClick={() => {
        returnFocusRef.current = triggerRef.current;
        setOpen(true);
      }}
      aria-label="전체 검색"
    >
      <Search className="size-4" />
      <span className="hidden font-normal lg:inline">전체 검색</span>
      <kbd className="ml-auto hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline">⌘/Ctrl K</kbd>
    </Button>
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="전체 검색"
      description="할 일, 프로젝트, 지식과 게임 문서를 검색합니다."
      showCloseButton
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = returnFocusRef.current?.isConnected ? returnFocusRef.current : triggerRef.current;
        target?.focus();
      }}
    >
      <Command shouldFilter={false}>
        <CommandInput value={query} onValueChange={setQuery} placeholder="할 일, 프로젝트, 문서 검색" maxLength={200} autoFocus />
        <CommandList aria-busy={pending}>
          {!trimmed ? <p className="p-5 text-center text-sm text-muted-foreground">제목이나 본문에 포함된 검색어를 입력하세요.</p>
            : pending ? <p role="status" className="p-5 text-center text-sm">검색 중…</p>
            : response.error ? <div role="alert" className="space-y-2 p-4 text-sm"><p>{response.error}</p><Button variant="outline" onClick={() => setRetry((n) => n + 1)}>다시 시도</Button></div>
            : <>
              {response.results.length === 0 && <p role="status" className="p-4 text-center text-sm text-muted-foreground">검색 결과가 없습니다.</p>}
              {groups.map(({ kind, title, Icon, href }) => <CommandGroup key={kind} heading={title}>
                {response.results.filter((result) => result.kind === kind).map((result) => <CommandItem key={`${kind}:${result.id}`} value={`${kind}:${result.id}`} onSelect={() => navigate(result.href)}><Icon /><span className="truncate">{result.title}</span></CommandItem>)}
                <CommandItem value={`more:${kind}`} onSelect={() => navigate(`${href}?q=${encodeURIComponent(trimmed)}`)} className="text-xs text-muted-foreground">{title} 페이지에서 계속 검색</CommandItem>
                {kind === "task" && <CommandItem value="completed:task" onSelect={() => navigate(`/tasks?view=completed&q=${encodeURIComponent(trimmed)}`)} className="text-xs text-muted-foreground">완료한 할 일에서 검색</CommandItem>}
              </CommandGroup>)}
            </>}
        </CommandList>
      </Command>
    </CommandDialog>
  </>;
}
