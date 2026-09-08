import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalogLesson } from "../../../lib/lesson-catalog";
import { listLessons } from "../../../lib/frontend-store";
import { requirePageOwner } from "../../../lib/owner";
import ProgressForm from "../../../components/progress-form";
export const metadata = {
  title: "수업과 학습 시간",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scenario?: string }>;
}) {
  const userId = await requirePageOwner();
  const { slug } = await params;
  const lesson = await getCatalogLesson(slug);
  if (!lesson) notFound();
  const { scenario } = await searchParams;
  const row = (await listLessons(userId, scenario)).find(
    (value) => value.id === slug,
  )!;
  const { Content } = lesson;
  return (
    <main>
      <Content />
      <p data-testid="detail-progress">
        {row.status} · {row.minutes}분
      </p>
      <ProgressForm lessonId={slug} initialMinutes={row.minutes} />
      <Link href="/dashboard">수업 목록으로</Link>
    </main>
  );
}
