import type { Metadata } from "next";
import { Suspense } from "react";

import { LearningOverviewCard } from "@/components/learning-overview-card";
import { PageHeader } from "@/components/page-header";
import { ReviewFlow } from "@/components/review-flow";
import {
  WeeklyReviewInsights,
  WeeklyReviewInsightsSkeleton,
} from "@/components/weekly-review-insights";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { getWeeklyReviewWeekStart } from "@/modules/reviews/domain";
import { getWeeklyReviewPageState } from "@/modules/reviews/repository";
import { isProjectReviewDue } from "@/modules/tasks/domain";
import { getReviewTaskCounts, listProjects } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "주간 리뷰" };

export default async function ReviewPage() {
  const user = await requirePageUser();
  const now = new Date();
  const [taskCounts, projectRows, reviewState] = await Promise.all([
    getReviewTaskCounts(user.id),
    listProjects(user.id),
    getWeeklyReviewPageState(user.id),
  ]);
  const currentWeekStart = getWeeklyReviewWeekStart(now, user.timeZone);
  const reviewProjects = projectRows.filter((project) => isProjectReviewDue(project));
  const previewWeekStart = reviewState.activeReview?.weekStart ?? currentWeekStart;
  const currentWeekCompleted = reviewState.history.some(
    (review) => review.weekStart === currentWeekStart,
  );
  const steps = [
    { title: "인박스 비우기", description: "모든 항목의 의미와 다음 행동을 결정합니다.", count: taskCounts.inbox, href: "/inbox" },
    { title: "지연·오늘 확인", description: "마감이 지났거나 오늘 계획된 작업을 다시 약속합니다.", count: taskCounts.today, href: "/tasks?view=today" },
    { title: "대기 작업 확인", description: "후속 연락이 필요한 항목과 기다리는 조건을 확인합니다.", count: taskCounts.waiting, href: "/tasks?view=waiting" },
    { title: "프로젝트 점검", description: "검토 예정 프로젝트를 한 개씩 확인하고 다음 검토일을 갱신합니다.", count: reviewProjects.length, href: "/projects" },
    { title: "언젠가 훑기", description: "지금 시작할 항목과 더 이상 필요 없는 항목을 구분합니다.", count: taskCounts.someday, href: "/tasks?view=someday" },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Weekly reset"
        title="주간 리뷰"
        description="시스템을 정리한 뒤 이번 주 기록과 다음 주 집중 과제를 변경 불가능한 지표와 함께 남깁니다."
        guide={pageGuides.review}
      />
      <div className="mb-6">
        <Suspense fallback={null}>
          <LearningOverviewCard userId={user.id} timeZone={user.timeZone} weekStart={previewWeekStart} />
        </Suspense>
      </div>
      <ReviewFlow
        key={`${reviewState.activeReview?.id ?? "none"}:${reviewState.activeReview?.updatedAt ?? "none"}`}
        steps={steps}
        projects={reviewProjects}
        initialReview={reviewState.activeReview}
        initialHistory={reviewState.history}
        currentWeekStart={currentWeekStart}
        timeZone={user.timeZone}
        insights={reviewState.activeReview || !currentWeekCompleted ? (
          <Suspense fallback={<WeeklyReviewInsightsSkeleton />}>
            <WeeklyReviewInsights
              userId={user.id}
              timeZone={user.timeZone}
              weekStart={previewWeekStart}
              now={now}
            />
          </Suspense>
        ) : null}
      />
    </>
  );
}
