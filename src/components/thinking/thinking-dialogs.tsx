"use client";

import { CircleAlert, Link2, LoaderCircle, Plus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ThinkingCandidate, ThinkingThought, ThoughtKind } from "@/modules/thinking/types";

import { jsonRequest, thoughtKinds, useThinkingResource } from "./thinking-ui";

export function ThinkingAddActions({ api, onAdd }: { api: string; onAdd: (id: string, edit: boolean) => void }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <ThinkingAddDialog api={api} onAdd={onAdd} mode="attach" />
      <ThinkingAddDialog api={api} onAdd={onAdd} mode="create" />
    </div>
  );
}

function ThinkingAddDialog({ api, onAdd, mode }: { api: string; onAdd: (id: string, edit: boolean) => void; mode: "create" | "attach" }) {
  const create = mode === "create";
  const label = create ? "새 생각" : "기존 생각 연결";
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ThoughtKind>("note");
  const [documentId, setDocumentId] = useState("");
  const [search, setSearch] = useState("");
  const [candidateQuery, setCandidateQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const candidatesPath = `${api}/candidates${candidateQuery ? `?q=${encodeURIComponent(candidateQuery)}` : ""}`;
  const candidates = useThinkingResource<{ documents: ThinkingCandidate[] }>(!create && open ? candidatesPath : null);

  function changeOpen(next: boolean) {
    if (busy.current) return;
    setOpen(next);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || (create ? !title.trim() : !documentId)) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const response = await requestJson<{ thought: ThinkingThought }>(
        create ? api : `${api}/links`,
        jsonRequest("POST", create ? { title: title.trim(), kind } : { documentId }),
        create ? "생각을 만들지 못했습니다." : "생각을 연결하지 못했습니다.",
      );
      setOpen(false);
      setTitle("");
      setKind("note");
      setDocumentId("");
      setSearch("");
      setCandidateQuery("");
      onAdd(response.thought.id, create);
    } catch (cause) {
      setError(getClientRequestMessage(cause));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="content" variant={create ? "default" : "outline"}>
          {create ? <Plus aria-hidden="true" /> : <Link2 aria-hidden="true" />}{label}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        preventOutsideDismiss={pending || (create && !!title.trim())}
        className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{create ? "제목과 종류를 정하면 원문 편집기가 열립니다." : "지식에 있는 원문을 이 프로젝트에서 함께 사용합니다."}</DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-4" onSubmit={(event) => void submit(event)}>
          {create ? (
            <>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="thinking-create-title">제목</Label>
                <Input id="thinking-create-title" value={title} maxLength={200} required disabled={pending} onChange={(event) => setTitle(event.target.value)} placeholder="무엇을 생각하고 있나요?" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="thinking-create-kind">종류</Label>
                <Select value={kind} onValueChange={(value) => setKind(value as ThoughtKind)} disabled={pending}>
                  <SelectTrigger id="thinking-create-kind" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(thoughtKinds).map(([value, item]) => <SelectItem key={value} value={value}>{item.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="thinking-attach-search">원문 검색</Label>
              <div className="flex min-w-0 items-center gap-2">
                <Input id="thinking-attach-search" className="min-w-0 flex-1" value={search} disabled={pending} maxLength={200} placeholder="지식 문서 제목" onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  setDocumentId("");
                  setCandidateQuery(search.trim());
                }} />
                <Button type="button" variant="outline" disabled={pending} onClick={() => { setDocumentId(""); setCandidateQuery(search.trim()); }}>검색</Button>
              </div>
              <Label htmlFor="thinking-attach-document">연결할 원문</Label>
              <SearchableSelect
                id="thinking-attach-document"
                value={documentId}
                onValueChange={setDocumentId}
                disabled={pending || candidates.loading || !!candidates.error}
                placeholder={candidates.loading ? "원문 불러오는 중…" : "원문 선택"}
                searchPlaceholder="검색 결과 좁히기"
                emptyMessage="연결할 원문이 없습니다."
                options={candidates.data?.documents.map((document) => ({
                  value: document.id,
                  label: document.title,
                  description: document.kind ? thoughtKinds[document.kind].label : "지식 문서",
                })) ?? []}
              />
              {candidates.error && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                  <span>{candidates.error}</span>
                  <Button type="button" variant="outline" size="content" onClick={candidates.refresh}>다시 불러오기</Button>
                </div>
              )}
            </div>
          )}
          {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => changeOpen(false)}>취소</Button>
            <Button type="submit" disabled={pending || (create ? !title.trim() : !documentId)}>
              {pending && <LoaderCircle aria-hidden="true" className="animate-spin" />}
              {create ? "만들고 편집" : "이 프로젝트에 연결"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
