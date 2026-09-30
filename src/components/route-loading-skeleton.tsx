import { Loader2 } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function RouteLoadingSkeleton({ className }: { className?: string }) {
  return (
    <div
      data-route-loading="true"
      aria-busy="true"
      aria-live="polite"
      className={className}
    >
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-[min(28rem,75vw)]" />
        </div>
        <div className="flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span role="status">페이지 불러오는 중</span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Card key={index} className={index === 0 ? "py-0 lg:col-span-2" : "py-0"}>
            <CardContent className="space-y-4 p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
