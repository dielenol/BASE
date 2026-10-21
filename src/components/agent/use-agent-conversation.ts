"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { AgentRunDto } from "@/modules/agent-runs/repository";

type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
type Detail = { conversation: Conversation; runs: AgentRunDto[] };
const post = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const isActive = (run: AgentRunDto) => run.status === "queued" || run.status === "running";
const subscribeVisibility = (notify: () => void) => {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
};
const getVisibility = () => document.visibilityState === "visible";
const getServerVisibility = () => false;

function publicWarnings(cause: unknown) {
  if (!(cause instanceof ClientRequestError) || !cause.payload || typeof cause.payload !== "object") return [];
  const warnings = (cause.payload as { details?: { warnings?: unknown } }).details?.warnings;
  return Array.isArray(warnings) ? warnings.filter((item): item is string => typeof item === "string").slice(0, 10).map((item) => item.slice(0, 500)) : [];
}

function mergeRun(previous: AgentRunDto | undefined, incoming: AgentRunDto) {
  return previous && !isActive(previous) && isActive(incoming) ? previous : incoming;
}

// A refresh that began before an accepted turn must not erase that turn or
// move a terminal answer back into a pending state.
function mergeDetail(current: Detail | null, incoming: Detail): Detail {
  if (current?.conversation.id !== incoming.conversation.id) return incoming;
  const runs = incoming.runs.map((run) => {
    const previous = current.runs.find((item) => item.id === run.id);
    return mergeRun(previous, run);
  });
  return { ...incoming, runs: [...runs, ...current.runs.filter((run) => !runs.some((item) => item.id === run.id))] };
}

export function useAgentConversation(visible: boolean) {
  const documentVisible = useSyncExternalStore(subscribeVisibility, getVisibility, getServerVisibility);
  const canRead = visible && documentVisible;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [retryVersion, setRetryVersion] = useState(0);
  const mounted = useRef(false);
  const selected = useRef("");
  const readVersion = useRef(0);
  const mutation = useRef(false);
  const requests = useRef(new Map<string, { prompt: string; id: string }>());
  const active = detail?.runs.find(isActive);
  const activeId = active?.id;
  const draft = drafts[selectedId] ?? "";
  const turnLimit = (detail?.runs.length ?? 0) >= 20;

  function choose(id: string) {
    selected.current = id;
    readVersion.current++;
    setSelectedId(id);
    setDetail(null);
    setError("");
    setWarnings([]);
  }

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!canRead || loaded) return;
    const controller = new AbortController();
    void requestJson<{ conversations: Conversation[]; enabled: boolean }>("/api/v1/agent/conversations", { signal: controller.signal })
      .then((data) => {
        if (!mounted.current || controller.signal.aborted) return;
        setConversations(data.conversations);
        setEnabled(data.enabled);
        setLoaded(true);
        setError("");
        if (!selected.current) {
          const id = data.conversations[0]?.id ?? "";
          selected.current = id;
          setSelectedId(id);
        }
      }).catch((cause) => {
        if (!controller.signal.aborted && mounted.current) setError(getClientRequestMessage(cause));
      });
    return () => controller.abort();
  }, [canRead, loaded, retryVersion]);

  useEffect(() => {
    if (!canRead || !selectedId) return;
    const controller = new AbortController();
    const version = ++readVersion.current;
    void requestJson<Detail>(`/api/v1/agent/conversations/${selectedId}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) {
        setDetail((current) => mergeDetail(current, data));
        setError("");
      }
    }).catch((cause) => {
      if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) setError(getClientRequestMessage(cause));
    });
    return () => controller.abort();
  }, [canRead, selectedId, retryVersion]);

  useEffect(() => {
    if (!canRead || !activeId || !selectedId) return;
    let stopped = false;
    let busy = false;
    let controller: AbortController | undefined;
    async function poll() {
      if (stopped || document.visibilityState !== "visible" || busy || mutation.current) return;
      busy = true;
      const version = ++readVersion.current;
      controller = new AbortController();
      try {
        const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${activeId}`, { signal: controller.signal });
        if (!stopped && mounted.current && selected.current === selectedId && version === readVersion.current) {
          setDetail((current) => current?.conversation.id === selectedId ? { ...current, runs: current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) } : current);
          setError("");
        }
      } catch (cause) {
        if (!stopped && !controller.signal.aborted && selected.current === selectedId && version === readVersion.current) setError(getClientRequestMessage(cause));
      } finally { busy = false; }
    }
    const timer = setInterval(() => void poll(), 2000);
    return () => { stopped = true; clearInterval(timer); controller?.abort(); };
  }, [canRead, activeId, selectedId]);

  async function change(action: "create" | "send" | "cancel") {
    if (mutation.current || (action === "send" && (!detail || !draft.trim() || active || turnLimit))) return;
    mutation.current = true;
    readVersion.current++;
    setPending(true);
    setError("");
    setWarnings([]);
    const id = selected.current;
    const prompt = draft.trim();
    try {
      if (action === "create") {
        const data = await requestJson<{ conversation: Conversation }>("/api/v1/agent/conversations", post({}));
        if (mounted.current) {
          setConversations((rows) => [data.conversation, ...rows]);
          choose(data.conversation.id);
        }
      } else if (action === "send") {
        let request = requests.current.get(id);
        if (!request || request.prompt !== prompt) {
          request = { prompt, id: crypto.randomUUID() };
          requests.current.set(id, request);
        }
        const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/conversations/${id}/turns`, post({ requestId: request.id, prompt }));
        if (mounted.current) {
          requests.current.delete(id);
          setDrafts((current) => current[id]?.trim() === prompt ? { ...current, [id]: "" } : current);
          if (selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.some((item) => item.id === run.id) ? current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) : [...current.runs, run] } : current);
        }
      } else if (activeId) {
        const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${activeId}/cancel`, post({}));
        if (mounted.current && selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) } : current);
      }
    } catch (cause) {
      if (mounted.current && selected.current === id) {
        setError(getClientRequestMessage(cause));
        setWarnings(publicWarnings(cause));
      }
    } finally {
      mutation.current = false;
      if (mounted.current) setPending(false);
    }
  }

  return {
    conversations, enabled, loaded, selectedId, detail, draft, pending, error, warnings, active, turnLimit,
    choose, change,
    setDraft: (value: string) => setDrafts((current) => ({ ...current, [selectedId]: value })),
    retry: () => { setError(""); setRetryVersion((current) => current + 1); },
  };
}

export type AgentConversationController = ReturnType<typeof useAgentConversation>;
