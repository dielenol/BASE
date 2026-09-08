import Link from "next/link";
import { BookOpen, ArrowRight } from "lucide-react";

export function WorkshopLink({
  id,
  title = "이 과제를 시작하는 단계별 실습",
}: {
  id: string;
  title?: string;
}) {
  return (
    <div className="rounded-xl border border-primary/25 bg-primary/5 p-5">
      <Link
        href={`/learning/workshops/${id}`}
        className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
      >
        <BookOpen className="size-4" aria-hidden="true" />
        {title}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        필요한 개념부터 준비할 파일, 실행 순서, 정상 결과와 오류 해결, 직접 남길
        결과물까지 따라갑니다.
      </p>
    </div>
  );
}
