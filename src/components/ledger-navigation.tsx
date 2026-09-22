"use client";

import { usePathname } from "next/navigation";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { isNavigationDestinationActive, ledgerNavigation } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function LedgerNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="가계부 메뉴" className="mb-6 flex flex-wrap gap-1 rounded-xl bg-muted p-1">
      {ledgerNavigation.map((item) => {
        const { href, label, icon: Icon } = item;
        const active = isNavigationDestinationActive(pathname, item);
        return (
          <IntentPrefetchLink
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8 pointer-coarse:min-h-11",
              active
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <PendingLinkIndicator fallback={<Icon className="size-4" />} />
            {label}
          </IntentPrefetchLink>
        );
      })}
    </nav>
  );
}
