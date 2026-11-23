import Link from "next/link";

import { Button } from "@/components/ui/button";
import { languageCourses } from "@learning/lib/languages/registry";
import type { LanguageId } from "@learning/lib/languages/types";

export function LanguageNavigation({ current }: { current?: LanguageId }) {
  return (
    <nav aria-label="언어별 로드맵" className="flex flex-wrap gap-2">
      <Button asChild variant={current ? "outline" : "secondary"} size="content">
        <Link href="/learning/languages" aria-current={current ? undefined : "page"}>언어 학습 홈</Link>
      </Button>
      {languageCourses.map((course) => (
        <Button key={course.id} asChild variant={current === course.id ? "secondary" : "outline"} size="content">
          <Link href={`/learning/languages/${course.id}`} aria-current={current === course.id ? "page" : undefined}>
            {course.name} 로드맵
          </Link>
        </Button>
      ))}
    </nav>
  );
}
