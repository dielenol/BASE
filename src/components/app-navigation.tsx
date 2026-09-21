"use client";

import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { NavigationBranch } from "@/components/navigation-branch";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  isNavigationItemActive,
  navigationGroups,
  navigationShortcuts,
  navigationUtilities,
  type NavigationGroup,
} from "@/lib/navigation";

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
  const scrollContainer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = scrollContainer.current;
    const current = container?.querySelector('[aria-current="page"]');
    if (!container || !current) return;
    const viewport = container.getBoundingClientRect();
    const destination = current.getBoundingClientRect();
    // Keep deep destinations visible without moving the document or keyboard focus.
    if (destination.top < viewport.top) container.scrollTop += destination.top - viewport.top;
    else if (destination.bottom > viewport.bottom) container.scrollTop += destination.bottom - viewport.bottom;
  }, [pathname, hydrated]);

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
      <div ref={scrollContainer} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-2">
        <div role="group" aria-label="바로가기" className="space-y-0.5">
          {navigationShortcuts.map((item) => <NavigationBranch key={`${item.href}:${pathname}`} item={item} pathname={pathname} />)}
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
        {navigationUtilities.map((item) => <NavigationBranch key={`${item.href}:${pathname}`} item={item} pathname={pathname} />)}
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
        {group.items.map((item) => <NavigationBranch key={`${item.href}:${pathname}`} item={item} pathname={pathname} />)}
      </CollapsibleContent>
    </Collapsible>
  );
}
