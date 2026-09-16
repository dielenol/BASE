"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  isNavigationItemActive,
  mobilePrimaryItems,
  navigationGroups,
  navigationUtilities,
  type NavigationItem,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const primaryHrefs = new Set<string>(mobilePrimaryItems.map((item) => item.href));
const moreGroups = navigationGroups.map((group) => ({
  ...group,
  items: group.items.filter((item) => !primaryHrefs.has(item.href)),
}));
const moreItems = [...moreGroups.flatMap((group) => group.items), ...navigationUtilities];

export function MobileNavigation() {
  const pathname = usePathname();
  const moreActive = moreItems.some(
    (item) => isNavigationItemActive(pathname, item.href),
  );

  return (
    <nav aria-label="모바일 주 내비게이션" className="grid grid-cols-5">
      {mobilePrimaryItems.map((item) => (
        <MobileLink key={item.href} item={item} pathname={pathname} />
      ))}
      <Sheet>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            aria-current={moreActive ? "page" : undefined}
            className={cn(
              "h-auto min-h-14 flex-col gap-1 rounded-none text-[10px] font-medium",
              moreActive ? "text-violet-700 dark:text-violet-300" : "text-muted-foreground",
            )}
          >
            <Menu className="size-5" />
            <span>더보기</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[85dvh] gap-0 rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader className="shrink-0">
            <SheetTitle>Life OS 메뉴</SheetTitle>
            <SheetDescription>일과 일정, 지식과 성장, 생활과 취미를 한곳에서.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 pb-4">
            {moreGroups.map((group) => (
              <section key={group.id} aria-label={group.label} className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">{group.label}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => <MoreLink key={item.href} item={item} pathname={pathname} />)}
                </div>
              </section>
            ))}
          </div>
          <SheetFooter className="shrink-0 border-t">
            <div role="group" aria-label="유틸리티" className="grid grid-cols-2 gap-2">
              {navigationUtilities.map((item) => <MoreLink key={item.href} item={item} pathname={pathname} />)}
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
  pathname,
}: {
  item: NavigationItem;
  pathname: string;
}) {
  const active = isNavigationItemActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <IntentPrefetchLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        active ? "text-violet-700 dark:text-violet-300" : "text-muted-foreground",
      )}
    >
      <PendingLinkIndicator
        fallback={<Icon className={cn("size-5", active && "stroke-[2.4]")} />}
        className="size-5"
      />
      <span>{item.label}</span>
    </IntentPrefetchLink>
  );
}

function MoreLink({ item, pathname }: { item: NavigationItem; pathname: string }) {
  const active = isNavigationItemActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <SheetClose asChild>
      <IntentPrefetchLink
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-11 min-w-0 items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          active && "border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
        )}
      >
        <PendingLinkIndicator fallback={<Icon className="size-4" />} />
        <span>{item.label}</span>
      </IntentPrefetchLink>
    </SheetClose>
  );
}
