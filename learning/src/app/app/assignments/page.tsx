import { ArrowRight, ClipboardCheck } from "lucide-react";
import Link from "next/link";

import { PageHeading } from "@learning/components/shared/page-heading";
import { AssignmentHistoryFilters } from "@learning/components/assignments/assignment-history-filters";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLessonById } from "@learning/lib/content/registry";
import { getAssignmentHistory } from "@learning/lib/db/history";
import { learningAssignmentStatusSchema, learningPageSchema } from "@learning/lib/domain/calendar";
import { Pagination } from "@/components/ui/pagination";

export const metadata = { title: "과제" };

export default async function AssignmentsPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const userId = await requireOwnerPage();
  const query = await searchParams;
  const parsedStatus = learningAssignmentStatusSchema.safeParse(query.status);
  const status = parsedStatus.success ? parsedStatus.data : undefined;
  const history = await getAssignmentHistory(userId, { page: learningPageSchema.parse(query.page), status });
  const assignments = history.rows;

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Evidence workflow"
        title="과제와 제출 증거"
        description="assigned → in progress → submitted → needs revision 또는 verified의 제한된 상태 흐름입니다."
      />
      <AssignmentHistoryFilters key={status ?? "all"} status={status} />
      {assignments.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {assignments.map((assignment) => {
            const lesson = getLessonById(assignment.lessonId);
            return (
              <Link
                key={assignment.id}
                href={`/learning/assignments/${assignment.id}`}
              >
                <Card className="h-full bg-card/60 shadow-none transition-colors hover:border-primary/30 hover:bg-card">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between gap-3">
                      <Badge variant="secondary">
                        {assignment.source === "ai" ? "AI 변형" : "기본 실습"}
                      </Badge>
                      <StatusBadge status={assignment.status} />
                    </div>
                    <h2 className="mt-5 font-medium tracking-tight">
                      {assignment.spec.title}
                    </h2>
                    <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                      {assignment.spec.brief}
                    </p>
                    <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-4 text-xs text-muted-foreground">
                      <span>
                        {lesson?.metadata.title ?? assignment.lessonId}
                      </span>
                      <ArrowRight className="size-4" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed bg-transparent shadow-none">
          <CardContent className="flex flex-col items-center p-12 text-center">
            <ClipboardCheck className="size-8 text-muted-foreground" />
            <h2 className="mt-4 font-medium">{status ? "이 상태의 과제가 없습니다" : "아직 시작한 과제가 없습니다"}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              공통 콘텐츠의 각 모듈 두 번째 lesson에서 기본 또는 AI 변형 과제를
              시작하세요.
            </p>
          </CardContent>
        </Card>
      )}
      <Pagination page={history.page} pageCount={history.pageCount} total={history.total} label="과제" hrefForPage={(page) => `/learning/assignments?page=${page}${status ? `&status=${status}` : ""}`} />
    </div>
  );
}
