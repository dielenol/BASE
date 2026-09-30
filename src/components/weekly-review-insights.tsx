import "server-only";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { WeeklyReviewSnapshot } from "@/components/weekly-review-snapshot";
import { getWeeklyReviewPreview } from "@/modules/reviews/repository";
import type { WeeklyReviewSnapshotV1 } from "@/modules/reviews/types";

export async function WeeklyReviewInsights({
  userId,
  timeZone,
  weekStart,
  now,
}: {
  userId: string;
  timeZone: string;
  weekStart: string;
  now: Date;
}) {
  let snapshot: WeeklyReviewSnapshotV1;
  try {
    snapshot = await getWeeklyReviewPreview(userId, timeZone, weekStart, now);
  } catch {
    return (
      <Alert variant="destructive">
        <AlertTitle>인사이트를 불러오지 못했습니다.</AlertTitle>
        <AlertDescription>
          초안은 그대로 유지됩니다. 잠시 후 새로고침한 뒤 다시 완료해주세요.
        </AlertDescription>
      </Alert>
    );
  }
  return <WeeklyReviewSnapshot snapshot={snapshot} />;
}

export function WeeklyReviewInsightsSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-label="주간 지표 불러오는 중">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="space-y-3 rounded-xl bg-muted/50 p-4">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ))}
    </div>
  );
}
