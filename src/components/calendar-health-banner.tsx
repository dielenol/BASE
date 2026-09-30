import { AlertTriangle, CloudOff } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { CalendarHealth } from "@/modules/calendar/health";

export function CalendarHealthBanner({
  health,
  timeZone,
  compact = false,
}: {
  health: CalendarHealth;
  timeZone: string;
  compact?: boolean;
}) {
  if (health.status === "healthy") return null;
  const Icon = health.status === "disconnected" ? CloudOff : AlertTriangle;

  return (
    <div
      role="status"
      data-calendar-health={health.status}
      className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950 in-data-[slot=card]:border-transparent! dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <Icon className="size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{health.title}</p>
        {!compact && <p className="mt-0.5 text-xs leading-5 opacity-80">{health.message}</p>}
        {health.lastSyncedAt && (
          <p className="mt-0.5 text-[11px] opacity-70">
            마지막 동기화 {new Intl.DateTimeFormat("ko-KR", {
              dateStyle: "short",
              timeStyle: "short",
              timeZone,
            }).format(new Date(health.lastSyncedAt))}
          </p>
        )}
      </div>
      <Button variant="outline" size="sm" asChild>
        <Link href="/settings">
          {health.status === "permission_lost" ? "권한 다시 연결" : "설정 열기"}
        </Link>
      </Button>
    </div>
  );
}
