import { BookX } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function LessonNotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <BookX className="mx-auto size-9 text-muted-foreground" />
        <h1 className="mt-5 text-2xl font-semibold">
          lesson을 찾을 수 없습니다
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          콘텐츠 registry에 등록된 경로인지 확인해 주세요.
        </p>
        <Button asChild className="mt-6">
          <Link href="/learning/roadmap">커리큘럼으로</Link>
        </Button>
      </div>
    </div>
  );
}
