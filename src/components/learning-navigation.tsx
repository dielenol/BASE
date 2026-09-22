"use client";

import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { Button } from "@/components/ui/button";
import { isNavigationDestinationActive, learningNavigation } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function LearningNavigation() {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const menuId = useId();
  const currentHref = learningNavigation.find((item) => isNavigationDestinationActive(pathname, item))?.href;
  const currentLabel = learningNavigation.find(
    ({ href }) => href === currentHref,
  )?.label;

  return (
    <nav
      aria-label="학습 메뉴"
      className="mb-6 rounded-xl border border-border bg-muted/45 p-2"
    >
      <div className="flex min-w-0 items-center justify-between gap-2 px-1 sm:hidden">
        <span className="min-w-0 truncate text-sm font-medium">
          {currentLabel}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-controls={menuId}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          학습 메뉴{" "}
          <ChevronDown
            aria-hidden
            className={cn(
              "size-4 transition-transform",
              expanded && "rotate-180",
            )}
          />
        </Button>
      </div>
      <div
        id={menuId}
        className={cn(
          "flex-wrap gap-1 sm:flex",
          expanded ? "mt-2 grid grid-cols-2 sm:mt-0" : "hidden",
        )}
      >
        {learningNavigation.map(({ href, label, icon: Icon }) => (
          <IntentPrefetchLink
            key={href}
            href={href}
            aria-current={currentHref === href ? "page" : undefined}
            onClick={() => setExpanded(false)}
            className={cn(
              "flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-8 pointer-coarse:min-h-11",
              currentHref === href
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
            )}
          >
            <PendingLinkIndicator
              fallback={<Icon className="size-4 shrink-0" aria-hidden />}
            />
            <span className="min-w-0 break-words">{label}</span>
          </IntentPrefetchLink>
        ))}
      </div>
    </nav>
  );
}
