"use client";

import { ChevronLeft, CircleCheck, Link2, LoaderCircle, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { KnowledgeEditorLoader } from "@/components/knowledge-editor-loader";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ThinkingDetail as ThinkingDetailData, ThinkingWorkspace } from "@/modules/thinking/types";

import { ThinkingAi } from "./thinking-ai";
import { ThoughtLabel } from "./thinking-browse";
import { ThinkingConnections, type ThinkingMutation } from "./thinking-connections";
import { ThinkingHistory } from "./thinking-history";
import { jsonRequest, thinkingDate, thinkingPath } from "./thinking-ui";
import { ThoughtBodyLoader } from "./thought-body-loader";

type ConfirmAction = { type: "unlink" | "trash" | "confirm" | "withdraw" } | { type: "relation"; id: string };
const confirmations = {
  unlink: { title: "이 프로젝트에서 연결을 해제할까요?", detail: "이 프로젝트에서만 연결을 해제합니다. 원문과 다른 프로젝트의 연결은 유지됩니다.", label: "연결 해제" },
  trash: { title: "생각 원본을 휴지통으로 옮길까요?", detail: "지식 원문과 하위 문서가 휴지통으로 이동하며, 이 원문은 모든 프로젝트의 생각 공간에서 숨겨집니다.", label: "휴지통으로 이동" },
  confirm: { title: "이 원문을 사용자 결정으로 확정할까요?", detail: "현재 원문의 내용과 근거를 결정 이력에 남깁니다.", label: "결정 확정" },
  withdraw: { title: "확정한 결정을 철회할까요?", detail: "현재 결정이 미확정 상태로 바뀌며, 기존 결정과 철회 이력이 남습니다.", label: "결정 철회" },
  relation: { title: "생각 사이의 관계를 해제할까요?", detail: "두 생각의 연결만 해제합니다. 각각의 원문은 유지됩니다.", label: "관계 해제" },
} as const;

export function ThinkingDetail({ api, workspace, detail, userId, timeZone, editing: editingRequested, refreshing, onEditing, onClose, onSelect, onChanged, onRemoved }: {
  api: string;
  workspace: ThinkingWorkspace;
  detail: ThinkingDetailData;
  userId: string;
  timeZone: string;
  editing: boolean;
  refreshing: boolean;
  onEditing: (editing: boolean) => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onChanged: (refreshDetail?: boolean) => void;
  onRemoved: () => void;
}) {
  const headingId = useId();
  const [tab, setTab] = useState("original");
  const [action, setAction] = useState<ConfirmAction | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [savedDocument, setSavedDocument] = useState<ThinkingDetailData["document"]>();
  const activeMutation = useRef(false);
  const { thought, links } = detail;
  const readOnly = detail.document.deletedAt !== null;
  const editing = editingRequested && !readOnly;
  const document = !readOnly && savedDocument && savedDocument.updatedAt > detail.document.updatedAt ? savedDocument : detail.document;
  const detailPath = `${api}/thoughts/${thought.id}`;
  const busy = pending || refreshing;
  const shared = links.length > 1;
  const isConfirmed = thought.decisionStatus === "confirmed";
  if (readOnly && action) setAction(null);

  const mutate: ThinkingMutation = async (url, request, message, success) => {
    if (readOnly || activeMutation.current) return false;
    activeMutation.current = true;
    setPending(true);
    setError("");
    try {
      await requestJson(url, request);
      toast.success(message);
      success?.();
      return true;
    } catch (cause) {
      setError(getClientRequestMessage(cause));
      return false;
    } finally {
      activeMutation.current = false;
      setPending(false);
    }
  };

  function openConfirm(next: ConfirmAction) {
    setError("");
    setAction(next);
  }

  async function confirm() {
    if (!action) return;
    const removed = action.type === "unlink" || action.type === "trash";
    const updated = () => {
      setAction(null);
      if (removed) onRemoved();
      else onChanged(action.type !== "relation");
    };
    if (action.type === "unlink") {
      await mutate(`${api}/links`, jsonRequest("DELETE", { thoughtId: thought.id }), "프로젝트 연결을 해제했습니다.", updated);
    } else if (action.type === "trash") {
      await mutate(detailPath, jsonRequest("DELETE"), "생각 원본을 휴지통으로 옮겼습니다.", updated);
    } else if (action.type === "relation") {
      await mutate(`${api}/relations`, jsonRequest("DELETE", { relationId: action.id }), "관계를 해제했습니다.", updated);
    } else {
      await mutate(detailPath, jsonRequest("PATCH", {
        revision: thought.revision,
        decisionStatus: action.type === "confirm" ? "confirmed" : "unconfirmed",
      }), action.type === "confirm" ? "사용자 결정을 확정했습니다." : "결정을 철회했습니다.", updated);
    }
  }

  return (
    <article aria-labelledby={headingId} className="min-w-0 px-3.5 pt-2 pb-5 sm:px-5 sm:pt-4 sm:pb-6 @[53rem]/thinking:px-7">
      <Button type="button" variant="ghost" size="content" className="-ml-1 mb-2 px-1.5 text-muted-foreground @[40rem]/thinking:hidden" onClick={onClose}><ChevronLeft aria-hidden="true" />생각 목록</Button>
      <header className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <ThoughtLabel thought={{ ...thought, icon: document.icon, iconAssetId: document.iconAssetId }} />
          {shared && <Badge variant="outline"><Link2 aria-hidden="true" />공유 원본</Badge>}
        </div>
        <div className={editing ? "sr-only" : "flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1"}>
          <h2 id={headingId} tabIndex={-1} data-thought-heading className="min-w-0 flex-[1_1_10rem] wrap-anywhere font-heading text-xl leading-snug font-semibold tracking-tight sm:text-2xl">{document.title}</h2>
          {!editing && !readOnly && <Button type="button" variant="outline" size="content" className="min-h-9 py-1.5 text-xs" disabled={busy} onClick={() => { setTab("original"); onEditing(true); }}><Pencil aria-hidden="true" />원문 편집</Button>}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          <time dateTime={thought.createdAt}>{thinkingDate(thought.createdAt, timeZone)}</time> 기록
          {shared && ` · 프로젝트 ${links.length}곳에서 사용 중`}
          {editing && shared && " · 변경 내용은 연결된 프로젝트에서도 보입니다."}
        </p>
      </header>

      {readOnly && (
        <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/55 px-3 py-2">
          <p role="status" className="flex min-w-0 items-start gap-2 text-sm">
            <Trash2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>휴지통 보관 원문 · 읽기 전용</span>
          </p>
          <Button asChild variant="outline" size="content" className="text-xs">
            <Link href="/knowledge?trash=1" prefetch={false}>지식 휴지통 열기</Link>
          </Button>
        </div>
      )}
      <Tabs className="mt-4 min-w-0 gap-0" value={editing ? "original" : tab} onValueChange={setTab}>
        <TabsList variant="line" aria-label="생각 상세 보기" className="group-data-horizontal/tabs:h-auto w-full justify-start gap-2 border-b px-0 pb-1">
          <TabsTrigger value="original" className="min-h-10 flex-none px-2">원문</TabsTrigger>
          <TabsTrigger value="links" className="min-h-10 flex-none px-2" disabled={editing}>연결 <span className="text-xs font-normal">{links.length}</span></TabsTrigger>
          <TabsTrigger value="history" className="min-h-10 flex-none px-2" disabled={editing}>이력</TabsTrigger>
        </TabsList>
        <TabsContent value="original" className="min-w-0 space-y-5 pt-4">
          {editing ? (
            <KnowledgeEditorLoader
              key={document.id}
              document={document}
              customEmojis={detail.customEmojis}
              onDeletedHref={thinkingPath(workspace.project.id)}
              embedded
              onDocumentSaved={(updated) => setSavedDocument({ ...document, ...updated })}
              onEditingDone={() => { onEditing(false); onChanged(); }}
            />
          ) : (
            <>
              <ThoughtBodyLoader key={document.updatedAt} body={document.body} />
              {!readOnly && thought.kind === "decision" && (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3">
                  <div className="space-y-1">
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><CircleCheck aria-hidden="true" className="size-4" />사용자 결정</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">{isConfirmed ? "현재 원문이 결정으로 확정되었습니다." : thought.decisionNeedsReview ? "확정 후 원문이 바뀌었습니다. 다시 확인해주세요." : "원문을 검토한 뒤 직접 확정할 수 있습니다."}</p>
                  </div>
                  <Button type="button" variant="outline" size="content" disabled={busy} onClick={() => openConfirm({ type: isConfirmed ? "withdraw" : "confirm" })}>{isConfirmed ? "결정 철회" : "사용자 결정 확정"}</Button>
                </div>
              )}
              {!readOnly && <ThinkingAi api={api} detail={detail} projectId={workspace.project.id} userId={userId} timeZone={timeZone} disabled={busy} onApplied={() => onChanged()} onRead={onSelect} />}
              <ThinkingSummary key={thought.revision} summary={thought.summary} busy={busy} readOnly={readOnly} save={(summary) => mutate(detailPath, jsonRequest("PATCH", { revision: thought.revision, summary }), "요약을 저장했습니다.", () => onChanged())} />
            </>
          )}
        </TabsContent>
        <TabsContent value="links" className="min-w-0 space-y-4 pt-4">
          <ThinkingConnections api={api} detail={detail} workspace={workspace} busy={busy} error={error} onSelect={onSelect} onUnlink={() => openConfirm({ type: "unlink" })} onRemoveRelation={(id) => openConfirm({ type: "relation", id })} mutate={async (url, request, message, success) => mutate(url, request, message, () => { success?.(); onChanged(); })} />
          {!readOnly && !document.isHome && (
            <div className="flex justify-end border-t pt-3">
              <Button type="button" size="content" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={busy} onClick={() => openConfirm({ type: "trash" })}><Trash2 aria-hidden="true" />원본을 휴지통으로</Button>
            </div>
          )}
        </TabsContent>
        <TabsContent value="history" className="min-w-0 pt-4"><ThinkingHistory detail={detail} timeZone={timeZone} /></TabsContent>
      </Tabs>

      {!readOnly && error && !action && <p className="mt-3 wrap-anywhere text-sm text-destructive" role="alert">{error}</p>}
      <AlertDialog open={Boolean(action)} onOpenChange={(open) => { if (!open && !pending) setAction(null); }}>
        {action && (
          <AlertDialogContent className="w-[calc(100%-2rem)]">
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmations[action.type].title}</AlertDialogTitle>
              <AlertDialogDescription>{confirmations[action.type].detail}</AlertDialogDescription>
            </AlertDialogHeader>
            {error && <p role="alert" className="wrap-anywhere text-sm text-destructive">{error}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
              <Button type="button" variant={action.type === "trash" ? "destructive" : "default"} disabled={pending} onClick={() => void confirm()}>
                {pending && <LoaderCircle aria-hidden="true" className="animate-spin" />}{confirmations[action.type].label}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </article>
  );
}

function ThinkingSummary({ summary, busy, readOnly, save }: { summary: string; busy: boolean; readOnly: boolean; save: (summary: string) => Promise<boolean> }) {
  const id = useId();
  const [editingRequested, setEditing] = useState(false);
  const editing = editingRequested && !readOnly;
  const [draft, setDraft] = useState(summary);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && await save(draft.trim())) setEditing(false);
  }
  return (
    <section className="min-w-0 border-t pt-3" aria-label="생각 요약">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">요약</h3>
        {!readOnly && !editing && <Button type="button" size="content" variant="ghost" className="min-h-9 py-1 text-xs" disabled={busy} onClick={() => setEditing(true)}>{summary ? "요약 편집" : "요약 작성"}</Button>}
      </div>
      {editing ? (
        <form className="mt-2 grid gap-2" onSubmit={(event) => void submit(event)}>
          <Label htmlFor={id} className="sr-only">AI 맥락에 사용할 요약</Label>
          <Textarea id={id} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} rows={3} placeholder="생각을 한두 문장으로 정리하세요." disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="content" variant="ghost" disabled={busy} onClick={() => { setDraft(summary); setEditing(false); }}>취소</Button>
            <Button type="submit" size="content" disabled={busy || draft.trim() === summary}>요약 저장</Button>
          </div>
        </form>
      ) : <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{summary || (readOnly ? "기록된 요약이 없습니다." : "아직 요약이 없습니다. AI에 보낼 때는 선택 단락이나 전체 원문을 사용할 수 있습니다.")}</p>}
    </section>
  );
}
