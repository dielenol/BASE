"use client";

import { ChevronLeft, List, Network, NotebookPen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { ThinkingDetail as ThinkingDetailData, ThinkingWorkspace } from "@/modules/thinking/types";

import { ThinkingExplorer, ThinkingIndex } from "./thinking-browse";
import { ThinkingDetail } from "./thinking-detail";
import { ThinkingAddActions } from "./thinking-dialogs";
import { ThinkingPastProposalSheet } from "./thinking-past-proposals";
import { thinkingApi, useThinkingResource } from "./thinking-ui";
import { ThinkingWorkspacePageHeader } from "./thinking-workspace-page-header";

export function ThinkingWorkspaceView({ workspace, userId, timeZone, initialThoughtId }: {
  workspace: ThinkingWorkspace;
  userId: string;
  timeZone: string;
  initialThoughtId?: string;
}) {
  const router = useRouter();
  const [view, setView] = useState(initialThoughtId ? "list" : "explore");
  const [selectedId, setSelectedId] = useState(initialThoughtId ?? "");
  const [awaitingId, setAwaitingId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(!!initialThoughtId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const focusDetail = useRef(false);
  const focusIndex = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const visible: ThinkingWorkspace = removedIds.length ? {
    ...workspace,
    thoughts: workspace.thoughts.filter((thought) => !removedIds.includes(thought.id)),
    relations: workspace.relations.filter((relation) => !removedIds.includes(relation.fromThoughtId) && !removedIds.includes(relation.toThoughtId)),
  } : workspace;
  if (awaitingId && visible.thoughts.some((thought) => thought.id === awaitingId)) setAwaitingId(null);
  const activeId = awaitingId === selectedId || visible.thoughts.some((thought) => thought.id === selectedId)
    ? selectedId : visible.thoughts[0]?.id ?? "";
  const api = thinkingApi(workspace.project.id);
  const detail = useThinkingResource<ThinkingDetailData>(activeId && view === "list" ? `${api}/thoughts/${activeId}` : null);
  const hasThoughts = !!visible.thoughts.length || !!activeId;
  const detailId = detail.data?.thought.id;
  if (editingId && detailId === editingId && detail.data?.document.deletedAt) setEditingId(null);

  useEffect(() => {
    if (view !== "list" || !detailId || !mobileDetail || !focusDetail.current) return;
    focusDetail.current = false;
    container.current?.querySelector<HTMLElement>("[data-thought-heading]")?.focus();
  }, [detailId, mobileDetail, view]);

  useEffect(() => {
    if (view !== "list" || mobileDetail || !focusIndex.current) return;
    focusIndex.current = false;
    const root = container.current;
    const button = root?.querySelector<HTMLElement>('[aria-label="생각 목록"] button[aria-pressed="true"]');
    (button ?? root?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus();
  }, [mobileDetail, view]);

  function changeView(value: string) {
    setView(value);
    setMobileDetail(false);
    setEditingId(null);
  }

  function read(id: string, edit = false) {
    if (!edit && id === editingId) return;
    focusDetail.current = true;
    if (activeId === id && detailId === id && mobileDetail && !edit) {
      container.current?.querySelector<HTMLElement>("[data-thought-heading]")?.focus();
      focusDetail.current = false;
    }
    setSelectedId(id);
    setAwaitingId(visible.thoughts.some((thought) => thought.id === id) ? null : id);
    setView("list");
    setMobileDetail(true);
    setEditingId(edit ? id : null);
  }

  function closeDetail() {
    focusIndex.current = true;
    setMobileDetail(false);
    setEditingId(null);
  }

  function add(id: string, edit: boolean) {
    setRemovedIds((ids) => ids.filter((oldId) => oldId !== id));
    read(id, edit);
    router.refresh();
  }

  function refresh(refreshDetail = true) {
    if (refreshDetail) detail.refresh();
    router.refresh();
  }

  function remove() {
    setRemovedIds((ids) => [...ids, activeId]);
    setAwaitingId(null);
    setSelectedId(visible.thoughts.find((thought) => thought.id !== activeId)?.id ?? "");
    closeDetail();
    refresh(false);
  }

  return (
    <div ref={container} className="@container/thinking mx-auto max-w-[74rem] min-w-0">
      <div className={cn(mobileDetail && "hidden @[40rem]/thinking:block")}><ThinkingWorkspacePageHeader project={workspace.project} /></div>
      <Tabs value={view} onValueChange={changeView} className="min-w-0 gap-3">
        <div className={cn("flex min-w-0 flex-wrap items-center justify-between gap-2.5", mobileDetail && "hidden @[40rem]/thinking:flex")}>
          {hasThoughts && <TabsList aria-label="생각 공간 보기" className="group-data-horizontal/tabs:h-auto">
            <TabsTrigger value="explore" className="min-h-9 px-2.5"><Network aria-hidden="true" />탐색</TabsTrigger>
            <TabsTrigger value="list" className="min-h-9 px-2.5"><List aria-hidden="true" />목록</TabsTrigger>
          </TabsList>}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ThinkingPastProposalSheet api={api} userId={userId} timeZone={timeZone} onApplied={() => refresh()} onRead={read} />
            <ThinkingAddActions api={api} onAdd={add} />
          </div>
        </div>
        {!hasThoughts ? (
          <div className="grid min-h-52 content-center justify-items-center gap-2 rounded-xl border bg-card p-6 text-center">
            <span className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground"><NotebookPen aria-hidden="true" className="size-5" /></span>
            <h2 className="font-heading text-base font-semibold">아직 연결된 생각이 없습니다</h2>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">새 생각을 적거나, 지식에 남긴 원문을 이 프로젝트에 연결하세요.</p>
          </div>
        ) : (
          <>
            <TabsContent value="explore" className="min-w-0">
              <ThinkingExplorer workspace={visible} selectedId={activeId} onSelect={setSelectedId} onRead={read} />
            </TabsContent>
            <TabsContent value="list" className="min-w-0">
              <div className="grid min-w-0 rounded-xl border bg-card @[40rem]/thinking:grid-cols-[minmax(12rem,1fr)_minmax(0,2.5fr)]">
                <ThinkingIndex workspace={visible} selectedId={activeId} onSelect={read} className={cn("@[40rem]/thinking:border-r", mobileDetail && "hidden @[40rem]/thinking:block")} />
                <div className={cn("min-w-0", !mobileDetail && "hidden @[40rem]/thinking:block")}>
                  {detail.data ? (
                    <ThinkingDetail
                      key={detail.data.thought.id}
                      api={api}
                      workspace={visible}
                      detail={detail.data}
                      userId={userId}
                      timeZone={timeZone}
                      editing={editingId === detail.data.thought.id}
                      refreshing={detail.loading}
                      onEditing={(editing) => setEditingId(editing ? detailId ?? null : null)}
                      onClose={closeDetail}
                      onSelect={read}
                      onChanged={refresh}
                      onRemoved={remove}
                    />
                  ) : (
                    <div className="space-y-3 p-4 sm:p-5" aria-live="polite">
                      <Button type="button" size="content" variant="ghost" className="px-1 text-muted-foreground @[40rem]/thinking:hidden" onClick={closeDetail}><ChevronLeft aria-hidden="true" />생각 목록</Button>
                      {detail.error ? (
                        <>
                          <p role="alert" className="wrap-anywhere text-sm text-destructive">{detail.error}</p>
                          <Button type="button" size="content" variant="outline" onClick={detail.refresh}>원문 다시 불러오기</Button>
                        </>
                      ) : (
                        <div aria-label="원문 불러오는 중" className="space-y-3 py-2"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
