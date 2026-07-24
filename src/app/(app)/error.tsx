"use client";

import { House, RefreshCw, Settings, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function AppError({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardContent className="grid justify-items-center gap-4 p-8 text-center">
        <div className="grid size-12 place-items-center rounded-2xl bg-destructive/10">
          <TriangleAlert className="size-5 text-destructive" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">화면을 불러오지 못했습니다</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            입력한 내용은 그대로 두고 잠시 후 다시 시도해보세요. 계속 문제가 생기면 오늘 화면이나 설정으로 안전하게 이동할 수 있습니다.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={unstable_retry}>
            <RefreshCw />
            다시 시도
          </Button>
          <Button variant="outline" asChild>
            <Link href="/today">
              <House />
              오늘로 이동
            </Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/settings">
              <Settings />
              설정
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
