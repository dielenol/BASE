"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { startVisiblePolling } from "@/lib/visible-polling";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ThinkingContextSelection } from "@/db/schema";
import type { AgentRunDto } from "@/modules/agent-runs/repository";

type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
type Detail = { conversation: Conversation; runs: AgentRunDto[]; olderCursor?: string | null };
type ThinkingConversation = { thinkingProjectId: string; thinkingSelection: ThinkingContextSelection[] | null };
const conversationsPath = "/api/v1/agent/conversations";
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

export function mergeRun(previous: AgentRunDto | undefined, incoming: AgentRunDto) {
  if (!previous) return incoming;
  if (!isActive(previous) && isActive(incoming)) return previous;
  if ((previous.generation ?? 0) > (incoming.generation ?? 0)) return previous;
  if (previous.generation === incoming.generation && isActive(incoming) && (previous.progress?.revision ?? 0) > (incoming.progress?.revision ?? 0)) return previous;
  if (!isActive(previous) && !isActive(incoming) && previous.updatedAt > incoming.updatedAt) return previous;
  const actions = incoming.actions?.map((action) => {
    const previousAction = previous.actions?.find((item) => item.id === action.id);
    return previousAction && previousAction.status !== "pending" && action.status === "pending" ? previousAction : action;
  });
  return actions ? { ...incoming, actions } : incoming;
}

// A refresh that began before an accepted turn must not erase that turn or
// move a terminal answer back into a pending state.
function mergeDetail(current: Detail | null, incoming: Detail): Detail {
  if (current?.conversation.id !== incoming.conversation.id) return incoming;
  const runs = current.runs.map((run) => {
    const update = incoming.runs.find((item) => item.id === run.id);
    return update ? mergeRun(run, update) : run;
  });
  return { ...incoming, olderCursor: current.olderCursor, runs: [...runs, ...incoming.runs.filter((run) => !runs.some((item) => item.id === run.id))] };
}

/** The caller keys this controller by project when mounting a thinking conversation. */
export function useAgentConversation(visible: boolean, userId?: string, thinking?: ThinkingConversation) {
  const thinkingProjectId = thinking?.thinkingProjectId;
  const thinkingSelection = thinking?.thinkingSelection;
  const conversationPath = useCallback((id?: string, query?: Record<string, string>) => {
    const params = new URLSearchParams(query);
    if (thinkingProjectId) params.set("thinkingProjectId", thinkingProjectId);
    const search = params.toString();
    return `${conversationsPath}${id ? `/${id}` : ""}${search ? `?${search}` : ""}`;
  }, [thinkingProjectId]);
  const documentVisible = useSyncExternalStore(subscribeVisibility, getVisibility, getServerVisibility);
  const canRead = visible && documentVisible;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const conversationRows = useRef<Conversation[]>([]);
  const removedConversations = useRef(new Set<string>());
  const updateConversations = useCallback((update: (rows: Conversation[]) => Conversation[]) => {
    // A page request started before deletion must not restore the deleted row.
    const rows = update(conversationRows.current).filter((row) => !removedConversations.current.has(row.id));
    conversationRows.current = rows;
    setConversations(rows);
  }, []);
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const pagination = useRef(false);
  const storageKey = userId ? `life-os:agent-chat:v1:${userId}${thinkingProjectId ? `:thinking:${thinkingProjectId}` : ""}` : null;
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [retryVersion, setRetryVersion] = useState(0);
  const [pollingStoppedId, setPollingStoppedId] = useState<string | null>(null);
  const observationWindow = useRef<{ id: string; retryVersion: number; deadline: number } | null>(null);
  const mounted = useRef(false);
  const selected = useRef("");
  const readVersion = useRef(0);
  const mutation = useRef(false);
  const requests = useRef(new Map<string, { signature: string; id: string }>());
  const active = detail?.runs.find(isActive);
  const activeId = active?.id;
  const draft = typeof drafts[selectedId] === "string" ? drafts[selectedId] : "";
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      if (storageKey) {
        try {
          const raw = localStorage.getItem(storageKey);
          const saved = raw && raw.length <= 220_000 ? JSON.parse(raw) as { selectedId?: unknown; drafts?: unknown } : null;
          if (saved && typeof saved.selectedId === "string" && saved.selectedId.length <= 200) { selected.current = saved.selectedId; setSelectedId(saved.selectedId); }
          if (saved?.drafts && typeof saved.drafts === "object" && !Array.isArray(saved.drafts)) {
            setDrafts(Object.fromEntries(Object.entries(saved.drafts).filter(([id, value]) => id.length <= 200 && typeof value === "string" && value.length <= 4000).slice(-50)));
          }
        } catch { /* Storage can be unavailable; the conversation remains usable. */ }
      }
      setStorageReady(true);
    });
    return () => { live = false; };
  }, [storageKey]);

  useEffect(() => {
    if (!storageReady || !storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify({ selectedId, drafts: Object.fromEntries(Object.entries(drafts).filter(([, value]) => value).slice(-50)) })); } catch { /* Keep the in-memory draft when storage is full or disabled. */ }
  }, [storageReady, storageKey, selectedId, drafts]);

  function choose(id: string) {
    if (selected.current === id) return;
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
    if (!canRead || loaded || !storageReady) return;
    const controller = new AbortController();
    void requestJson<{ conversations: Conversation[]; enabled: boolean; nextCursor?: string | null }>(conversationPath(), { signal: controller.signal })
      .then((data) => {
        if (!mounted.current || controller.signal.aborted) return;
        updateConversations(() => data.conversations);
        setEnabled(data.enabled);
        setNextCursor(data.nextCursor ?? null);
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
  }, [canRead, conversationPath, loaded, retryVersion, storageReady, updateConversations]);

  useEffect(() => {
    if (!canRead || !selectedId || !storageReady) return;
    const controller = new AbortController();
    const version = ++readVersion.current;
    void requestJson<Detail>(conversationPath(selectedId), { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) {
        setDetail((current) => mergeDetail(current, data));
        updateConversations((rows) => {
          const existing = rows.find((row) => row.id === data.conversation.id);
          if (existing && existing.updatedAt > data.conversation.updatedAt) return rows;
          return [data.conversation, ...rows.filter((row) => row.id !== data.conversation.id)]
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
        });
        setError("");
      }
    }).catch((cause) => {
      if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) {
        if (cause instanceof ClientRequestError && cause.status === 404) {
          updateConversations((rows) => rows.filter((row) => row.id !== selectedId));
          choose(conversationRows.current[0]?.id ?? "");
        } else setError(getClientRequestMessage(cause));
      }
    });
    return () => controller.abort();
  }, [canRead, conversationPath, selectedId, retryVersion, storageReady, updateConversations]);

  useEffect(() => {
    if (!activeId || !selectedId) return;
    if (observationWindow.current?.id !== activeId || observationWindow.current.retryVersion !== retryVersion) {
      observationWindow.current = { id: activeId, retryVersion, deadline: Date.now() + 10 * 60_000 };
    }
    const deadline = observationWindow.current.deadline;
    let stopped = false;
    let expired = false;
    let source: EventSource | undefined;
    let stopFallback: (() => void) | undefined;
    let rolloverTimer: ReturnType<typeof setTimeout> | undefined;
    const readable = () => !stopped && !expired && visible && document.visibilityState === "visible" && Date.now() < deadline;
    const closeSource = () => { source?.close(); source = undefined; };
    const pause = () => { closeSource(); stopFallback?.(); stopFallback = undefined; clearTimeout(rolloverTimer); };
    const expire = () => {
      if (stopped || expired) return;
      expired = true;
      pause();
      setError("");
      setPollingStoppedId(activeId);
    };
    async function poll(signal: AbortSignal) {
      if (!readable() || mutation.current) return;
      // Polling shares the selection/mutation epoch without invalidating a slower detail refresh.
      const version = readVersion.current;
      try {
        const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${activeId}`, { signal });
        if (readable() && !signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) {
          setDetail((current) => current?.conversation.id === selectedId ? { ...current, runs: current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) } : current);
          setError("");
        }
      } catch (cause) {
        if (readable() && !signal.aborted && selected.current === selectedId && version === readVersion.current) setError(getClientRequestMessage(cause));
      }
    }
    function fallback() {
      // Closing first prevents EventSource's automatic reconnect from competing with polling.
      closeSource();
      clearTimeout(rolloverTimer);
      if (!readable() || stopFallback) return;
      stopFallback = startVisiblePolling({ poll, onExpire: expire, maxElapsedMs: deadline - Date.now() });
    }
    function connect() {
      if (!readable() || source || stopFallback) return;
      if (typeof EventSource === "undefined") { fallback(); return; }
      try {
        const connection = new EventSource(`/api/v1/agent/runs/${activeId}/stream`);
        source = connection;
        connection.addEventListener("run", (event) => {
          if (!readable() || source !== connection || !mounted.current || selected.current !== selectedId || mutation.current) return;
          try {
            const { run } = JSON.parse((event as MessageEvent<string>).data) as { run: AgentRunDto };
            if (!run || run.id !== activeId) return;
            setDetail((current) => current?.conversation.id === selectedId ? { ...current, runs: current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) } : current);
          } catch { fallback(); }
        });
        connection.addEventListener("rollover", () => {
          if (source !== connection) return;
          closeSource();
          if (readable()) rolloverTimer = setTimeout(connect, Math.min(2_000, deadline - Date.now()));
        });
        connection.addEventListener("reconnect", () => { if (source === connection) fallback(); });
        connection.onerror = () => { if (source === connection) fallback(); };
      } catch { fallback(); }
    }
    function visibilityChanged() {
      if (!readable()) pause();
      else connect();
    }
    const expiryTimer = setTimeout(expire, Math.max(0, deadline - Date.now()));
    document.addEventListener("visibilitychange", visibilityChanged);
    connect();
    return () => {
      stopped = true;
      pause();
      clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [visible, activeId, selectedId, retryVersion]);

  async function change(action: "create" | "send" | "cancel") {
    if (mutation.current || (action === "send" && (!detail || !draft.trim() || active || (thinkingProjectId && !thinkingSelection)))) return;
    mutation.current = true;
    readVersion.current++;
    setPending(true);
    setError("");
    setWarnings([]);
    const id = selected.current;
    const prompt = draft.trim();
    try {
      if (action === "create") {
        const data = await requestJson<{ conversation: Conversation }>(conversationsPath, post(thinkingProjectId ? { thinkingProjectId } : {}));
        if (mounted.current) {
          updateConversations((rows) => [data.conversation, ...rows]);
          choose(data.conversation.id);
        }
      } else if (action === "send") {
        const turnInput = { prompt, ...(thinkingSelection ? { thinkingSelection } : {}) };
        const signature = JSON.stringify(turnInput);
        let request = requests.current.get(id);
        if (!request || request.signature !== signature) {
          request = { signature, id: crypto.randomUUID() };
          requests.current.set(id, request);
        }
        const { run } = await requestJson<{ run: AgentRunDto }>(`${conversationsPath}/${id}/turns`, post({ requestId: request.id, ...turnInput }));
        if (mounted.current) {
          requests.current.delete(id);
          setDrafts((current) => current[id]?.trim() === prompt ? { ...current, [id]: "" } : current);
          if (selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.some((item) => item.id === run.id) ? current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) : [...current.runs, run] } : current);
          // Read the server-generated title and activity time after acceptance.
          // mergeDetail preserves the accepted turn if a refresh is still behind.
          setRetryVersion((current) => current + 1);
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

  async function loadMoreConversations() {
    if (!nextCursor || pagination.current) return;
    pagination.current = true; setLoadingMore(true);
    try {
      const data = await requestJson<{ conversations: Conversation[]; nextCursor: string | null }>(conversationPath(undefined, { cursor: nextCursor }));
      if (mounted.current) {
        updateConversations((rows) => [...rows, ...data.conversations.filter((row) => !rows.some((item) => item.id === row.id))]);
        setNextCursor(data.nextCursor === nextCursor ? null : data.nextCursor);
      }
    } catch (cause) { if (mounted.current) setError(getClientRequestMessage(cause)); }
    finally { pagination.current = false; if (mounted.current) setLoadingMore(false); }
  }

  async function removeConversation(id: string): Promise<boolean> {
    if (mutation.current || (detail?.conversation.id === id && active)) return false;
    mutation.current = true;
    setPending(true);
    setError("");
    setWarnings([]);
    try {
      try {
        await requestJson(conversationPath(id), { method: "DELETE" });
      } catch (cause) {
        // A retry after a lost response, or deletion in another tab, is complete.
        if (!(cause instanceof ClientRequestError) || cause.status !== 404) throw cause;
      }
      if (mounted.current) {
        removedConversations.current.add(id);
        updateConversations((rows) => rows.filter((row) => row.id !== id));
        requests.current.delete(id);
        setDrafts((current) => {
          const remaining = { ...current };
          delete remaining[id];
          return remaining;
        });
        if (selected.current === id) choose(conversationRows.current[0]?.id ?? "");
      }
      return true;
    } catch (cause) {
      if (mounted.current) setError(getClientRequestMessage(cause));
      return false;
    } finally {
      mutation.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function loadOlder() {
    const cursor = detail?.olderCursor;
    const id = selected.current;
    if (!cursor || pagination.current) return;
    pagination.current = true; setLoadingMore(true);
    try {
      const data = await requestJson<Detail>(conversationPath(id, { before: cursor }));
      if (mounted.current && selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, olderCursor: data.olderCursor === cursor ? null : data.olderCursor, runs: [...data.runs.filter((row) => !current.runs.some((item) => item.id === row.id)), ...current.runs] } : current);
    } catch (cause) { if (mounted.current && selected.current === id) setError(getClientRequestMessage(cause)); }
    finally { pagination.current = false; if (mounted.current) setLoadingMore(false); }
  }

  async function refreshRun(runId: string) {
    const id = selected.current;
    const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${runId}`);
    if (mounted.current && selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.map((item) => item.id === run.id ? mergeRun(item, run) : item) } : current);
  }

  return {
    conversations, enabled, loaded, selectedId, detail, draft, pending, error, warnings, active, nextCursor, loadingMore, thinkingProjectId,
    observationStopped: !!activeId && pollingStoppedId === activeId,
    loadMoreConversations, loadOlder, refreshRun, removeConversation,
    choose, change,
    setDraft: (value: string) => setDrafts((current) => ({ ...current, [selectedId]: value.slice(0, 4000) })),
    retry: () => { setError(""); setPollingStoppedId(null); setRetryVersion((current) => current + 1); },
  };
}

export type AgentConversationController = ReturnType<typeof useAgentConversation>;
