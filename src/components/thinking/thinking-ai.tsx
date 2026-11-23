"use client";

import { ArrowLeft, ArrowRight, FileText, LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { ConversationAgent } from "@/components/agent/conversation-agent";
import { useAgentConversation } from "@/components/agent/use-agent-conversation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { THINKING_CONTEXT_MAX_CHARS } from "@/modules/thinking/schemas";
import { thinkingDocumentText } from "@/modules/thinking/text";
import type { ThinkingContext, ThinkingContextSelection, ThinkingDetail } from "@/modules/thinking/types";

import { ThinkingPastProposals } from "./thinking-past-proposals";
import { ThinkingProposalReview } from "./thinking-proposal";
import { contextLabels } from "./thinking-ui";

type ContextMode = ThinkingContextSelection["mode"];
type Preview = { key: string; context: ThinkingContext | null; error: string | null; stale?: boolean };

export function ThinkingAi({ api, detail, projectId, userId, timeZone, disabled, onApplied, onRead }: {
  api: string;
  detail: ThinkingDetail;
  projectId: string;
  userId: string;
  timeZone: string;
  disabled: boolean;
  onApplied: () => void;
  onRead: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [aiTab, setAiTab] = useState("conversation");
  const [mode, setMode] = useState<ContextMode>(() => detail.thought.summary ? "summary" : "full");
  const [excerptIndex, setExcerptIndex] = useState("0");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [retry, setRetry] = useState(0);
  const excerptId = useId();
  const summary = detail.thought.summary;
  const fullText = detail.fullText;
  const paragraphs = useMemo(() => detail.document.body.blocks.map((block, index) => ({
    index: String(index),
    text: thinkingDocumentText({ version: 1, blocks: [block] }).trim(),
  })).filter(({ text }) => text && fullText.includes(text)), [detail.document.body, fullText]);
  const paragraph = paragraphs.find(({ index }) => index === excerptIndex) ?? paragraphs[0];
  const localText = mode === "summary" ? summary : mode === "excerpt" ? paragraph?.text ?? "" : fullText;
  const enoughContent = !!localText.trim() && localText.length <= THINKING_CONTEXT_MAX_CHARS;
  const { id, revision } = detail.thought;
  const selection = useMemo<ThinkingContextSelection[]>(() => [{
    thoughtId: id,
    revision,
    mode,
    ...(mode === "excerpt" && paragraph ? { excerpt: paragraph.text } : {}),
  }], [id, revision, mode, paragraph]);
  const payload = enoughContent ? JSON.stringify({ selection }) : null;
  const key = payload ? `${retry}:${payload}` : "";
  const current = preview?.key === key ? preview : null;
  const validated = !!current?.context && !disabled;
  const controller = useAgentConversation(open, userId, { thinkingProjectId: projectId, thinkingSelection: validated ? selection : null });
  const savedAt = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(detail.document.updatedAt));

  useEffect(() => {
    if (!open || disabled || !payload) return;
    const abort = new AbortController();
    void requestJson<{ context: ThinkingContext }>(`${api}/context`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      signal: abort.signal,
    }, "AI 맥락을 확인하지 못했습니다.").then(({ context }) => {
      if (!abort.signal.aborted) setPreview({ key, context, error: null });
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setPreview({
        key, context: null, error: getClientRequestMessage(error),
        stale: error instanceof ClientRequestError && error.code === "THINKING_CONTEXT_STALE",
      });
    });
    return () => abort.abort();
  }, [api, disabled, key, open, payload]);

  const previewControls = (
    <div className="min-w-0 space-y-2 rounded-lg border bg-background p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="text-xs font-semibold">사용할 맥락</h3>
        <Badge variant="outline">{contextLabels[mode]}</Badge>
      </div>
      <p className="wrap-anywhere text-xs text-muted-foreground">{detail.thought.title}</p>
      <p className="text-xs text-muted-foreground">원문 저장 시각 · <time dateTime={detail.document.updatedAt}>{savedAt}</time></p>
      {current?.context ? (
        <>
          <p className="wrap-anywhere text-xs text-muted-foreground">현재 프로젝트 · {current.context.projectName}</p>
          {current.context.sources.map((source) => (
            <p key={source.thoughtId} aria-label="실제로 AI에 전달되는 원문 텍스트" className="max-h-24 overflow-y-auto rounded-md bg-muted/60 px-2 py-1.5 wrap-anywhere whitespace-pre-wrap text-xs leading-relaxed">{source.text}</p>
          ))}
        </>
      ) : current?.error ? (
        <>
          <p role="alert" className="wrap-anywhere text-xs text-destructive">{current.error}</p>
          <Button size="content" type="button" variant="outline" className="text-xs" onClick={() => {
            if (current.stale) onApplied();
            setRetry((value) => value + 1);
          }}>{current.stale ? "최신 원문 불러오기" : "맥락 다시 확인"}</Button>
        </>
      ) : (
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          {enoughContent ? <><LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />서버에서 맥락 확인 중…</> : "원문 화면에서 보낼 범위를 선택해주세요."}
        </p>
      )}
    </div>
  );

  return (
    <section aria-label="AI에 보낼 내용" className="min-w-0 space-y-3 rounded-xl bg-muted/70 p-3.5 sm:p-4">
      <h3 className="flex items-center gap-2 font-heading text-sm font-semibold"><Sparkles aria-hidden="true" className="size-4" />AI에 보낼 내용</h3>
      <Tabs value={mode} onValueChange={(value) => setMode(value as ContextMode)} className="min-w-0 gap-2">
        <TabsList aria-label="AI 맥락 범위" className="group-data-horizontal/tabs:h-auto max-w-full justify-start gap-0.5 bg-background">
          {(Object.keys(contextLabels) as ContextMode[]).map((item) => (
            <TabsTrigger key={item} value={item} className="min-h-9 flex-none px-2 text-xs data-active:bg-muted data-active:shadow-none" disabled={item === "summary" ? !summary : item === "excerpt" ? !paragraphs.length : !fullText.trim()}>{contextLabels[item]}</TabsTrigger>
          ))}
        </TabsList>
        {(Object.keys(contextLabels) as ContextMode[]).map((item) => (
          <TabsContent key={item} value={item} className="min-w-0 space-y-2">
            {item === "excerpt" && (
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor={excerptId} className="text-xs">원문 단락</Label>
                <SearchableSelect
                  id={excerptId}
                  value={paragraph?.index ?? ""}
                  onValueChange={setExcerptIndex}
                  options={paragraphs.map(({ index, text }) => ({
                    value: index,
                    label: `${Number(index) + 1}번째 단락 · ${text.slice(0, 80)}`,
                  }))}
                />
              </div>
            )}
            {localText.length > THINKING_CONTEXT_MAX_CHARS ? (
              <p role="status" className="text-sm leading-relaxed text-muted-foreground">선택한 맥락이 너무 깁니다. 요약이나 더 짧은 단락을 선택해주세요.</p>
            ) : localText.trim() ? (
              <p className="max-h-36 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{localText}</p>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">전달할 텍스트가 없습니다. 원문을 작성하거나 다른 범위를 선택해주세요.</p>
            )}
          </TabsContent>
        ))}
      </Tabs>
      <Sheet open={open} onOpenChange={(next) => {
        if (next) { setRetry((value) => value + 1); setAiTab("conversation"); }
        setOpen(next);
      }}>
        <SheetTrigger asChild>
          <Button type="button" size="content" className="min-h-11 w-full sm:w-fit" disabled={disabled || !enoughContent}><Sparkles aria-hidden="true" />BASE AI와 생각하기<ArrowRight aria-hidden="true" /></Button>
        </SheetTrigger>
        <SheetContent
          showCloseButton={false}
          className="gap-0 overflow-y-auto data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        >
          <SheetHeader className="shrink-0 border-b bg-card p-3.5 sm:px-5">
            <div className="flex min-w-0 items-start gap-2.5">
              <SheetClose asChild><Button type="button" variant="ghost" size="icon" aria-label="원문으로 돌아가기"><ArrowLeft aria-hidden="true" /></Button></SheetClose>
              <div className="min-w-0 space-y-1">
                <SheetTitle className="flex flex-wrap items-center gap-1.5 font-semibold">BASE AI와 생각하기</SheetTitle>
                <SheetDescription className="flex items-start gap-1.5 wrap-anywhere text-xs">
                  <FileText aria-hidden="true" className="size-3.5 shrink-0" />{detail.thought.title}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <Tabs value={aiTab} onValueChange={setAiTab} className="min-h-0 min-w-0 flex-1 gap-2 p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5">
            <TabsList aria-label="BASE AI 화면" className="group-data-horizontal/tabs:h-auto">
              <TabsTrigger value="conversation" className="min-h-9 px-2.5">대화</TabsTrigger>
              <TabsTrigger value="proposals" className="min-h-9 px-2.5">이전 제안</TabsTrigger>
            </TabsList>
            <TabsContent value="conversation" className="flex min-h-[28rem] min-w-0 flex-col">
              <ConversationAgent
                controller={controller}
                layout="panel"
                composerExtra={previewControls}
                sendDisabled={!validated}
                renderRunExtra={(run) => run.result?.thinkingProposalId ? (
                  <ThinkingProposalReview
                    key={run.result.thinkingProposalId}
                    api={api}
                    proposalId={run.result.thinkingProposalId}
                    userId={userId}
                    onApplied={onApplied}
                    onRead={(thoughtId) => { setOpen(false); onRead(thoughtId); }}
                  />
                ) : null}
              />
            </TabsContent>
            <TabsContent value="proposals" className="min-w-0 pb-3">
              <ThinkingPastProposals api={api} userId={userId} timeZone={timeZone} onApplied={onApplied} onRead={(thoughtId) => { setOpen(false); onRead(thoughtId); }} />
            </TabsContent>
          </Tabs>
        </SheetContent>
      </Sheet>
    </section>
  );
}
