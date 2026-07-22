"use client";

import dynamic from "next/dynamic";

import type { KnowledgeEditorProps } from "@/components/knowledge-editor";
import { Skeleton } from "@/components/ui/skeleton";

const KnowledgeEditor = dynamic(
  () => import("@/components/knowledge-editor").then((module) => module.KnowledgeEditor),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-5 py-6" aria-label="편집기 불러오는 중">
        <Skeleton className="h-11 w-3/4" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-11/12" />
        <Skeleton className="h-5 w-4/5" />
      </div>
    ),
  },
);

export function KnowledgeEditorLoader(props: KnowledgeEditorProps) {
  return <KnowledgeEditor {...props} />;
}
