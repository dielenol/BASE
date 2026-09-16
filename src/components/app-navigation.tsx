"use client";

import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  isNavigationItemActive,
  navigationGroups,
  navigationShortcuts,
  navigationUtilities,
  type NavigationGroup,
  type NavigationItem,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const storageKey = "life-os:navigation:collapsed:v1";
const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function readCollapsedGroups(): NavigationGroup["id"][] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(stored)
      ? navigationGroups.filter((group) => stored.includes(group.id)).map((group) => group.id)
      : [];
  } catch {
    return [];
  }
}

export function AppNavigation() {
  const pathname = usePathname();
  const hydrated = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  const [collapsedGroups, setCollapsedGroups] = useState(readCollapsedGroups);

  function updateGroup(groupId: NavigationGroup["id"], open: boolean) {
    const next = collapsedGroups.filter((id) => id !== groupId);
    if (!open) next.push(groupId);
    setCollapsedGroups(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Navigation remains usable when browser storage is unavailable.
    }
  }

  return (
    <nav aria-label="주 내비게이션" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-2">
        <div role="group" aria-label="바로가기" className="space-y-0.5">
          {navigationShortcuts.map((item) => <NavigationLink key={item.href} item={item} pathname={pathname} />)}
        </div>
        {navigationGroups.map((group) => (
          <NavigationSection
            // A new route reveals its group, while a manual collapse lasts on the current page.
            key={`${group.id}:${pathname}`}
            group={group}
            pathname={pathname}
            preferredOpen={!hydrated || !collapsedGroups.includes(group.id)}
            onOpenChange={(open) => updateGroup(group.id, open)}
          />
        ))}
      </div>
      <div role="group" aria-label="유틸리티" className="shrink-0 space-y-0.5 border-t px-3 py-2">
        {navigationUtilities.map((item) => <NavigationLink key={item.href} item={item} pathname={pathname} />)}
      </div>
    </nav>
  );
}

function NavigationSection({
  group,
  pathname,
  preferredOpen,
  onOpenChange,
}: {
  group: NavigationGroup;
  pathname: string;
  preferredOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const active = group.items.some((item) => isNavigationItemActive(pathname, item.href));
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);

  return (
    <Collapsible
      open={manualOpen ?? (active || preferredOpen)}
      onOpenChange={(open) => {
        setManualOpen(open);
        onOpenChange(open);
      }}
      role="group"
      aria-label={group.label}
      className="space-y-0.5"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group h-6 w-full justify-between px-3 text-[11px] font-medium text-muted-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground sm:h-6"
        >
          <span>{group.label}</span>
          <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=closed]:-rotate-90 motion-reduce:transition-none" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-0.5">
        {group.items.map((item) => <NavigationLink key={item.href} item={item} pathname={pathname} />)}
      </CollapsibleContent>
    </Collapsible>
  );
}

function NavigationLink({ item, pathname }: { item: NavigationItem; pathname: string }) {
  const active = isNavigationItemActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <IntentPrefetchLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <PendingLinkIndicator fallback={<Icon className={cn("size-4", active && "stroke-[2.4]")} />} />
      <span>{item.label}</span>
    </IntentPrefetchLink>
  );
}
