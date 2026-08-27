"use client";

import { BarChart3, CalendarRange, CreditCard, Landmark, Repeat2 } from "lucide-react";
import { usePathname } from "next/navigation";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { PendingLinkIndicator } from "@/components/pending-link-indicator";
import { cn } from "@/lib/utils";

const items = [
  { href: "/ledger", label: "원장·분석", icon: BarChart3 },
  { href: "/ledger/recurring", label: "고정 항목", icon: Repeat2 },
  { href: "/ledger/loans", label: "대출", icon: Landmark },
  { href: "/ledger/cards", label: "신용카드", icon: CreditCard },
  { href: "/ledger/cashflow", label: "가용현금", icon: CalendarRange },
] as const;

export function LedgerNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="가계부 메뉴" className="mb-6 flex flex-wrap gap-1 rounded-xl bg-muted p-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <IntentPrefetchLink
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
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
