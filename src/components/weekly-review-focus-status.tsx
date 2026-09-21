import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { WeeklyReviewPayload } from "@/modules/reviews/types";

export function WeeklyReviewFocusStatus({ review }: { review: WeeklyReviewPayload }) {
  return <ol className="space-y-2">{review.focusItems.map((item, index) => {
    const taskId = review.focusTaskIds?.[index];
    const task = review.focusTasks?.find((candidate) => candidate.id === taskId);
    const available = task && !task.deleted;
    return <li key={index} className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 break-words">{index + 1}. {item}</span>{taskId ? <><Badge variant={available && task.status === "done" ? "secondary" : "outline"}>{!available ? "작업 삭제됨" : task.status === "done" ? "달성" : task.status === "canceled" ? "취소됨" : "진행 중"}</Badge>{available && <Link href={`/tasks?taskId=${taskId}`} className="text-xs underline underline-offset-4">작업 확인</Link>}</> : <Badge variant="outline">연결 없음</Badge>}</li>;
  })}</ol>;
}
