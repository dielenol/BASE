"use client";

import { ArrowRight, BookOpen, ChevronRight, Network } from "lucide-react";
import { useState } from "react";

import { KnowledgeIcon } from "@/components/knowledge-icon";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import type { ThinkingWorkspace } from "@/modules/thinking/types";

import { relationKinds, thoughtKinds } from "./thinking-ui";

type Thought = ThinkingWorkspace["thoughts"][number];

type BrowseProps = {
  workspace: ThinkingWorkspace;
  selectedId: string;
  onSelect: (id: string) => void;
};

export function ThoughtLabel({ thought }: { thought: Pick<Thought, "kind" | "decisionStatus" | "icon" | "iconAssetId"> }) {
  const { icon: Icon, label } = thoughtKinds[thought.kind];
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-muted-foreground">
      <span className="max-w-full wrap-anywhere">
        <KnowledgeIcon
          text={thought.icon}
          assetId={thought.iconAssetId}
          className="size-4 shrink-0"
          fallback={<Icon aria-hidden="true" className="size-4 shrink-0" />}
        />
      </span>
      <span>{label}</span>
      {thought.kind === "decision" && <span>· {thought.decisionStatus === "confirmed" ? "확정" : "미확정"}</span>}
    </span>
  );
}

function ThoughtNode({ thought, selected, onSelect }: { thought: Thought; selected: boolean; onSelect: () => void }) {
  return (
    <Button
      type="button"
      size="content"
      variant="outline"
      aria-pressed={selected}
      onClick={onSelect}
      className="min-h-12 w-full flex-col items-start justify-center gap-1 rounded-lg bg-card py-2.5 text-left aria-pressed:border-foreground/60 aria-pressed:bg-muted"
    >
      <ThoughtLabel thought={thought} />
      <span className="w-full wrap-anywhere font-medium leading-snug">{thought.title}</span>
    </Button>
  );
}

export function ThinkingExplorer({ workspace, selectedId, onSelect, onRead }: BrowseProps & { onRead: (id: string) => void }) {
  const { thoughts, relations } = workspace;
  const byId = new Map(thoughts.map((thought) => [thought.id, thought]));
  const defaultAnchor = relations.find((relation) => byId.has(relation.fromThoughtId))?.fromThoughtId ?? thoughts[0]?.id;
  const [anchorId, setAnchorId] = useState(defaultAnchor);
  const anchor = byId.get(anchorId ?? "") ?? byId.get(defaultAnchor ?? "");
  const selected = byId.get(selectedId) ?? anchor;
  if (!anchor || !selected) return null;

  const neighbors = relations.flatMap((relation) => {
    const fromAnchor = relation.fromThoughtId === anchor.id;
    if (!fromAnchor && relation.toThoughtId !== anchor.id) return [];
    const other = byId.get(fromAnchor ? relation.toThoughtId : relation.fromThoughtId);
    return other ? [{ relation, thought: other, fromAnchor }] : [];
  });
  const isNeighbor = selected.id === anchor.id || neighbors.some(({ thought }) => thought.id === selected.id);
  const preview = isNeighbor ? selected : anchor;

  function changeAnchor(id: string) {
    setAnchorId(id);
    onSelect(id);
  }

  return (
    <div className="grid min-w-0 items-start gap-3 @[40rem]/thinking:grid-cols-[minmax(0,1.9fr)_minmax(13.25rem,1fr)]">
      <section aria-label="생각의 관계" className="min-w-0 rounded-xl border bg-card p-3.5 sm:p-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 border-b pb-3">
          <div className="min-w-0">
            <h2 className="font-heading text-sm font-semibold">생각의 관계</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">생각 {thoughts.length}개 · 관계 {relations.length}개</p>
          </div>
          {thoughts.length > 1 && (
            <div className="w-full min-w-0 sm:w-48">
              <SearchableSelect
                value={anchor.id}
                onValueChange={changeAnchor}
                ariaLabel="탐색의 중심 생각"
                searchPlaceholder="중심 생각 찾기"
                options={thoughts.map((thought) => ({ value: thought.id, label: thought.title, description: thoughtKinds[thought.kind].label }))}
              />
            </div>
          )}
        </div>
        <div className={cn("grid items-center pt-10", neighbors.length > 0 ? "gap-10 @[40rem]/thinking:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] @[40rem]/thinking:gap-12" : "gap-3")}>
          <div data-thinking-anchor className="relative min-w-0">
            <span className="absolute bottom-full mb-2 text-xs font-medium text-muted-foreground">중심 생각</span>
            <ThoughtNode thought={anchor} selected={preview.id === anchor.id} onSelect={() => onSelect(anchor.id)} />
            {neighbors.length > 0 && (
              <span
                aria-hidden="true"
                data-thinking-root-connector
                className="pointer-events-none absolute top-full left-3 h-10 w-[1.5px] bg-muted-foreground/50 @[40rem]/thinking:top-1/2 @[40rem]/thinking:left-full @[40rem]/thinking:h-[1.5px] @[40rem]/thinking:w-6 @[40rem]/thinking:-translate-y-1/2"
              />
            )}
          </div>
          {neighbors.length > 0 ? (
            <ul aria-label="중심 생각에 연결된 생각" className="ml-3 grid min-w-0 gap-10 pl-6 @[40rem]/thinking:ml-0 @[40rem]/thinking:pl-0">
              {neighbors.map(({ relation, thought, fromAnchor }, index) => (
                <li key={relation.id} data-thinking-branch className="relative min-w-0">
                  <span
                    aria-hidden="true"
                    data-thinking-branch-stem
                    className={cn(
                      "pointer-events-none absolute top-0 -bottom-10 -left-6 w-[1.5px] bg-muted-foreground/50",
                      index === 0 && "@[40rem]/thinking:top-1/2",
                      index === neighbors.length - 1 && "bottom-1/2",
                    )}
                  />
                  <svg
                    aria-hidden="true"
                    data-thinking-branch-arrow
                    data-direction={fromAnchor ? "outgoing" : "incoming"}
                    viewBox="0 0 24 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute top-1/2 -left-6 h-2.5 w-6 -translate-y-1/2 text-muted-foreground/50"
                  >
                    <path d="M0 5H24" />
                    <path d={fromAnchor ? "m19 1 4 4-4 4" : "m5 1-4 4 4 4"} />
                  </svg>
                  <span className="absolute bottom-full mb-2 text-xs text-muted-foreground">
                    <span className="sr-only">{fromAnchor ? "중심에서 이 생각으로 " : "이 생각에서 중심으로 "}</span>
                    {relationKinds[relation.kind]}
                  </span>
                  <ThoughtNode thought={thought} selected={preview.id === thought.id} onSelect={() => onSelect(thought.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-start gap-2 rounded-lg bg-muted/55 p-3 text-sm leading-relaxed text-muted-foreground">
              <Network aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              아직 이 생각에 연결된 관계가 없습니다.
            </p>
          )}
        </div>
      </section>
      <section aria-label="선택한 생각" className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
        <div aria-live="polite" className="space-y-2">
          <ThoughtLabel thought={preview} />
          <h2 className="wrap-anywhere font-heading text-base leading-snug font-semibold">{preview.title}</h2>
          <p className="line-clamp-4 wrap-anywhere text-sm leading-relaxed text-muted-foreground">
            {preview.summary || "원문을 열어 생각의 내용을 읽을 수 있습니다."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="content" className="min-h-10 min-w-max flex-auto shrink-0 whitespace-nowrap" onClick={() => onRead(preview.id)}>
            <BookOpen aria-hidden="true" />원문 열기<ArrowRight aria-hidden="true" className="ml-auto" />
          </Button>
          {preview.id !== anchor.id && (
            <Button type="button" variant="ghost" size="content" className="min-w-max shrink-0 whitespace-nowrap text-muted-foreground" onClick={() => changeAnchor(preview.id)}>이 생각 주변 보기</Button>
          )}
        </div>
      </section>
    </div>
  );
}

export function ThinkingIndex({ workspace, selectedId, onSelect, className }: BrowseProps & { className?: string }) {
  return (
    <section aria-label="생각 목록" className={cn("min-w-0 space-y-2 p-2.5", className)}>
      <h2 className="flex items-baseline gap-2 px-2 py-1.5 text-sm font-semibold">
        모든 생각 <span className="text-xs font-normal text-muted-foreground">{workspace.thoughts.length}</span>
      </h2>
      <ul className="space-y-1">
        {workspace.thoughts.map((thought) => (
          <li key={thought.id}>
            <Button
              type="button"
              size="content"
              variant="ghost"
              aria-pressed={thought.id === selectedId}
              onClick={() => onSelect(thought.id)}
              className="group/index-item flex min-h-14 w-full min-w-0 justify-between gap-2 border border-transparent px-2.5 text-left aria-pressed:border-border aria-pressed:bg-muted"
            >
              <span className="min-w-0 space-y-1">
                <ThoughtLabel thought={thought} />
                <span className="block wrap-anywhere leading-snug">{thought.title}</span>
              </span>
              <ChevronRight aria-hidden="true" className="text-muted-foreground @[40rem]/thinking:hidden" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
