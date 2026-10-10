"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { GameLogo } from "@/components/game-workspace-visuals";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SheetClose } from "@/components/ui/sheet";
import { getCurrentNavigationDestination, isNavigationDestinationActive, resolveNavigationHref, type NavigationDestination, type NavigationItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";

type NavigationBranchProps = {
  item: NavigationItem;
  location: string;
  variant?: "sidebar" | "sheet";
};

// Callers key each branch by location so a new destination reveals its section.
export function NavigationBranch({ item, location, variant = "sidebar" }: NavigationBranchProps) {
  const active = isNavigationDestinationActive(location, item);
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const open = manualOpen ?? active;
  const inSheet = variant === "sheet";
  const currentChild = item.children && getCurrentNavigationDestination(location, item.children);

  if (!item.children?.length) {
    return <NavigationLink item={item} active={active} inSheet={inSheet} />;
  }

  return (
    <Collapsible open={open} onOpenChange={setManualOpen} className={cn("min-w-0", inSheet && open && "col-span-2")}>
      <div className={cn(
        "flex min-w-0 items-center rounded-lg",
        inSheet && "border bg-card",
        active && (inSheet ? "border-foreground/25 bg-accent" : "bg-sidebar-accent/50"),
      )}>
        <NavigationLink item={item} active={active} current={active && !open} inSheet={inSheet} parent onSelect={() => setManualOpen(true)} />
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${item.label} 하위 메뉴`}
            className={cn("group rounded-lg text-muted-foreground", inSheet ? "size-11 sm:size-11" : "size-8 sm:size-8")}
          >
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-data-[state=closed]:-rotate-90 motion-reduce:transition-none" />
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <ul aria-label={`${item.label} 하위 페이지`} className={cn(
          "ml-5 mt-1 border-l border-border pl-2",
          inSheet ? "grid grid-cols-2 gap-1 py-1" : "space-y-0.5 pb-1",
        )}>
          {item.children.map((child) => (
            <li key={child.href} className="min-w-0">
              <NavigationLink item={child} href={resolveNavigationHref(location, child.href)} active={currentChild === child} inSheet={inSheet} nested />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function NavigationLink({ item, href = item.href, active, current = active, inSheet, parent, nested, onSelect }: {
  item: NavigationDestination;
  href?: string;
  active: boolean;
  current?: boolean;
  inSheet: boolean;
  parent?: boolean;
  nested?: boolean;
  onSelect?: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <IntentPrefetchLink
      href={href}
      aria-current={current ? "page" : undefined}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 items-center rounded-lg text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        inSheet ? "min-h-11 gap-2 px-3 py-2" : "min-h-8 gap-3 px-3 py-1",
        inSheet && !parent && !nested && "border bg-card",
        parent && "flex-1",
        nested && "gap-2 px-2 text-[13px]",
        active
          ? parent
            ? "text-foreground"
            : inSheet
              ? "border-foreground/25 bg-accent text-foreground"
              : "relative bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <PendingLinkIndicator className={item.gameKey ? "h-7 w-10 [&_.pending-link-spinner]:size-4" : undefined} fallback={item.gameKey
        ? <GameLogo gameKey={item.gameKey} framed className="h-7 w-10" sizes="40px" />
        : <Icon aria-hidden="true" className={cn("size-4", active && "stroke-[2.4]")} />
      } />
      <span className="min-w-0 break-words">{item.label}</span>
    </IntentPrefetchLink>
  );
  return inSheet ? <SheetClose asChild>{link}</SheetClose> : link;
}
