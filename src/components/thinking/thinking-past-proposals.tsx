"use client";

import { ArrowLeft, History, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ThinkingProposalSummary } from "@/modules/thinking/types";

import { ThinkingProposalReview } from "./thinking-proposal";
import { thinkingDate, useThinkingResource } from "./thinking-ui";

type ProposalPage = { proposals: ThinkingProposalSummary[]; hasMore: boolean };
type PastProps = { api: string; userId: string; timeZone: string; onApplied: () => void; onRead: (id: string) => void };
const PAGE_SIZE = 20;

export function ThinkingPastProposals({ api, userId, timeZone, onApplied, onRead }: PastProps) {
  const endpoint = `${api}/proposals`;
  const first = useThinkingResource<ProposalPage>(`${endpoint}?offset=0&limit=${PAGE_SIZE}`);
  const [pages, setPages] = useState<ProposalPage[]>([]);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [moreError, setMoreError] = useState("");
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const proposals = [...new Map([...(first.data?.proposals ?? []), ...pages.flatMap((page) => page.proposals)].map((proposal) => [proposal.id, proposal])).values()];
  const hasMore = pages.at(-1)?.hasMore ?? first.data?.hasMore;

  async function loadMore() {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoading(true);
    setMoreError("");
    try {
      const offset = (pages.length + 1) * PAGE_SIZE;
      const result = await requestJson<ProposalPage>(`${endpoint}?offset=${offset}&limit=${PAGE_SIZE}`);
      setPages((current) => [...current, result]);
    } catch (error) {
      setMoreError(getClientRequestMessage(error));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  if (!first.data) {
    return first.error ? (
      <div className="space-y-2">
        <p role="alert" className="wrap-anywhere text-sm text-destructive">{first.error}</p>
        <Button type="button" variant="outline" size="content" onClick={first.refresh}>이전 제안 다시 불러오기</Button>
      </div>
    ) : <p role="status" className="text-sm text-muted-foreground">이전 제안을 불러오는 중…</p>;
  }

  return (
    <section aria-label="이전 AI 제안 목록" className="min-w-0 space-y-3">
      {proposals.length > 0 ? (
        <ul className="space-y-2">
          {proposals.map((proposal) => (
            <li key={proposal.id}>
              <ThinkingProposalReview
                api={api}
                proposalId={proposal.id}
                userId={userId}
                onApplied={() => { setAppliedIds((ids) => [...ids, proposal.id]); onApplied(); first.refresh(); }}
                onRead={onRead}
                label={
                  <span className="grid gap-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span>생각 {proposal.thoughtCount}개 · 관계 {proposal.relationCount}개</span>
                      <Badge variant="secondary">{proposal.status === "applied" || appliedIds.includes(proposal.id) ? "반영됨" : "검토 가능"}</Badge>
                    </span>
                    <time dateTime={proposal.createdAt} className="text-xs text-muted-foreground">{thinkingDate(proposal.createdAt, timeZone)}</time>
                  </span>
                }
              />
            </li>
          ))}
        </ul>
      ) : <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">이 프로젝트에 남아 있는 AI 제안이 없습니다.</p>}
      {(moreError || first.error) && <p role="alert" className="wrap-anywhere text-sm text-destructive">{moreError || first.error}</p>}
      {hasMore && <Button type="button" size="content" variant="outline" disabled={loading} onClick={() => void loadMore()}>{loading && <LoaderCircle aria-hidden="true" className="animate-spin" />}더 보기</Button>}
    </section>
  );
}

export function ThinkingPastProposalSheet(props: PastProps) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild><Button type="button" variant="ghost" size="content" className="text-muted-foreground"><History aria-hidden="true" />이전 제안</Button></SheetTrigger>
      <SheetContent showCloseButton={false} className="gap-0 overflow-y-auto data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="flex-row items-start gap-2 border-b bg-card">
          <SheetClose asChild><Button type="button" variant="ghost" size="icon" aria-label="생각 공간으로 돌아가기"><ArrowLeft aria-hidden="true" /></Button></SheetClose>
          <div className="min-w-0 space-y-1">
            <SheetTitle>이전 AI 제안</SheetTitle>
            <SheetDescription>이 프로젝트에 남아 있는 제안과 저장 결과를 확인합니다.</SheetDescription>
          </div>
        </SheetHeader>
        <div className="p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5">
          <ThinkingPastProposals {...props} onRead={(id) => { setOpen(false); props.onRead(id); }} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
