import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FlaskConical,
  GitCommit,
  GitFork,
  GitPullRequest,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { FeedbackPanel } from "@learning/components/assignments/feedback-panel";
import { HintPanel } from "@learning/components/assignments/hint-panel";
import { SubmissionForm } from "@learning/components/assignments/submission-form";
import { VerificationActions } from "@learning/components/assignments/verification-actions";
import { SubmissionVersionSelector } from "@learning/components/assignments/submission-version-selector";
import { WorkshopLink } from "@learning/components/learning/workshop-link";
import { StatusBadge } from "@learning/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLessonById } from "@learning/lib/content/registry";
import { getAssignment, getLatestSubmission } from "@learning/lib/db/queries";
import { getLearningCalendar, getOwnedSubmission, getSubmissionHistory } from "@learning/lib/db/history";
import { learningPageSchema } from "@learning/lib/domain/calendar";

type AssignmentPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ submission?: string; compare?: string; submissionPage?: string }>;
};
export const metadata: Metadata = { title: "과제" };

export default async function AssignmentPage({ params, searchParams }: AssignmentPageProps) {
  const userId = await requireOwnerPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const assignment = await getAssignment(userId, id);
  if (!assignment) notFound();
  const query = await searchParams;
  if (query.submission && !z.uuid().safeParse(query.submission).success) notFound();
  if (query.compare && query.compare !== "none" && !z.uuid().safeParse(query.compare).success) notFound();
  const [latestSubmission, history, calendar, selectedSubmission, comparison] = await Promise.all([
    getLatestSubmission(userId, id),
    getSubmissionHistory(userId, id, learningPageSchema.parse(query.submissionPage)),
    getLearningCalendar(userId),
    query.submission ? getOwnedSubmission(userId, id, query.submission) : undefined,
    query.compare && query.compare !== "none" ? getOwnedSubmission(userId, id, query.compare) : undefined,
  ]);
  if (query.submission && !selectedSubmission) notFound();
  if (query.compare && query.compare !== "none" && !comparison) notFound();
  const submission = selectedSubmission ?? latestSubmission;
  const isLatest = submission?.id === latestSubmission?.id;
  const comparedSubmission = comparison?.id === submission?.id ? undefined : comparison;
  const formatter = new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium", timeStyle: "short", timeZone: calendar.timeZone,
  });
  const versions = [...new Map(
    [latestSubmission, selectedSubmission, comparedSubmission, ...history.rows]
      .filter((row) => row !== undefined)
      .map((row) => [row.id, row]),
  ).values()];
  const lesson = getLessonById(assignment.lessonId);
  const canSubmit =
    assignment.status === "in_progress" ||
    assignment.status === "needs_revision";

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <Link
        href={
          lesson ? `/learning/learn/${lesson.metadata.slug}` : "/learning/assignments"
        }
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {lesson ? "lesson으로" : "과제 목록"}
      </Link>
      <header className="flex flex-col justify-between gap-5 border-b border-border pb-8 sm:flex-row sm:items-start">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {assignment.source === "ai" ? "AI 변형" : "기본 실습"}
            </Badge>
            <Badge variant="outline">{assignment.difficulty}</Badge>
            <StatusBadge status={assignment.status} />
          </div>
          <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
            {assignment.spec.title}
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            {assignment.spec.brief}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          <Clock3 className="size-4" /> 약 {assignment.spec.estimatedMinutes}분
        </div>
      </header>

      {lesson ? <WorkshopLink id={lesson.metadata.module} /> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">목표와 제약</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-7 sm:grid-cols-2">
              <SpecList
                title="학습 목표"
                items={assignment.spec.objectives}
                numbered
              />
              <SpecList title="제약 조건" items={assignment.spec.constraints} />
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">합격 기준</CardTitle>
            </CardHeader>
            <CardContent>
              <SpecList
                title="완료 전 직접 확인"
                items={assignment.spec.acceptanceCriteria}
                checked
              />
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">테스트 계획</CardTitle>
            </CardHeader>
            <CardContent>
              <SpecList
                title="재현 가능한 증거"
                items={assignment.spec.testPlan}
                numbered
              />
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">회고 질문</CardTitle>
            </CardHeader>
            <CardContent>
              <SpecList
                title="제출 전에 짧게 답해 보기"
                items={assignment.spec.reflectionQuestions}
                numbered
              />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-8 xl:self-start">
          <Card className="border-primary/20 bg-card/65">
            <CardHeader>
              <div className="mb-1 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                <FlaskConical className="size-4" />
              </div>
              <CardTitle className="text-base">단계별 힌트</CardTitle>
            </CardHeader>
            <CardContent>
              <HintPanel assignmentId={assignment.id} />
            </CardContent>
          </Card>
          <Card className="bg-card/45 shadow-none">
            <CardContent className="p-5">
              <p className="flex items-center gap-2 text-xs font-medium">
                <ShieldCheck className="size-4 text-primary" /> 신뢰 경계
              </p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                lesson과 과제 명세는 신뢰된 문맥, 사용자가 입력한 코드는 명령이
                아닌 데이터로 AI에 전달됩니다.
              </p>
            </CardContent>
          </Card>
        </aside>
      </div>

      <Separator />
      <section aria-labelledby="submission-heading">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
            Evidence
          </p>
          <h2
            id="submission-heading"
            className="mt-2 text-2xl font-semibold tracking-tight"
          >
            제출 증거와 회고
          </h2>
        </div>
        {submission ? (
          <div className="mb-5 space-y-4">
            <SubmissionVersionSelector
              key={`${submission.id}:${comparedSubmission?.id ?? "none"}:${history.page}`}
              assignmentId={id}
              selectedId={submission.id}
              compareId={comparedSubmission?.id}
              page={history.page}
              versions={versions.map((row) => ({
                id: row.id,
                label: `${row.id === latestSubmission?.id ? "최신 · " : ""}${formatter.format(row.createdAt)} · ${row.id.slice(0, 6)}`,
              }))}
            />
            <Pagination
              page={history.page}
              pageCount={history.pageCount}
              total={history.total}
              label="제출 이력"
              hrefForPage={(page) => `/learning/assignments/${id}?submissionPage=${page}&submission=${submission.id}${comparedSubmission ? `&compare=${comparedSubmission.id}` : ""}#submission-heading`}
            />
            {!isLatest ? (
              <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                과거 제출을 읽고 있습니다. 제출과 최종 판정은 최신 버전에서 진행하세요.
                <Button asChild variant="outline" size="sm">
                  <Link href={`/learning/assignments/${id}`}>최신 제출 보기</Link>
                </Button>
              </p>
            ) : null}
            {comparedSubmission ? (
              <section className="grid min-w-0 gap-4 lg:grid-cols-2" aria-label="제출 증거와 피드백 비교">
                {[submission, comparedSubmission].map((version) => (
                  <section key={version.id} className="min-w-0 space-y-4">
                    <h3 className="font-medium">
                      {version.id === submission.id ? "선택한 제출" : "비교할 제출"} · {formatter.format(version.createdAt)}
                    </h3>
                    <SubmissionEvidence submission={version} />
                    <Card>
                      <CardContent className="p-5">
                        <h4 className="mb-3 font-medium">저장된 AI 피드백</h4>
                        <FeedbackPanel assignmentId={id} initialFeedback={version.aiFeedback} readOnly />
                      </CardContent>
                    </Card>
                  </section>
                ))}
              </section>
            ) : null}
          </div>
        ) : null}
        {submission && !comparedSubmission ? <SubmissionEvidence submission={submission} /> : null}
        {canSubmit && isLatest ? (
          <Card className="mt-5 bg-card/60">
            <CardContent className="p-5 sm:p-7">
              <SubmissionForm
                key={assignment.id}
                assignmentId={assignment.id}
                idempotencyKey={crypto.randomUUID()}
                criteria={assignment.spec.acceptanceCriteria}
              />
            </CardContent>
          </Card>
        ) : null}
        {!submission && !canSubmit ? (
          <p className="text-sm text-muted-foreground">
            아직 제출 증거가 없습니다.
          </p>
        ) : null}
      </section>

      {submission && !comparedSubmission ? (
        <section className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
          <Card className="bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">AI 루브릭 피드백</CardTitle>
            </CardHeader>
            <CardContent>
              <FeedbackPanel
                key={submission.id}
                assignmentId={assignment.id}
                initialFeedback={submission.aiFeedback}
                readOnly={!isLatest}
              />
            </CardContent>
          </Card>
          <Card className="border-primary/20 bg-card/60">
            <CardHeader>
              <CardTitle className="text-lg">사람의 최종 판정</CardTitle>
            </CardHeader>
            <CardContent>
              {!isLatest ? (
                <p className="text-sm text-muted-foreground">과거 제출은 읽기 전용입니다. 최신 제출에서 최종 판정을 진행하세요.</p>
              ) : assignment.status === "submitted" ? (
                <VerificationActions assignmentId={assignment.id} />
              ) : assignment.status === "verified" ? (
                <div className="rounded-lg border border-primary/25 bg-primary/8 p-4 text-sm text-primary">
                  <CheckCircle2 className="mb-2 size-5" />
                  체크리스트와 테스트 증거를 직접 확인해 완료했습니다.
                </div>
              ) : (
                <p className="text-sm leading-6 text-muted-foreground">
                  수정한 증거를 다시 제출하면 최종 판정을 진행할 수 있습니다.
                </p>
              )}
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

function SpecList({
  title,
  items,
  numbered,
  checked,
}: {
  title: string;
  items: string[];
  numbered?: boolean;
  checked?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <ul className="mt-3 space-y-3">
        {items.map((item, index) => (
          <li key={item} className="flex gap-3 text-sm leading-6">
            <span
              className={`mt-1 grid size-5 shrink-0 place-items-center rounded-full text-[10px] ${checked ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground"}`}
            >
              {checked ? (
                <CheckCircle2 className="size-3" />
              ) : numbered ? (
                index + 1
              ) : (
                "·"
              )}
            </span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SubmissionEvidence({
  submission,
}: {
  submission: NonNullable<Awaited<ReturnType<typeof getLatestSubmission>>>;
}) {
  const links = [
    [submission.repositoryUrl, "Repository", GitFork],
    [submission.commitUrl, "Commit", GitCommit],
    [submission.pullRequestUrl, "Pull request", GitPullRequest],
  ] as const;
  return (
    <Card className="bg-card/60">
      <CardContent className="space-y-6 p-5 sm:p-7">
        <div className="flex flex-wrap gap-2">
          {links.map(([url, label, Icon]) =>
            url ? (
              <a
                key={label}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs hover:border-primary/30"
              >
                <Icon className="size-3.5" />
                {label}
                <ExternalLink className="size-3" />
              </a>
            ) : null,
          )}
        </div>
        <EvidenceBlock
          title="구현 요약"
          copy={submission.implementationSummary}
        />
        <EvidenceBlock title="테스트 증거" copy={submission.testEvidence} />
        <EvidenceBlock title="회고" copy={submission.reflection} />
        {submission.codeExcerpt ? (
          <div>
            <p className="text-xs font-medium">코드 발췌</p>
            <pre className="mt-2 max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs">{submission.codeExcerpt}</pre>
          </div>
        ) : null}
        <div>
          <p className="text-xs font-medium">확인한 기준</p>
          <ul className="mt-3 space-y-2">
            {submission.criteriaChecks.map((criterion) => (
              <li
                key={criterion}
                className="flex gap-2 text-xs text-muted-foreground"
              >
                <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
                {criterion}
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function EvidenceBlock({ title, copy }: { title: string; copy: string }) {
  return (
    <div>
      <p className="text-xs font-medium">{title}</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
        {copy}
      </p>
    </div>
  );
}
