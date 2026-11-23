import type { ThinkingSourceSnapshot } from "@/modules/thinking/types";

import { contextLabels } from "./thinking-ui";

export function ThinkingSourceText({ source }: { source: ThinkingSourceSnapshot }) {
  return (
    <div className="min-w-0 space-y-1 rounded-md bg-muted/50 p-2 text-xs">
      <p className="wrap-anywhere font-medium text-foreground">{source.title} · {contextLabels[source.mode]}</p>
      <p className="max-h-28 overflow-y-auto wrap-anywhere whitespace-pre-wrap leading-relaxed text-muted-foreground">{source.text}</p>
    </div>
  );
}
