import { ChevronDown, Clock3, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { validateKnowledgeBody, type KnowledgePageBodyV1 } from "@/modules/knowledge/domain";
import { thinkingSourceSnapshotSchema } from "@/modules/thinking/schemas";
import type { ThinkingDetail } from "@/modules/thinking/types";

import { ThinkingSourceText } from "./thinking-source-text";
import { contextLabels, thinkingDate } from "./thinking-ui";
import { ThoughtBodyLoader } from "./thought-body-loader";

const eventLabels: Record<string, string> = {
  thought_created: "생각 원문 기록",
  project_linked: "프로젝트에 원문 연결",
  project_unlinked: "프로젝트에서 연결 해제",
  original_trashed: "원본을 휴지통으로 이동",
  metadata_updated: "생각 정보 변경",
  proposal_applied: "AI 제안을 별도 생각으로 저장",
  decision_confirmed: "사용자 결정 확정",
  decision_reopened: "사용자 결정 철회",
  decision_withdrawn: "사용자 결정 철회",
  relation_linked: "다른 생각과 관계 연결",
  relation_unlinked: "생각 사이의 관계 해제",
};

export function ThinkingHistory({ detail, timeZone }: { detail: ThinkingDetail; timeZone: string }) {
  const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone });
  return (
    <div className="space-y-6">
      <section aria-label="변경 이력" className="space-y-2">
        <h3 className="flex items-center gap-2 font-heading text-sm font-semibold"><Clock3 aria-hidden="true" className="size-4" />변경 이력</h3>
        {detail.events.length > 0 ? (
          <ol className="divide-y border-y">
            {detail.events.map((event) => (
              <li key={event.id} className="grid min-w-0 gap-1 py-3 text-sm">
                <p className="wrap-anywhere font-medium">{eventLabels[event.type] ?? "생각 공간 변경"}</p>
                <time dateTime={event.createdAt} className="text-xs text-muted-foreground">{timeFormat.format(new Date(event.createdAt))}</time>
                {typeof event.payload.title === "string" && <p className="wrap-anywhere text-xs text-muted-foreground">{event.payload.title}</p>}
                {event.type === "decision_confirmed" && (
                  <Collapsible className="mt-1 min-w-0 rounded-lg border bg-background">
                    <CollapsibleTrigger asChild>
                      <Button type="button" variant="ghost" size="content" className="min-h-10 w-full justify-between gap-2 text-left text-xs">확정 당시 기록 보기<ChevronDown aria-hidden="true" /></Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="min-w-0 border-t p-3">
                      <DecisionSnapshot payload={event.payload} />
                    </CollapsibleContent>
                  </Collapsible>
                )}
              </li>
            ))}
          </ol>
        ) : <p className="rounded-lg bg-muted/55 p-3 text-sm text-muted-foreground">아직 기록된 변경이 없습니다.</p>}
      </section>
      <section aria-label="AI 제안의 출처" className="space-y-2">
        <h3 className="font-heading text-sm font-semibold">AI 제안의 출처</h3>
        {detail.sources.length > 0 ? (
          <ul className="space-y-2">
            {detail.sources.map(({ id, createdAt, snapshot }) => (
              <li key={id} className="rounded-lg border bg-background">
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="content" className="min-h-11 w-full justify-start text-left">
                      <FileText aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block wrap-anywhere">{snapshot.title}</span>
                        <span className="block text-xs text-muted-foreground">{contextLabels[snapshot.mode]} · {thinkingDate(createdAt, timeZone)}</span>
                      </span>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t px-3 py-2.5">
                    <p className="mb-1 text-xs font-medium text-muted-foreground">AI에 전달된 당시 내용</p>
                    <p className="max-h-56 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">{snapshot.text}</p>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-lg bg-muted/55 p-3 text-sm text-muted-foreground">이 생각에는 아직 AI 제안 출처가 없습니다.</p>}
      </section>
    </div>
  );
}

function readBody(value: unknown): KnowledgePageBodyV1 | null {
  try {
    validateKnowledgeBody(value);
    return value;
  } catch {
    return null;
  }
}

function DecisionSnapshot({ payload }: { payload: Record<string, unknown> }) {
  const body = readBody(payload.body);
  const summary = typeof payload.summary === "string" ? payload.summary : "";
  const sources = Array.isArray(payload.sources) ? payload.sources.flatMap((entry) => {
    const parsed = thinkingSourceSnapshotSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  }) : [];
  return (
    <div className="min-w-0 space-y-4">
      <section aria-label="확정 당시 본문" className="space-y-2">
        <h4 className="text-xs font-semibold">확정 당시 본문</h4>
        {body ? <ThoughtBodyLoader body={body} /> : <p className="text-xs text-muted-foreground">기록된 본문을 읽을 수 없습니다.</p>}
      </section>
      {summary && (
        <section aria-label="확정 당시 요약" className="space-y-1">
          <h4 className="text-xs font-semibold">확정 당시 요약</h4>
          <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{summary}</p>
        </section>
      )}
      <section aria-label="확정 당시 근거" className="space-y-2">
        <h4 className="text-xs font-semibold">확정 당시 근거</h4>
        {sources.length ? sources.map((source, index) => (
          <ThinkingSourceText key={`${source.thoughtId}:${index}`} source={source} />
        )) : <p className="text-xs text-muted-foreground">기록된 AI 근거가 없습니다.</p>}
      </section>
    </div>
  );
}
