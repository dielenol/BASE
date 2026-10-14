import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PublicPortfolioView } from "@/components/career/public-portfolio";
import { getPublicCareer } from "@/modules/career/publication";
export default async function PortfolioPage() {
  await connection(); const snapshot = await getPublicCareer("portfolio");
  if (snapshot?.kind !== "portfolio") notFound();
  return <PublicPortfolioView snapshot={snapshot} />;
}
