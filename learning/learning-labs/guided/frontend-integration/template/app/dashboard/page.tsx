import LessonGrid from "../../components/lesson-grid";
import { listLessons } from "../../lib/frontend-store";
import { requirePageOwner } from "../../lib/owner";
export const metadata = {
  title: "수업과 저장된 진도",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const userId = await requirePageOwner();
  const { scenario } = await searchParams;
  const lessons = await listLessons(userId, scenario);
  return (
    <main>
      <h1>수업과 저장된 진도</h1>
      <p>
        서버가 owner의 DB 진도를 카드에 전달합니다. 검색어만 브라우저
        상태입니다.
      </p>
      <LessonGrid lessons={lessons} />
    </main>
  );
}
