import type { Metadata } from "next";
import { CareerWorkspace } from "@/components/career/career-workspace";
import { requirePageUser } from "@/modules/auth/page";
import { getCareerWorkspace } from "@/modules/career/repository";
export const metadata: Metadata = { title: "커리어" };
export default async function CareerPage({ searchParams }: { searchParams: Promise<{ tab?: string; caseId?: string; resumeId?: string; applicationId?: string }> }) {
  const user = await requirePageUser();
  await searchParams;
  const data = await getCareerWorkspace(user.id);
  return <CareerWorkspace initialData={data} />;
}
