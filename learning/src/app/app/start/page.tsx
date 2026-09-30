import Link from "next/link";
import { ArrowRight, BookOpen, ChevronDown, CircleCheck, ExternalLink, TriangleAlert } from "lucide-react";

import { OnboardingChecklistForm } from "@learning/components/forms/onboarding-checklist-form";
import { OnboardingCode } from "@learning/components/learning/onboarding-code";
import { OnboardingLessonSections } from "@learning/components/learning/onboarding-lesson-sections";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getUserSettings } from "@learning/lib/db/queries";
import { onboardingLessons } from "@learning/lib/onboarding/guide";

export const metadata = { title: "Week 0 시작 준비" };

export default async function StartPage() {
  const userId = await requireOwnerPage();
  const user = await getUserSettings(userId);

  return (
    <div className="min-w-0 space-y-8">
      <PageHeading
        eyebrow="Week 0 · 처음부터 따라 하는 준비 수업"
        title="뜻을 이해하고, 한 단계씩 직접 해 봅니다"
        description="터미널 준비부터 Git, 데이터베이스, 앱 검사, 작은 기능 계획까지. 각 단계에서 개념을 먼저 읽고, 실습한 결과를 예시와 비교하세요. 처음 보는 용어를 이미 안다고 가정하지 않습니다."
      />

      <Card className="learning-callout border-primary/20 bg-card/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <BookOpen className="size-5 text-primary" aria-hidden /> 이 수업을
            사용하는 방법
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            이 페이지는 이미 갖춰야 할 능력을 시험하는 입장 조건이 아닙니다.
            여기서 처음 배우고 연습할 내용입니다. 설치 시간을 제외하고 약 2시간,
            한 번에 끝내기보다 1~2단계씩 나누어 진행해도 됩니다.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              각 장의 ‘먼저 이해할 말’을 읽고, 아래 실습을 위에서부터
              진행합니다.
            </li>
            <li>
              ‘어디에서’와 ‘예상 결과’를 확인합니다. 코드 블록은 복사할 수
              있습니다.
            </li>
            <li>
              막히면 바로 아래 ‘막혔을 때’를 읽습니다. 해결 전에는 완료로
              표시하지 않습니다.
            </li>
            <li>
              개인 메모에 결과를 남기고 마지막 자가 확인에서 해당 실습을
              체크합니다.
            </li>
          </ol>
          <p className="rounded-lg bg-background/60 p-4">
            준비 완료 체크는 직접 한 실습을 기억하기 위한 기록입니다. 앱이 내
            터미널 결과나 메모를 자동으로 검사하거나 실력을 인증하지는 않습니다.
            체크하지 않아도 다른 수업을 읽을 수 있습니다.
          </p>
          <nav
            aria-label="Week 0 수업 목차"
            className="grid gap-2 sm:grid-cols-2"
          >
            {onboardingLessons.map((lesson, index) => (
              <a
                key={lesson.id}
                href={`#week0-${lesson.id}`}
                className="rounded-lg border border-border px-4 py-3 text-foreground hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="mr-2 font-mono text-primary">
                  {index + 1}.
                </span>
                {lesson.title}
                <span className="mt-1 block pl-5 text-xs text-muted-foreground">
                  {lesson.duration}
                </span>
              </a>
            ))}
            <a
              href="#week0-checklist"
              className="flex items-center gap-2 rounded-lg border border-border px-4 py-3 hover:border-primary/40"
            >
              실습 후 자가 확인 <ArrowRight className="size-4" aria-hidden />
            </a>
          </nav>
          <p className="text-xs">
            준비물: 이 프로젝트 폴더, 코드 편집기, 터미널, 브라우저, 개인 메모.
            명령은 macOS(zsh/bash)·Linux bash 기준이며 Windows는 WSL에서
            진행합니다. 필요한 도구의 설치 링크는 1단계에 있습니다.
          </p>
        </CardContent>
      </Card>

      <OnboardingLessonSections>
        {onboardingLessons.map((lesson, index) => (
          <details
            key={lesson.id}
            open={index === 0}
            // A URL fragment can make the browser open this before hydration.
            suppressHydrationWarning
            className="group min-w-0 rounded-xl border border-border bg-card/60"
          >
            <summary className="flex cursor-pointer list-none items-start gap-3 rounded-xl p-5 focus-visible:outline-2 focus-visible:outline-primary sm:p-6 [&::-webkit-details-marker]:hidden">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-sm text-primary">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-primary">{lesson.title}</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {lesson.duration} · 제목을 눌러 펼치거나 접을 수 있습니다
                </p>
              </div>
              <ChevronDown
                className="mt-1 size-5 shrink-0 text-muted-foreground group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div
              id={`week0-${lesson.id}`}
              className="scroll-mt-24 md:scroll-mt-6 space-y-7 border-t border-border p-5 sm:p-6"
            >
              <p className="text-sm leading-7">{lesson.goal}</p>
              <section
                aria-label={`${index + 1}단계 개념 설명`}
                data-learning-tone="concept"
                className="learning-callout rounded-xl border p-4 sm:p-5"
              >
                <h3 className="learning-callout-title mb-4 font-semibold">먼저 이해할 말</h3>
                <dl className="space-y-4 text-sm leading-7">
                  {lesson.concepts.map((concept) => (
                    <div key={concept.term}>
                      <dt className="learning-callout-title font-medium">
                        {concept.term}
                      </dt>
                      <dd className="mt-1 text-muted-foreground">
                        {concept.meaning}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
              <ol
                className="space-y-7"
                aria-label={`${index + 1}단계 실습 순서`}
              >
                {lesson.steps.map((step, stepIndex) => (
                  <li
                    key={step.id}
                    id={`week0-${lesson.id}-${step.id}`}
                    className="min-w-0 scroll-mt-24 md:scroll-mt-6 space-y-3 border-t border-border pt-6 first:border-t-0 first:pt-0"
                  >
                    <h3 className="font-semibold text-primary">
                      {index + 1}-{stepIndex + 1}. {step.title}
                    </h3>
                    <p className="text-xs leading-6 text-(--learning-concept)">
                      <strong>어디에서:</strong> {step.where}
                    </p>
                    <p className="text-sm leading-7 text-muted-foreground">
                      {step.instruction}
                    </p>
                    {step.command ? (
                      <OnboardingCode
                        code={step.command}
                        label={`${index + 1}-${stepIndex + 1} ${step.language === "text" ? "작성 틀" : "명령"}`}
                      />
                    ) : null}
                    <div className="space-y-3 text-sm leading-7">
                      <p data-learning-tone="success" className="learning-callout rounded-lg border p-4">
                        <strong className="learning-callout-title mb-1 flex items-center gap-2">
                          <CircleCheck className="size-4 shrink-0" aria-hidden /> 예상 결과
                        </strong>
                        {step.expected}
                      </p>
                      <p data-learning-tone="warning" className="learning-callout rounded-lg border p-4 text-muted-foreground">
                        <strong className="learning-callout-title mb-1 flex items-center gap-2">
                          <TriangleAlert className="size-4 shrink-0" aria-hidden /> 막혔을 때
                        </strong>
                        {step.recovery}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <div data-learning-tone="success" className="learning-callout rounded-lg border p-4 text-sm leading-7">
                <h3 className="learning-callout-title font-semibold">
                  이 단계에서 남길 기록
                </h3>
                <p className="mt-2">{lesson.evidence}</p>
              </div>
              {lesson.resources.length ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">
                    더 읽기 · 어디를 읽을지도 함께 확인하세요
                  </h3>
                  {lesson.resources.map((resource) => (
                    <div
                      key={resource.url}
                      className="rounded-lg border border-border p-4 text-sm leading-6"
                    >
                      <a
                        href={resource.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-primary underline underline-offset-4"
                      >
                        {resource.title}
                        <ExternalLink className="size-3" aria-hidden />
                        <span className="sr-only">(새 탭)</span>
                      </a>
                      <p className="mt-2 text-muted-foreground">
                        {resource.reading}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
              <a
                href={
                  index < onboardingLessons.length - 1
                    ? `#week0-${onboardingLessons[index + 1]!.id}`
                    : "#week0-checklist"
                }
                className="inline-flex items-center gap-2 text-sm text-primary underline underline-offset-4"
              >
                {index < onboardingLessons.length - 1
                  ? "다음 단계로 이동"
                  : "실습 후 자가 확인으로 이동"}
                <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>
          </details>
        ))}
      </OnboardingLessonSections>

      <Card
        id="week0-checklist"
        data-learning-tone="success"
        className="learning-callout scroll-mt-24 md:scroll-mt-6 border-primary/20 bg-card/60"
      >
        <CardHeader>
          <CardTitle className="learning-callout-title text-lg">
            실습 후 자가 확인 · 무엇을 했는지 기록하기
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm leading-7 text-muted-foreground">
            아래 네 항목은 위 다섯 수업의 결과를 묶은 것입니다. 설명을 읽기만 한
            상태라면 먼저 ‘실습으로 돌아가기’에서 직접 해 보세요. 체크 후 ‘Week
            0 완료 기록’을 누르면 완료 여부가 계정에 저장됩니다. 제출 전 체크는
            새로고침하면 초기화됩니다.
          </p>
          <OnboardingChecklistForm
            completed={Boolean(user?.onboardingCompletedAt)}
          />
          <Link
            href="/learning/roadmap"
            className="inline-flex items-center gap-2 text-sm text-primary underline underline-offset-4"
          >
            커리큘럼으로 이동
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
