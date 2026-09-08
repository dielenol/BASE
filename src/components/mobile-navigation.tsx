"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";

import { navigationItems } from "@/components/app-navigation";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { SignOutButton } from "@/components/sign-out-button";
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
import { cn } from "@/lib/utils";

const primaryItems = [
  navigationItems[0],
  navigationItems[1],
  navigationItems[2],
  navigationItems[4],
] as const;

const primaryHrefs = new Set<string>(primaryItems.map((item) => item.href));
const moreItems = navigationItems.filter((item) => !primaryHrefs.has(item.href));

export function MobileNavigation() {
  const pathname = usePathname();
  const moreActive = moreItems.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  return (
    <nav aria-label="모바일 주 내비게이션" className="grid grid-cols-5">
      {primaryItems.map((item) => (
        <MobileLink key={item.href} item={item} pathname={pathname} />
      ))}
      <Sheet>
        <SheetTrigger asChild>
          <button
            type="button"
            aria-current={moreActive ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium",
              moreActive ? "text-violet-700 dark:text-violet-300" : "text-muted-foreground",
            )}
          >
            <Menu className="size-5" />
            <span>더보기</span>
          </button>
        </SheetTrigger>
        <SheetContent side="bottom" className="rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader>
            <SheetTitle>Life OS 메뉴</SheetTitle>
            <SheetDescription>프로젝트, 가계, 지식, 게임, 도구, 학습과 설정으로 이동합니다.</SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-3 gap-2 px-4 pb-4">
            {moreItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <SheetClose asChild key={item.href}>
                  <IntentPrefetchLink
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border bg-card text-xs font-medium",
                      active && "border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
                    )}
                  >
                    <PendingLinkIndicator fallback={<Icon className="size-5" />} className="size-5" />
                    <span>{item.label}</span>
                  </IntentPrefetchLink>
                </SheetClose>
              );
            })}
          </div>
          <SheetFooter className="border-t">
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
  item: (typeof primaryItems)[number];
  pathname: string;
}) {
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;
  return (
    <IntentPrefetchLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium",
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
