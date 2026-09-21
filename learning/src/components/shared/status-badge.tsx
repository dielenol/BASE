import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const labels: Record<string, string> = {
  not_started: "시작 전",
  in_progress: "진행 중",
  completed: "완료",
  skipped: "건너뜀",
  assigned: "배정됨",
  submitted: "제출됨",
  needs_revision: "수정 필요",
  verified: "검증 완료",
  attempted: "시도함",
  review_needed: "복습 필요",
  solved: "해결함",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-mono text-[10px] tracking-wide uppercase",
        status === "completed" || status === "verified" || status === "solved"
          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
          : status === "in_progress" ||
              status === "submitted" ||
              status === "attempted"
            ? "border-sky-400/35 bg-sky-400/10 text-sky-800 dark:text-sky-300"
            : status === "needs_revision" || status === "review_needed"
              ? "border-amber-400/35 bg-amber-400/10 text-amber-800 dark:text-amber-300"
              : "text-muted-foreground",
      )}
    >
      {labels[status] ?? status}
    </Badge>
  );
}
