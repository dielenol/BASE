"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  unstable_retry?: () => void;
}) {
  useEffect(() => {
    console.error("app_render_error", {
      digest: error.digest,
      errorName: error.name,
    });
  }, [error]);
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div className="max-w-md">
        <AlertTriangle className="mx-auto size-9 text-destructive" />
        <h1 className="mt-5 text-2xl font-semibold">
          학습 데이터를 불러오지 못했습니다
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          잠시 후 다시 시도하세요. 로컬 환경이라면 PostgreSQL 실행 여부와
          DATABASE_URL을 확인해 주세요.
        </p>
        <Button className="mt-6" onClick={unstable_retry ?? reset}>
          <RotateCcw /> 다시 시도
        </Button>
      </div>
    </div>
  );
}
