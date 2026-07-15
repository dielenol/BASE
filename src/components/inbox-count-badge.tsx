"use client";

import { useMemo } from "react";

import { useInboxSync } from "@/components/inbox-sync-provider";
import { Badge } from "@/components/ui/badge";

export function InboxCountBadge({ serverTaskIds }: { serverTaskIds: string[] }) {
  const { pendingTasks } = useInboxSync();
  const serverIds = useMemo(() => new Set(serverTaskIds), [serverTaskIds]);
  const pendingCount = pendingTasks.filter(
    (task) => !task.serverId || !serverIds.has(task.serverId),
  ).length;
  const count = serverTaskIds.length + pendingCount;

  return <Badge variant={count > 0 ? "default" : "secondary"}>{count}개</Badge>;
}
