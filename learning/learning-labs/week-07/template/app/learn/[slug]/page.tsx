import Link from "next/link";
import { notFound } from "next/navigation";
import { getLesson } from "../../../lib/lessons";
import { getProgress } from "../../../lib/store";
import { requirePageOwner } from "../../../lib/owner";
import { updateProgress } from "./actions";
export const dynamic = "force-dynamic";
export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scenario?: string }>;
}) {
  const { slug } = await params;
  const { scenario } = await searchParams;
  const userId = await requirePageOwner();
  const [lesson, status] = await Promise.all([
    getLesson(slug),
    getProgress(userId, slug, scenario),
  ]);
  if (!lesson) notFound();
  const { Content } = lesson;
  return (
    <main>
      <Content />
      <p>
        진도: <strong>{status}</strong>
      </p>
      <form action={updateProgress}>
        <input type="hidden" name="lessonId" value={slug} />
        <button name="status" value="started">
          학습 시작
        </button>
        <button name="status" value="completed">
          학습 완료
        </button>
      </form>
      <Link href="/">실험 목록으로</Link>
    </main>
  );
}
