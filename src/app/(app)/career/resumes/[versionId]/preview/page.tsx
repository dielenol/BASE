import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ResumeDocument } from "@/components/career/resume-document";
import { requirePageUser } from "@/modules/auth/page";
import { getCareerWorkspace } from "@/modules/career/repository";

export const metadata: Metadata = { title: "이력서 미리보기" };
export default async function ResumePreviewPage({ params }: { params: Promise<{ versionId: string }> }) {
  const user = await requirePageUser();
  const { versionId } = await params;
  const data = await getCareerWorkspace(user.id);
  const version = data.versions.find((row) => row.id === versionId);
  if (!version) notFound();
  return <><div data-resume-print-hide><PageHeader title={version.name} eyebrow="Career · Resume" description="저장 당시 내용입니다. 인쇄 대화상자에서 PDF로 저장할 수 있습니다." /></div><ResumeDocument content={version.content} printButton /></>;
}
