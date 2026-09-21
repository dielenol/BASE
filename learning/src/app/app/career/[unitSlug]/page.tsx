import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CareerStoryForm } from "@learning/components/career/career-story-form";
import { InterviewQuestionList } from "@learning/components/career/interview-question-list";
import {
  GlossaryLauncher,
  GlossaryProvider,
} from "@learning/components/learning/glossary-explorer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  getAdjacentCareerUnits,
  getCareerUnitBySlug,
} from "@learning/lib/career/registry";
import { getInterviewQuestionsByArea } from "@learning/lib/career/question-index";
import { careerStoryPrompts } from "@learning/lib/career/story-prompts";
import { lessons } from "@learning/lib/content/registry";
import {
  getCareerEvidenceSources,
  getCareerStories,
} from "@learning/lib/db/career-queries";
import { getLearningCalendar } from "@learning/lib/db/history";

type CareerUnitPageProps = { params: Promise<{ unitSlug: string }> };

export async function generateMetadata({
  params,
}: CareerUnitPageProps): Promise<Metadata> {
  const unit = getCareerUnitBySlug((await params).unitSlug);
  return unit
    ? { title: unit.metadata.title, description: unit.metadata.summary }
    : {};
}

export default async function CareerUnitPage({ params }: CareerUnitPageProps) {
  const userId = await requireOwnerPage();
  const { unitSlug } = await params;
  const unit = getCareerUnitBySlug(unitSlug);
  if (!unit) notFound();

  const adjacent = getAdjacentCareerUnits(unit.metadata.id);
  const showEvidenceBank = unit.metadata.kind === "evidence";
  const showQuestionIndex = unit.metadata.kind === "index";

  const [stories, sources, calendar] = await Promise.all([
    showEvidenceBank ? getCareerStories(userId) : Promise.resolve([]),
    showEvidenceBank
      ? getCareerEvidenceSources(userId)
      : Promise.resolve({ submissions: [], weeklyReviews: [] }),
    getLearningCalendar(userId),
  ]);
  const storyByPrompt = new Map(
    stories.map((story) => [story.promptId, story]),
  );
  const lessonSlugById = Object.fromEntries(
    lessons.map((lesson) => [lesson.metadata.id, lesson.metadata.slug]),
  );

  return (
    <GlossaryProvider>
      <div className="mx-auto max-w-4xl">
        <Link
          href="/learning/career"
          className="mb-7 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> 이직 준비
        </Link>

        <header className="border-b border-border pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Career</Badge>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock3 className="size-3.5" /> {unit.metadata.estimatedMinutes}분
            </span>
          </div>
          <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
            {unit.metadata.title}
          </h1>
          <p className="mt-4 text-base leading-7 text-muted-foreground">
            {unit.metadata.summary}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {unit.metadata.outcomes.map((outcome) => (
              <li
                key={outcome}
                className="flex gap-2 text-sm text-muted-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                {outcome}
              </li>
            ))}
          </ul>
          <GlossaryLauncher className="mt-6 sm:max-w-xs" />
        </header>

        <div className="lesson-prose">
          <unit.Content />
        </div>

        {showEvidenceBank ? (
          <section aria-labelledby="evidence-bank" className="mt-12">
            <Separator className="mb-10" />
            <h2 id="evidence-bank" className="text-2xl font-semibold">
              증거 은행
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              질문마다 여섯 부분을 채웁니다. 저장한 카드는 언제든 다시 고칠 수
              있고, 이 앱 밖으로 나가지 않습니다. 실제 회사 경험을 먼저 사용하되
              회사명·동료 정보·비공개 코드·보상 수치는 제거한 비식별 요약만
              남기세요.
            </p>

            {sources.submissions.length || sources.weeklyReviews.length ? (
              <Card className="mt-6 border-primary/20 bg-card/50">
                <CardHeader>
                  <CardTitle className="text-base">참고할 최근 기록</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm leading-6 text-muted-foreground">
                  {sources.submissions.map((submission) => (
                    <div key={submission.id}>
                      <p className="text-xs font-medium text-foreground">
                        제출 ·{" "}
                        {submission.createdAt.toLocaleDateString("ko-KR", { timeZone: calendar.timeZone })}
                      </p>
                      <p className="mt-1 line-clamp-2">
                        {submission.implementationSummary}
                      </p>
                    </div>
                  ))}
                  {sources.weeklyReviews.map((review) => (
                    <div key={review.id}>
                      <p className="text-xs font-medium text-foreground">
                        주간 회고 · {review.weekStart}
                      </p>
                      <p className="mt-1 line-clamp-2">{review.wins}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : (
              <p className="mt-6 rounded-xl border border-dashed border-border p-5 text-sm leading-6 text-muted-foreground">
                아직 이 앱의 제출과 주간 회고 기록은 없습니다. 이는 보조 재료일
                뿐이며, 경력직에게는 실제 실무 경험을 비식별 형태로 직접
                정리하는 것이 우선입니다.
              </p>
            )}

            <div className="mt-8 space-y-6">
              {careerStoryPrompts.map((prompt) => {
                const saved = storyByPrompt.get(prompt.id);
                return (
                  <Card key={prompt.id} className="bg-card/50">
                    <CardHeader>
                      <div className="flex flex-wrap items-center gap-2">
                        {saved ? (
                          <Badge variant="secondary">작성함</Badge>
                        ) : (
                          <Badge variant="outline">비어 있음</Badge>
                        )}
                      </div>
                      <CardTitle className="mt-2 text-lg leading-7">
                        {prompt.question}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div className="rounded-lg border border-border bg-background/50 p-4">
                        <p className="text-xs font-medium">
                          면접관이 확인하려는 것
                        </p>
                        <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                          {prompt.intent}
                        </p>
                        <p className="mt-3 text-xs font-medium">
                          재료를 찾을 곳
                        </p>
                        <ul className="mt-1.5 grid gap-1">
                          {prompt.evidenceHints.map((hint) => (
                            <li
                              key={hint}
                              className="text-sm leading-6 text-muted-foreground"
                            >
                              · {hint}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <CareerStoryForm
                        promptId={prompt.id}
                        values={saved ?? undefined}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        ) : null}

        {showQuestionIndex ? (
          <section aria-labelledby="question-index" className="mt-12">
            <Separator className="mb-10" />
            <h2 id="question-index" className="text-2xl font-semibold">
              질문 색인
            </h2>
            <p className="mt-3 mb-8 text-sm leading-6 text-muted-foreground">
              먼저 소리 내어 답한 뒤 기준을 확인하세요. 순서를 바꾸면 인출
              연습이 아니라 재인 연습이 됩니다.
            </p>
            <InterviewQuestionList
              groups={getInterviewQuestionsByArea()}
              lessonSlugById={lessonSlugById}
            />
          </section>
        ) : null}

        <Separator className="my-10" />
        <section aria-labelledby="career-resources">
          <h2 id="career-resources" className="text-lg font-medium">
            공식 자료로 더 확인하기
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {unit.metadata.resources.map((resource) => (
              <a
                key={resource.url}
                href={resource.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border p-4 text-sm transition-colors hover:border-primary/25 hover:bg-card"
              >
                {resource.title}
              </a>
            ))}
          </div>
        </section>

        <nav
          aria-label="이전 및 다음 단원"
          className="mt-12 grid gap-3 sm:grid-cols-2"
        >
          {adjacent.previous ? (
            <Button
              asChild
              variant="outline"
              className="h-auto justify-start p-4"
            >
              <Link href={`/learning/career/${adjacent.previous.metadata.slug}`}>
                <ArrowLeft />
                <span className="text-left">
                  <span className="block text-[10px] text-muted-foreground">
                    이전
                  </span>
                  {adjacent.previous.metadata.title}
                </span>
              </Link>
            </Button>
          ) : (
            <span />
          )}
          {adjacent.next ? (
            <Button
              asChild
              variant="outline"
              className="h-auto justify-end p-4"
            >
              <Link href={`/learning/career/${adjacent.next.metadata.slug}`}>
                <span className="text-right">
                  <span className="block text-[10px] text-muted-foreground">
                    다음
                  </span>
                  {adjacent.next.metadata.title}
                </span>
                <ArrowRight />
              </Link>
            </Button>
          ) : null}
        </nav>
      </div>
    </GlossaryProvider>
  );
}
