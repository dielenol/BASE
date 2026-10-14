import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PublicCareerShell } from "@/components/career/public-shell";
import { getPublicCareer } from "@/modules/career/publication";
export const metadata: Metadata = { robots: { index: false, follow: false }, title: { absolute: "커리어" }, description: "기술 포트폴리오와 이력서" };
export const dynamic = "force-dynamic";
export const revalidate = 0;
export default async function PublicCareerLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const [portfolio, resume] = await Promise.all([getPublicCareer("portfolio"), getPublicCareer("resume")]);
  const name = portfolio?.kind === "portfolio" ? portfolio.profile.name : resume?.kind === "resume" ? resume.resume.name : null;
  if (!name) notFound();
  return <PublicCareerShell name={name} portfolio={Boolean(portfolio)} resume={Boolean(resume)}>{children}</PublicCareerShell>;
}
