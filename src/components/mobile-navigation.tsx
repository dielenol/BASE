"use client";

import { Menu } from "lucide-react";
import { useRef } from "react";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { NavigationBranch } from "@/components/navigation-branch";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  isNavigationItemActive,
  getNavigationGroups,
  mobilePrimaryItems,
  navigationShortcuts,
  navigationUtilities,
  type NavigationGame,
  type NavigationItem,
} from "@/lib/navigation";
import { useNavigationLocation } from "@/lib/use-navigation-location";
import { cn } from "@/lib/utils";

export function MobileNavigation({ games = [] }: { games?: readonly NavigationGame[] }) {
  const location = useNavigationLocation();
  const menu = useRef<HTMLDivElement>(null);
  const moreGroups = [{ id: "shortcuts", label: "바로가기", items: navigationShortcuts }, ...getNavigationGroups(games)];
  const moreActive = !mobilePrimaryItems.some((item) => isNavigationItemActive(location, item.href));

  return (
    <nav aria-label="모바일 주 내비게이션" className="grid grid-cols-5">
      {mobilePrimaryItems.map((item) => (
        <MobileLink key={item.href} item={item} location={location} />
      ))}
      <Sheet>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="content"
            aria-current={moreActive ? "page" : undefined}
            className={cn(
              "min-h-14 flex-col gap-1 rounded-none px-1 py-0 text-[10px] font-medium pointer-coarse:min-h-14",
              moreActive ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            <TabGlyph active={moreActive}><Menu className="size-5" /></TabGlyph>
            <span>더보기</span>
          </Button>
        </SheetTrigger>
        <SheetContent
          ref={menu}
          side="bottom"
          className="max-h-[85dvh] gap-0 rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
          onOpenAutoFocus={(event) => {
            const current = menu.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
            if (!current) return;
            event.preventDefault();
            current.focus();
          }}
        >
          <SheetHeader className="shrink-0">
            <SheetTitle>Life OS 메뉴</SheetTitle>
            <SheetDescription>일과 일정, 지식과 성장, 생활과 취미를 한곳에서.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 pb-4">
            {moreGroups.map((group) => (
              <section key={group.id} aria-label={group.label} className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">{group.label}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => <NavigationBranch key={`${item.href}:${location}`} item={item} location={location} variant="sheet" />)}
                </div>
              </section>
            ))}
          </div>
          <SheetFooter className="shrink-0 border-t">
            <div role="group" aria-label="유틸리티" className="grid max-h-[35dvh] grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-1">
              {navigationUtilities.map((item) => <NavigationBranch key={`${item.href}:${location}`} item={item} location={location} variant="sheet" />)}
            </div>
            <SignOutButton />
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </nav>
  );
}

function MobileLink({
  item,
  location,
}: {
  item: NavigationItem;
  location: string;
}) {
  const active = isNavigationItemActive(location, item.href);
  const Icon = item.icon;
  return (
    <IntentPrefetchLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        active ? "font-semibold text-foreground" : "text-muted-foreground",
      )}
    >
      <TabGlyph active={active}>
        <PendingLinkIndicator fallback={<Icon className="size-5" />} className="size-5" />
      </TabGlyph>
      <span>{item.label}</span>
    </IntentPrefetchLink>
  );
}

/** The current tab's icon sits in an ink pill so the active place reads without color. */
function TabGlyph({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <span className={cn(
      "grid h-7 w-12 place-items-center rounded-full transition-colors motion-reduce:transition-none",
      active && "bg-primary text-primary-foreground",
    )}>
      {children}
    </span>
  );
}
