"use client";

import { Loader2 } from "lucide-react";
import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";

import { RouteLoadingSkeleton } from "@/components/route-loading-skeleton";
import { cn } from "@/lib/utils";

type PendingLinkIndicatorProps = {
  fallback?: React.ReactNode;
  className?: string;
  label?: string;
};

export function PendingLinkIndicator({
  fallback,
  className,
  label = "페이지 불러오는 중",
}: PendingLinkIndicatorProps) {
  const { pending } = useLinkStatus();
  const overlayTarget = pending && typeof document !== "undefined"
    ? document.getElementById("app-shell-content")
    : null;

  return (
    <>
      <span className={cn("relative inline-grid size-4 shrink-0 place-items-center", className)}>
        {fallback && (
          <span
            aria-hidden
            className="pending-link-fallback inline-flex size-full items-center justify-center"
            data-pending={pending}
          >
            {fallback}
          </span>
        )}
        {pending && (
          <>
            <Loader2
              aria-hidden
              data-link-pending="true"
              className="pending-link-spinner absolute size-full"
            />
            <span className="sr-only" role="status">{label}</span>
          </>
        )}
      </span>
      {overlayTarget && createPortal(
        <RouteLoadingSkeleton className="absolute inset-0 z-20 min-h-dvh bg-background/95 px-4 pb-28 pt-6 backdrop-blur-[1px] sm:px-6 lg:px-8 lg:pb-12 lg:pt-8" />,
        overlayTarget,
      )}
    </>
  );
}
