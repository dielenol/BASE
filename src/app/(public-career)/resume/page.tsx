import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ResumeDocument } from "@/components/career/resume-document";
import { getPublicCareer } from "@/modules/career/publication";
export default async function PublicResumePage() {
  await connection(); const snapshot = await getPublicCareer("resume");
  if (snapshot?.kind !== "resume") notFound();
  return <ResumeDocument content={snapshot.resume} printButton />;
}
