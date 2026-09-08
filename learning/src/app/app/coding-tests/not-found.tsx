import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function CodingTestNotFound() {
  return (
    <div className="mx-auto max-w-xl py-20 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
        Not found
      </p>
      <h1 className="mt-3 text-3xl font-semibold">
        문제나 단원을 찾을 수 없습니다
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        콘텐츠 registry에 등록된 코딩 테스트 경로인지 확인해 주세요.
      </p>
      <Button asChild variant="outline" className="mt-6">
        <Link href="/learning/coding-tests">
          <ArrowLeft /> 코딩 테스트로
        </Link>
      </Button>
    </div>
  );
}
