"use client";

import Link from "next/link";
import { ArchiveRestore } from "lucide-react";
import { useInboxSync } from "@/components/inbox-sync-provider";
import { Button } from "@/components/ui/button";

export function RecoveryIndicator({ calendarCount }: { calendarCount: number }) {
  const { pendingTasks, legacyTasks, storageError } = useInboxSync();
  const count = calendarCount + legacyTasks.length + pendingTasks.filter((task) => task.state === "failed").length;
  if (!count && !storageError) return null;
  return <Button asChild variant="outline" size="sm" className="shrink-0">
    <Link href="/settings/recovery" aria-label={count ? `복구함: 조치 필요 ${count}개` : "복구함: 저장소 확인 필요"}>
      <ArchiveRestore aria-hidden="true" className="size-4" /><span className="hidden sm:inline">복구함</span>{count || "!"}
    </Link>
  </Button>;
}
