import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicCareerCaseView, PublicPortfolioView } from "@/components/career/public-portfolio";
import { selectSavedCareerCases } from "@/components/career/preview-selection";
import { PageHeader } from "@/components/page-header";
import { requirePageUser } from "@/modules/auth/page";
import { getCareerWorkspace, publicProfile } from "@/modules/career/repository";
import { projectPublicCase } from "@/modules/career/publication";
import { careerIdSchema } from "@/modules/career/schemas";
import type { PublicPortfolio } from "@/modules/career/types";

export const metadata: Metadata = { title: "포트폴리오 비공개 미리보기" };
export default async function PortfolioPreviewPage({ searchParams }: { searchParams: Promise<{ caseIds?: string | string[] }> }) {
  const user = await requirePageUser();
  const [{ caseIds }, data] = await Promise.all([searchParams, getCareerWorkspace(user.id)]);
  if (caseIds !== undefined && typeof caseIds !== "string") notFound();
  const ids = caseIds === undefined ? data.profile.featuredCaseIds : caseIds.split(",");
  if (!ids.every((id) => careerIdSchema.safeParse(id).success)) notFound();
  const selected = selectSavedCareerCases(data.cases, ids);
  if (!selected) notFound();
  const snapshot: PublicPortfolio = { kind: "portfolio", profile: publicProfile(data.profile.content), cases: selected.map((entry) => projectPublicCase(entry.content)) };
  return <><PageHeader eyebrow="Career · Preview" title="포트폴리오 미리보기" description="현재 저장된 소개와 선택한 사례를 확인합니다. 본인만 볼 수 있으며 공개 발행은 수행하지 않습니다. 저장하지 않은 수정은 포함되지 않습니다." /><div className="mx-auto max-w-5xl space-y-12"><PublicPortfolioView snapshot={snapshot} imageAccess="private" /><div className="space-y-14 border-t pt-12">{snapshot.cases.map((content) => <PublicCareerCaseView key={content.slug} content={content} imageAccess="private" />)}</div></div></>;
}
