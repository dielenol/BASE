import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { GlossaryProvider } from "@learning/components/learning/glossary-explorer";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLessonsForModule } from "@learning/lib/content/registry";
import { curriculumDefinitions } from "@learning/lib/curricula/definitions";
import { roadmapStageHref } from "@learning/lib/curricula/navigation";
import { getWorkshop } from "@learning/lib/workshops/registry";

type WorkshopPageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({
  params,
}: WorkshopPageProps): Promise<Metadata> {
  const workshop = getWorkshop((await params).slug);
  return workshop
    ? { title: workshop.metadata.title, description: workshop.metadata.summary }
    : {};
}

export default async function WorkshopPage({ params }: WorkshopPageProps) {
  await requireOwnerPage();
  const workshop = getWorkshop((await params).slug);
  if (!workshop) notFound();
  const relatedLessons = getLessonsForModule(workshop.metadata.id);
  const isCoding = workshop.metadata.id === "coding-practice";
  const activity = workshop.metadata.id.startsWith("guided-activity-")
    ? workshop.metadata.id.replace("guided-activity-", "competency-")
    : null;
  const returnHref = isCoding ? "/learning/coding-tests" : "/learning/roadmap";
  const returnLabel = isCoding
    ? "코딩 테스트로 돌아가기"
    : "로드맵으로 돌아가기";

  return (
    <GlossaryProvider>
      <div className="mx-auto max-w-4xl space-y-8">
        <Link
          href={returnHref}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> {returnLabel}
        </Link>
        <header className="border-b border-border pb-6">
          <p className="text-sm font-medium text-primary">
            따라 하는 실습 가이드
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            {workshop.metadata.title}
          </h1>
          <p className="mt-4 leading-7 text-muted-foreground">
            {workshop.metadata.summary}
          </p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            예시를 먼저 실행해 결과를 관찰한 뒤, 직접 수행할 단계에서 자신의
            결과물을 만드세요. 이 페이지를 읽는 것만으로 완료 기록이 바뀌지는
            않습니다.
          </p>
        </header>
        <article className="lesson-prose">
          <workshop.Content />
        </article>
        <section
          className="space-y-4 rounded-xl border border-border p-5"
          aria-label="실습 후 기록"
        >
          <h2 className="font-semibold">실습 후 결과 기록</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            실행한 명령 또는 수행한 행동, 실제 결과, 기대와 달랐던 점, 수정 후
            다시 확인한 결과를 남기세요. 실패한 단계는 실패로 기록하고 해당
            단계의 오류 해결 안내로 돌아갑니다.
          </p>
          {relatedLessons.map((lesson) => (
            <Link
              key={lesson.metadata.id}
              href={`/learning/learn/${lesson.metadata.slug}`}
              className="block text-sm text-primary hover:underline"
            >
              {lesson.metadata.title}
              {lesson.assignment ? " · 과제 열고 제출하기" : " · 학습 기록하기"}
            </Link>
          ))}
          {activity ? (
            curriculumDefinitions.flatMap((curriculum) =>
              curriculum.stages.flatMap((stage) =>
                stage.requirements
                  .filter((requirement) => requirement.competencyId === activity)
                  .map((requirement) => (
                    <Link
                      key={requirement.id}
                      href={roadmapStageHref(curriculum.id, stage.id, requirement.id)}
                      className="block text-sm text-primary hover:underline"
                    >
                      {curriculum.title} · 이 활동에 실습 증거 저장
                    </Link>
                  )),
              ),
            )
          ) : (
            <Link
              href={returnHref}
              className="inline-flex text-sm text-primary hover:underline"
            >
              {returnLabel}
            </Link>
          )}
        </section>
      </div>
    </GlossaryProvider>
  );
}
