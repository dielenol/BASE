import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PublicCareerCaseView } from "@/components/career/public-portfolio";
import { getPublicCareer } from "@/modules/career/publication";
export default async function CareerCasePage({ params }: { params: Promise<{ slug: string }> }) {
  await connection(); const { slug } = await params; const snapshot = await getPublicCareer("portfolio");
  if (snapshot?.kind !== "portfolio") notFound();
  const content = snapshot.cases.find((entry) => entry.slug === slug);
  if (!content) notFound();
  return <PublicCareerCaseView content={content} />;
}
