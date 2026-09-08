"use client";

import {
  BookOpenText,
  CalendarDays,
  CheckSquare2,
  CircleDollarSign,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Settings,
  Sparkles,
  Wrench,
} from "lucide-react";
import { usePathname } from "next/navigation";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { cn } from "@/lib/utils";

export const navigationItems = [
  { href: "/today", label: "Today", icon: LayoutDashboard },
  { href: "/inbox", label: "인박스", icon: Inbox },
  { href: "/tasks", label: "할 일", icon: CheckSquare2 },
  { href: "/projects", label: "프로젝트", icon: FolderKanban },
  { href: "/calendar", label: "캘린더", icon: CalendarDays },
  { href: "/ledger", label: "가계", icon: CircleDollarSign },
  { href: "/knowledge", label: "지식", icon: BookOpenText },
  { href: "/games", label: "게임", icon: Gamepad2 },
  { href: "/tools", label: "도구", icon: Wrench },
  { href: "/review", label: "주간 리뷰", icon: Sparkles },
  { href: "/learning", label: "학습", icon: GraduationCap },
  { href: "/settings", label: "설정", icon: Settings },
] as const;

export function AppNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="주 내비게이션" className="space-y-1">
      {navigationItems.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <IntentPrefetchLink
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <PendingLinkIndicator
              fallback={<Icon className={cn("size-4", active && "stroke-[2.4]")} />}
            />
            <span>{item.label}</span>
          </IntentPrefetchLink>
        );
      })}
    </nav>
  );
}
