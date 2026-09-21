"use client";

import { useState } from "react";
import { TaskDetailSheet } from "@/components/task-detail-sheet";
import type { TaskSummary } from "@/modules/tasks/types";

export function TaskDeepLink({ task }: { task: TaskSummary }) {
  const [open, setOpen] = useState(true);
  return <TaskDetailSheet task={task} open={open} onOpenChange={setOpen} />;
}
