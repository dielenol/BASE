import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResumeDocument } from "@/components/career/resume-document";
import { PublicCareerCaseView, PublicPortfolioView } from "@/components/career/public-portfolio";
import { PageHeader } from "@/components/page-header";
import { requirePageUser } from "@/modules/auth/page";
import { getCareerWorkspace } from "@/modules/career/repository";
import { careerIdSchema, safeCareerUrlSchema } from "@/modules/career/schemas";

export const metadata: Metadata = { title: "제출 자료 확인" };
export default async function CareerSubmissionPage({ params }: { params: Promise<{ applicationId: string }> }) {
  const user = await requirePageUser();
  const { applicationId } = await params;
  if (!careerIdSchema.safeParse(applicationId).success) notFound();
  const data = await getCareerWorkspace(user.id);
  const application = data.applications.find((entry) => entry.id === applicationId);
  if (!application?.submission) notFound();
  const submission = application.submission;
  const safeSubmittedUrl = submission.submittedUrl && safeCareerUrlSchema.safeParse(submission.submittedUrl).success ? submission.submittedUrl : "";
  return <><div data-resume-print-hide><PageHeader eyebrow="Career · Submission" title={`${application.company} 제출 자료`} description="제출 당시 고정한 이력서와 포트폴리오입니다. 현재 초안을 수정해도 이 기록의 내용은 유지됩니다." /><dl className="mb-8 grid gap-3 rounded-xl border bg-muted/30 p-4 text-sm sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">이력서 버전</dt><dd className="mt-1 break-words">{submission.resumeName}</dd></div><div><dt className="text-xs text-muted-foreground">제출 기록 시각</dt><dd className="mt-1">{new Date(submission.submittedAt).toLocaleString("ko-KR")}</dd></div>{submission.fileName && <div><dt className="text-xs text-muted-foreground">제출 파일 이름</dt><dd className="mt-1 break-words">{submission.fileName}</dd></div>}{submission.submittedUrl && <div><dt className="text-xs text-muted-foreground">제출 URL</dt><dd className="mt-1 break-all">{safeSubmittedUrl ? <a href={safeSubmittedUrl} target="_blank" rel="noopener noreferrer" className="underline">{submission.submittedUrl}</a> : submission.submittedUrl}</dd></div>}</dl></div><ResumeDocument content={submission.resume} printButton />{submission.portfolio && <div data-resume-print-hide className="mx-auto mt-14 max-w-5xl space-y-12 border-t pt-12"><h2 className="font-heading text-2xl font-semibold">함께 제출한 포트폴리오</h2><PublicPortfolioView snapshot={submission.portfolio} imageAccess="private" /><div className="space-y-14 border-t pt-12">{submission.portfolio.cases.map((content) => <PublicCareerCaseView key={content.slug} content={content} imageAccess="private" />)}</div></div>}</>;
}
