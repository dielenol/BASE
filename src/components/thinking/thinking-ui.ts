"use client";

import { CircleCheck, CircleHelp, FileText, NotebookPen } from "lucide-react";
import { useEffect, useState } from "react";

import type { ThinkingContextSelection, ThoughtKind, ThoughtRelationKind } from "@/db/schema";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

export const thoughtKinds = {
  note: { label: "생각 원문", icon: FileText },
  question: { label: "질문", icon: CircleHelp },
  evidence: { label: "근거", icon: NotebookPen },
  decision: { label: "결정", icon: CircleCheck },
} satisfies Record<ThoughtKind, unknown>;

export const relationKinds = {
  related: "관련 있음",
  supports: "뒷받침함",
  challenges: "반론을 제기함",
  extends: "이어짐",
  questions: "질문을 제기함",
} satisfies Record<ThoughtRelationKind, string>;

export const contextLabels = { summary: "요약", excerpt: "선택 단락", full: "전체 원문" } satisfies Record<ThinkingContextSelection["mode"], string>;

export function thinkingPath(projectId: string) {
  return `/projects/${encodeURIComponent(projectId)}/thinking`;
}

export function thinkingApi(projectId: string) {
  return `/api/v1${thinkingPath(projectId)}`;
}

export function jsonRequest(method: "POST" | "PATCH" | "DELETE", payload?: unknown): RequestInit {
  return payload === undefined ? { method } : {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  };
}

type ResourceResult<T> = { path: string; version: number; data: T | null; error: string | null };

export function useThinkingResource<T>(path: string | null) {
  const [lastPath, setLastPath] = useState(path);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<ResourceResult<T> | null>(null);
  if (lastPath !== path) {
    setLastPath(path);
    setResult(null);
  }
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void requestJson<T>(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ path, version, data, error: null });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setResult((previous) => ({
          path, version, data: previous?.path === path ? previous.data : null, error: getClientRequestMessage(error),
        }));
      }
    });
    return () => controller.abort();
  }, [path, version]);
  const current = result?.path === path ? result : null;
  return {
    data: current?.data ?? null,
    error: current?.version === version ? current.error : null,
    loading: Boolean(path && current?.version !== version),
    refresh: () => setVersion((value) => value + 1),
  };
}

export function thinkingDate(date: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone }).format(new Date(date));
}
