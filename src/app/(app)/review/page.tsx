import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { ReviewFlow } from "@/components/review-flow";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { isProjectReviewDue } from "@/modules/tasks/domain";
import { listProjects, listTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "주간 리뷰" };

export default async function ReviewPage() {
  const user = await requirePageUser();
  const [inbox, overdue, waiting, someday, projectRows] = await Promise.all([
    listTasks(user.id, { view: "inbox", limit: 200 }),
    listTasks(user.id, { view: "today", limit: 200 }),
    listTasks(user.id, { view: "waiting", limit: 200 }),
    listTasks(user.id, { view: "someday", limit: 200 }),
    listProjects(user.id),
  ]);
  const reviewProjects = projectRows.filter((project) => isProjectReviewDue(project));
  const steps = [
    { title: "인박스 비우기", description: "모든 항목의 의미와 다음 행동을 결정합니다.", count: inbox.length, href: "/inbox" },
    { title: "지연·오늘 확인", description: "마감이 지났거나 오늘 계획된 작업을 다시 약속합니다.", count: overdue.length, href: "/tasks?view=today" },
    { title: "대기 작업 확인", description: "후속 연락이 필요한 항목과 기다리는 조건을 확인합니다.", count: waiting.length, href: "/tasks?view=waiting" },
    { title: "프로젝트 점검", description: "검토 예정 프로젝트를 한 개씩 확인하고 다음 검토일을 갱신합니다.", count: reviewProjects.length, href: "/projects" },
    { title: "언젠가 훑기", description: "지금 시작할 항목과 더 이상 필요 없는 항목을 구분합니다.", count: someday.length, href: "/tasks?view=someday" },
  ];
  return (
    <>
      <PageHeader eyebrow="Weekly reset" title="주간 리뷰" description="인박스부터 프로젝트와 언젠가 목록까지 순서대로 시스템을 다시 신뢰할 수 있게 만듭니다." guide={pageGuides.review} />
      <ReviewFlow steps={steps} projects={reviewProjects} />
    </>
  );
}
