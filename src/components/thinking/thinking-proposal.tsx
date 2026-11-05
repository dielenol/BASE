"use client";

import { ArrowRight, ChevronDown, CircleCheck, Link2, LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ThinkingApplicationResult, ThinkingContext, ThinkingProposal } from "@/modules/thinking/types";

import { ThinkingSourceText } from "./thinking-source-text";
import { jsonRequest, relationKinds, thoughtKinds, useThinkingResource } from "./thinking-ui";

type ApplicationRequest = { requestId: string; thoughtKeys: string[]; relationKeys: string[] };

function ProposalContext({ context }: { context: ThinkingContext }) {
  return (
    <Collapsible className="rounded-lg border bg-background">
      <CollapsibleTrigger asChild><Button type="button" size="content" variant="ghost" className="min-h-10 w-full justify-between text-xs">제안에 사용한 맥락<ChevronDown aria-hidden="true" /></Button></CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 space-y-2 border-t p-2.5 text-xs text-muted-foreground">
        <p className="wrap-anywhere">{context.projectName}</p>
        {context.sources.map((source) => <ThinkingSourceText key={source.thoughtId} source={source} />)}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ThinkingProposalReview({ api, proposalId, userId, onApplied, onRead, label }: {
  api: string;
  proposalId: string;
  userId: string;
  onApplied: () => void;
  onRead: (id: string) => void;
  label?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const endpoint = `${api}/proposals/${proposalId}`;
  const resource = useThinkingResource<{ proposal: ThinkingProposal }>(open ? endpoint : null);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 rounded-lg border bg-card">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" size="content" className="min-h-11 w-full justify-start px-3 text-left">
          <Sparkles aria-hidden="true" /><span className="min-w-0 flex-1">{label ?? "AI 제안 검토"}</span><ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t p-3">
        {resource.data ? (
          <ProposalChoices
            key={resource.data.proposal.id}
            proposal={resource.data.proposal}
            endpoint={endpoint}
            storageKey={`life-os:thinking-apply:v1:${userId}:${proposalId}`}
            onApplied={() => { onApplied(); resource.refresh(); }}
            onRead={onRead}
            onRecover={resource.refresh}
          />
        ) : resource.error ? (
          <>
            <p role="alert" className="wrap-anywhere text-sm text-destructive">{resource.error}</p>
            <Button type="button" variant="outline" size="content" onClick={resource.refresh}>제안 다시 불러오기</Button>
          </>
        ) : <p role="status" className="text-sm text-muted-foreground">제안을 불러오는 중…</p>}
      </CollapsibleContent>
    </Collapsible>
  );
}

function readRequest(key: string, proposal: ThinkingProposal): ApplicationRequest | null {
  try {
    const saved = sessionStorage.getItem(key);
    if (!saved || saved.length > 4_000) return null;
    const candidate = JSON.parse(saved) as ApplicationRequest;
    if (typeof candidate?.requestId !== "string" || !Array.isArray(candidate.thoughtKeys) || !Array.isArray(candidate.relationKeys)) return null;
    if (candidate.thoughtKeys.some((id) => !proposal.payload.thoughts.some((thought) => thought.key === id))) return null;
    if (candidate.relationKeys.some((id) => !proposal.payload.relations.some((relation) => relation.key === id))) return null;
    return candidate;
  } catch {
    return null;
  }
}

function rememberRequest(key: string, value: ApplicationRequest | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    // The request also stays in component state while this review remains open.
  }
}

function ProposalChoices({ proposal, endpoint, storageKey, onApplied, onRead, onRecover }: {
  proposal: ThinkingProposal;
  endpoint: string;
  storageKey: string;
  onApplied: () => void;
  onRead: (id: string) => void;
  onRecover: () => void;
}) {
  const { thoughts, relations } = proposal.payload;
  const [intent, setIntent] = useState(() => readRequest(storageKey, proposal));
  const [thoughtKeys, setThoughtKeys] = useState(() => intent?.thoughtKeys ?? thoughts.map(({ key }) => key));
  const [relationKeys, setRelationKeys] = useState(() => intent?.relationKeys ?? relations.map(({ key }) => key));
  const [localResult, setLocalResult] = useState<ThinkingApplicationResult | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const applying = useRef(false);
  const reportedApplication = useRef(false);
  const id = useId();
  const result = proposal.application ?? localResult;
  useEffect(() => {
    if (!proposal.application || !intent || reportedApplication.current) return;
    reportedApplication.current = true;
    rememberRequest(storageKey, null);
    onApplied();
  }, [proposal.application, intent, storageKey, onApplied]);
  const sourceIds = new Set(proposal.context.sources.map((source) => source.thoughtId));
  const titleById = new Map([
    ...proposal.context.sources.map((source) => [source.thoughtId, source.title] as const),
    ...thoughts.map((thought) => [thought.key, thought.title] as const),
  ]);
  function available(relation: (typeof relations)[number], selected: string[]) {
    return [relation.from, relation.to].every((endpoint) => sourceIds.has(endpoint) || selected.includes(endpoint));
  }

  function selectThought(key: string, checked: boolean) {
    const selected = checked ? [...thoughtKeys, key] : thoughtKeys.filter((entry) => entry !== key);
    setThoughtKeys(selected);
    setRelationKeys(relationKeys.filter((entry) => {
      const relation = relations.find(({ key }) => key === entry);
      return relation && available(relation, selected);
    }));
  }

  async function apply() {
    if (applying.current || result || (!thoughtKeys.length && !relationKeys.length)) return;
    applying.current = true;
    setPending(true);
    setError("");
    const request = intent ?? {
      requestId: crypto.randomUUID(),
      thoughtKeys: [...thoughtKeys].sort(),
      relationKeys: [...relationKeys].sort(),
    };
    setIntent(request);
    rememberRequest(storageKey, request);
    try {
      const { result: saved } = await requestJson<{ result: ThinkingApplicationResult }>(
        `${endpoint}/apply`, jsonRequest("POST", request), "제안을 저장하지 못했습니다.",
      );
      setLocalResult(saved);
      reportedApplication.current = true;
      rememberRequest(storageKey, null);
      onApplied();
    } catch (cause) {
      setError(getClientRequestMessage(cause));
      if (cause instanceof ClientRequestError && cause.status && cause.status >= 400 && cause.status < 500 && cause.code !== "THINKING_ALREADY_APPLIED") {
        rememberRequest(storageKey, null);
        setIntent(null);
      }
      onRecover();
    } finally {
      applying.current = false;
      setPending(false);
    }
  }

  if (result) {
    const savedThoughts = thoughts.filter(({ key }) => Object.hasOwn(result.thoughtMap, key));
    return (
      <section className="min-w-0 space-y-2" aria-label="제안 저장 결과">
        <p className="flex items-start gap-1.5 text-sm font-semibold" role="status">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          생각 {result.thoughtIds.length}개 · 관계 {result.relationIds.length}개 저장됨
        </p>
        {savedThoughts.some(({ kind }) => kind === "decision") && (
          <p className="text-xs leading-relaxed text-muted-foreground">결정은 저장한 생각을 열어 검토한 뒤 직접 확정할 수 있습니다.</p>
        )}
        <ProposalContext context={proposal.context} />
        {savedThoughts.map(({ key, title, kind }) => (
          <Button key={key} type="button" size="content" variant="outline" className="min-h-10 w-full justify-between gap-2 text-left" onClick={() => onRead(result.thoughtMap[key])}>
            <span className="wrap-anywhere">{title}{kind === "decision" && <span className="block text-xs text-muted-foreground">미확정 결정 보기</span>}</span><ArrowRight aria-hidden="true" />
          </Button>
        ))}
      </section>
    );
  }

  const count = thoughtKeys.length + relationKeys.length;
  const selectionLocked = pending || !!intent;
  return (
    <section aria-label="저장할 AI 제안" className="min-w-0 space-y-3">
      <p className="text-xs leading-relaxed text-muted-foreground">선택한 생각과 관계를 함께 저장합니다. 결정은 원문을 검토한 뒤 직접 확정합니다.</p>
      <ProposalContext context={proposal.context} />
      <ul className="divide-y rounded-lg border">
        {thoughts.map(({ key, title, kind, content }) => (
          <li key={key} className="grid min-w-0 grid-cols-[1.125rem_minmax(0,1fr)] gap-2 px-3 py-2.5">
            <Checkbox
              id={`${id}-thought-${key}`}
              className="mt-1"
              checked={thoughtKeys.includes(key)}
              disabled={selectionLocked}
              onCheckedChange={(checked) => selectThought(key, checked === true)}
            />
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-thought-${key}`} className="grid min-w-0 cursor-pointer gap-1">
                <Badge variant="secondary">생각 추가 · {thoughtKinds[kind].label}</Badge>
                <span className="wrap-anywhere text-sm leading-snug font-semibold">{title}</span>
              </Label>
              <p className="max-h-36 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{content}</p>
            </div>
          </li>
        ))}
        {relations.map((relation) => {
          const selectable = available(relation, thoughtKeys);
          return (
            <li key={relation.key} className="grid min-w-0 grid-cols-[1.125rem_minmax(0,1fr)] gap-2 px-3 py-2.5">
              <Checkbox
                id={`${id}-relation-${relation.key}`}
                className="mt-1"
                checked={relationKeys.includes(relation.key)}
                disabled={selectionLocked || !selectable}
                onCheckedChange={(checked) => setRelationKeys((keys) => checked ? [...keys, relation.key] : keys.filter((key) => key !== relation.key))}
              />
              <Label htmlFor={`${id}-relation-${relation.key}`} className="grid min-w-0 cursor-pointer gap-1">
                <Badge variant="outline"><Link2 aria-hidden="true" />관계 추가 · {relationKinds[relation.kind]}</Badge>
                <span className="flex min-w-0 flex-wrap items-center gap-1 wrap-anywhere text-sm leading-snug">
                  <span className="min-w-0 wrap-anywhere">{titleById.get(relation.from) ?? "기존 생각"}</span>
                  <ArrowRight aria-label="에서 다음 생각으로" className="size-3.5 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{titleById.get(relation.to) ?? "기존 생각"}</span>
                </span>
                {!selectable && <span className="text-xs text-muted-foreground">먼저 관계에 포함되는 생각을 선택해주세요.</span>}
              </Label>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="wrap-anywhere text-xs text-destructive">{error}</p>}
      {intent && !pending && <p className="text-xs leading-relaxed text-muted-foreground">저장 결과가 아직 확인되지 않았습니다. 같은 선택으로 다시 확인할 수 있습니다.</p>}
      <Button type="button" size="content" className="min-h-11 w-full" disabled={pending || count === 0} onClick={() => void apply()}>
        {pending && <LoaderCircle aria-hidden="true" className="animate-spin" />}
        {pending ? "제안 저장 중…" : intent ? "같은 선택으로 저장 다시 확인" : count ? `선택한 제안 ${count}개 저장` : "선택한 제안 저장"}
      </Button>
    </section>
  );
}
