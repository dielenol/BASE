"use client";

import { CalendarX2, RefreshCw, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function CalendarError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("Calendar page failed", error);
  }, [error]);

  return (
    <Card className="mx-auto max-w-xl">
      <CardContent className="grid justify-items-center gap-4 p-8 text-center">
        <div className="grid size-12 place-items-center rounded-2xl bg-muted">
          <CalendarX2 className="size-5 text-muted-foreground" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">캘린더를 불러오지 못했습니다</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            일시적인 동기화 또는 네트워크 문제일 수 있습니다. 다시 불러오거나 연결 상태를 확인해주세요.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={unstable_retry}>
            <RefreshCw />
            다시 불러오기
          </Button>
          <Button variant="outline" asChild>
            <Link href="/settings">
              <Settings />
              연결 설정
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
