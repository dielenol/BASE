import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function KnowledgeIcon({
  assetId,
  text,
  fallback,
  className,
  alt = "",
}: {
  assetId?: string | null;
  text?: string | null;
  fallback?: ReactNode;
  className?: string;
  alt?: string;
}) {
  if (assetId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route
      <img
        src={`/api/v1/knowledge/assets/${assetId}`}
        alt={alt}
        className={cn("inline-block shrink-0 object-contain", className)}
        draggable={false}
      />
    );
  }
  return text || fallback || null;
}
