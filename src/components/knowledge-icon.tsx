import type { ReactNode } from "react";

import { getKnowledgeIconPreset } from "@/components/knowledge-icon-catalog";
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
  const preset = getKnowledgeIconPreset(text);
  if (preset) {
    return (
      <preset.Icon
        aria-hidden={!alt}
        aria-label={alt || undefined}
        role={alt ? "img" : undefined}
        data-knowledge-icon={preset.value}
        className={cn("inline-block size-4 shrink-0", className)}
        strokeWidth={1.8}
      />
    );
  }
  return text || fallback || null;
}
