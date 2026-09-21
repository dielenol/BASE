import {
  ArrowRight,
  CalendarDays,
  Clock3,
  Scale,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { WeeklyReviewForm } from "@learning/components/forms/weekly-review-form";
import { LearningWeekPicker } from "@learning/components/learning/learning-week-picker";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { lessonCheckRegistry } from "@learning/lib/content/check-questions";
import { getLessonById, lessons } from "@learning/lib/content/registry";
import {
  getAllLessonCheckAttempts,
  getUserSettings,
  getWeeklyMinutesByActivity,
  getWeeklyStudyMinutes,
} from "@learning/lib/db/queries";
import { getLearningCalendar, getLearningWeeklyReview } from "@learning/lib/db/history";
import { selectedLearningWeek, shiftLearningDate } from "@learning/lib/domain/calendar";
import {
  summarizeCheckMistakes,
  summarizeTrackWeakness,
  type CheckQuestionRef,
} from "@learning/lib/domain/check-mistakes";
import {
  buildStudyBalance,
  findLargestImbalance,
} from "@learning/lib/domain/study-balance";

export const metadata = { title: "주간 회고" };

const trackLabel: Record<string, string> = {
  web: "웹 기초",
  javascript: "JavaScript",
  typescript: "TypeScript",
  react: "React",
  nextjs: "Next.js",
  backend: "서버와 보안",
  database: "데이터베이스",
  quality: "품질과 운영",
  ai: "AI 엔지니어링",
  ax: "AX",
};

const checkQuestionRefs: readonly CheckQuestionRef[] = Object.entries(
  lessonCheckRegistry,
).flatMap(([lessonId, questions]) =>
  questions.map((question) => ({
    id: question.id,
    lessonId,
    prompt: question.prompt,
    correctOptionId: question.correctOptionId,
  })),
);

const trackByLesson = new Map(
  lessons.map((lesson) => [lesson.metadata.id, lesson.metadata.track]),
);

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const userId = await requireOwnerPage();
  const [calendar, query] = await Promise.all([getLearningCalendar(userId), searchParams]);
  const week = selectedLearningWeek(query.week, calendar.today);
  const isCurrentWeek = week === calendar.weekStart;
  const [review, minutes, user, minutesByActivity, checkAttempts] =
    await Promise.all([
      getLearningWeeklyReview(userId, week),
      getWeeklyStudyMinutes(userId, week),
      getUserSettings(userId),
      getWeeklyMinutesByActivity(userId, week),
      getAllLessonCheckAttempts(userId),
    ]);

  const currentReview = review;
  const balance = buildStudyBalance(
    user?.weeklyGoalMinutes ?? 900,
    minutesByActivity,
  );
  const imbalance = findLargestImbalance(balance);
  const mistakes = summarizeCheckMistakes(checkAttempts, checkQuestionRefs);
  const unresolved = mistakes.filter((stat) => stat.missedOnLatest);
  const weakTracks = summarizeTrackWeakness(mistakes, trackByLesson);

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Weekly review"
        title="속도보다 학습의 방향을 조정합니다"
        description="선택한 주의 시간 배분과 누적 오답을 먼저 보여 줍니다. 성과는 남긴 증거로, 장애물은 재현 가능한 상황으로 기록하고 지난 회고도 다시 확인하세요."
      />

      <LearningWeekPicker key={week} week={week} currentWeek={calendar.weekStart} today={calendar.today} />
      <p className="text-sm text-muted-foreground">{week} ~ {shiftLearningDate(week, 6)} · {calendar.timeZone} 기준</p>

      <section className="grid gap-4 sm:grid-cols-3">
        <ReviewMetric
          icon={Clock3}
          label={isCurrentWeek ? "이번 주 학습" : "선택한 주 학습"}
          value={`${minutes}분`}
        />
        <ReviewMetric icon={CalendarDays} label="회고 주차" value={week} />
        <ReviewMetric
          icon={Sparkles}
          label="에너지"
          value={currentReview ? `${currentReview.energyScore} / 5` : "기록 전"}
        />
      </section>

      <Card className="bg-card/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="size-4 text-primary" /> 시간 배분 실적
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm leading-6 text-muted-foreground">
            목표 {user?.weeklyGoalMinutes ?? 900}분을 기본 학습 리듬인 이론 4 ·
            독립 실습 3 · 앱 구현 6 · 회고 2 비율로 나눈 값과 비교합니다. 이
            지표는 활동 유형만 보여 주며, 공통 학습 시간을 두 커리큘럼의 70:30
            실적으로 임의 추정하지 않습니다.
          </p>
          <ul className="grid gap-4">
            {balance.map((row) => (
              <li key={row.type}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{row.label}</span>
                  <span className="text-muted-foreground">
                    {row.actualMinutes}분 / 목표 {row.targetMinutes}분
                    {row.deltaMinutes === 0
                      ? ""
                      : row.deltaMinutes > 0
                        ? ` · +${row.deltaMinutes}분`
                        : ` · ${row.deltaMinutes}분`}
                  </span>
                </div>
                <Progress
                  value={Math.min(row.percent, 100)}
                  className="mt-2"
                  aria-label={`${row.label} 목표 대비 ${row.percent}%`}
                />
              </li>
            ))}
          </ul>
          {imbalance ? (
            <p className="rounded-lg border border-primary/20 bg-primary/6 p-4 text-sm leading-6">
              {imbalance.deltaMinutes < 0 ? (
                <>
                  {isCurrentWeek ? "이번 주는" : "선택한 주는"} <strong>{imbalance.label}</strong>이 목표보다{" "}
                  {Math.abs(imbalance.deltaMinutes)}분 부족합니다. 다음 주
                  계획에 이 유형의 검증 가능한 산출물을 하나 넣으세요.
                </>
              ) : (
                <>
                  네 유형 모두 목표를 채웠고 <strong>{imbalance.label}</strong>
                  에 가장 많이 썼습니다. 초과분이 다른 유형을 밀어내지
                  않았는지만 확인하세요.
                </>
              )}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="bg-card/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TriangleAlert className="size-4 text-primary" /> 누적 오답
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {mistakes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm leading-6 text-muted-foreground">
              아직 틀린 확인 문제가 없습니다. 레슨의 확인 문제를 풀면 반복해서
              틀리는 문항과 영역이 여기에 모입니다.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {weakTracks.map((entry) => (
                  <Badge
                    key={entry.track}
                    variant={entry.unresolvedCount > 0 ? "default" : "outline"}
                  >
                    {trackLabel[entry.track] ?? entry.track} · 오답{" "}
                    {entry.wrongCount}
                    {entry.unresolvedCount > 0
                      ? ` · 미해결 ${entry.unresolvedCount}`
                      : ""}
                  </Badge>
                ))}
              </div>

              <div>
                <h3 className="text-sm font-medium">
                  아직 못 맞힌 문항 {unresolved.length}개
                </h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  가장 최근 시도에서도 틀린 문항입니다. 누적 오답 횟수보다 이
                  목록이 먼저입니다.
                </p>
                {unresolved.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                    최근 시도에서는 모두 맞혔습니다. 아래는 과거에 틀렸던
                    기록입니다.
                  </p>
                ) : (
                  <ul className="mt-3 grid gap-2">
                    {unresolved.slice(0, 6).map((stat) => (
                      <MistakeRow key={stat.questionId} stat={stat} />
                    ))}
                  </ul>
                )}
              </div>

              {mistakes.some((stat) => !stat.missedOnLatest) ? (
                <div>
                  <h3 className="text-sm font-medium">한 번이라도 틀린 문항</h3>
                  <ul className="mt-3 grid gap-2">
                    {mistakes
                      .filter((stat) => !stat.missedOnLatest)
                      .slice(0, 4)
                      .map((stat) => (
                        <MistakeRow key={stat.questionId} stat={stat} />
                      ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
        <Card className="bg-card/60">
          <CardHeader>
            <CardTitle className="text-lg">{isCurrentWeek ? "이번 주 체크인" : "지난 주 체크인"}</CardTitle>
          </CardHeader>
          <CardContent>
            <WeeklyReviewForm
              key={week}
              weekStart={week}
              currentWeek={calendar.weekStart}
              defaults={
                currentReview
                  ? {
                      wins: currentReview.wins,
                      blockers: currentReview.blockers,
                      nextPlan: currentReview.nextPlan,
                      energyScore: currentReview.energyScore,
                      updatedAt: currentReview.updatedAt.toISOString(),
                    }
                  : undefined
              }
            />
          </CardContent>
        </Card>
        <Card className="h-fit bg-card/45 shadow-none">
          <CardHeader>
            <CardTitle className="text-base">좋은 회고의 질문</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4 text-sm leading-6 text-muted-foreground">
              <li>
                <span className="text-foreground">설명</span> · 이번 주 개념을
                예시 없이 말할 수 있는가?
              </li>
              <li>
                <span className="text-foreground">증거</span> · 다른 사람이
                테스트를 재현할 수 있는가?
              </li>
              <li>
                <span className="text-foreground">원인</span> · 막힘이 지식,
                가정, 도구 중 어디에 있었는가?
              </li>
              <li>
                <span className="text-foreground">범위</span> · 다음 주 목표는
                한 주 안에 검증 가능한가?
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MistakeRow({
  stat,
}: {
  stat: {
    questionId: string;
    lessonId: string;
    prompt: string;
    attemptCount: number;
    wrongCount: number;
  };
}) {
  const lesson = getLessonById(stat.lessonId);

  return (
    <li className="rounded-lg border border-border bg-background/50 p-4">
      <p className="text-sm leading-6">{stat.prompt}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {lesson?.metadata.title ?? stat.lessonId} · {stat.attemptCount}회 중{" "}
          {stat.wrongCount}회 오답
        </span>
        {lesson ? (
          <Button asChild size="sm" variant="outline">
            <Link
              href={`/learning/learn/${lesson.metadata.slug}#lesson-check-heading`}
            >
              다시 풀기 <ArrowRight />
            </Link>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function ReviewMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock3;
  label: string;
  value: string;
}) {
  return (
    <Card className="bg-card/60 shadow-none">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{label}</span>
          <Icon className="size-4 text-primary" />
        </div>
        <p className="mt-4 text-lg font-medium">{value}</p>
      </CardContent>
    </Card>
  );
}
