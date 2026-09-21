import LessonPage from "@learning/app/app/learn/[lessonSlug]/page";
import { getLessonBySlug } from "@learning/lib/content/registry";
import { LearningPlanForm } from "@/components/learning-plan-form";
import { RelatedKnowledge } from "@/components/related-knowledge";
import { requirePageUser } from "@/modules/auth/page";
import { getDateKey } from "@/modules/tasks/domain";

export { generateMetadata } from "@learning/app/app/learn/[lessonSlug]/page";

export default async function LearningLessonPage({ params }: { params: Promise<{ lessonSlug: string }> }) {
  const user = await requirePageUser();
  const { lessonSlug } = await params;
  const lesson = getLessonBySlug(lessonSlug);
  return <>
    <LessonPage params={params} />
    {lesson ? <LearningPlanForm lessonSlug={lessonSlug} today={getDateKey(new Date(), user.timeZone)} /> : null}
    {lesson ? <RelatedKnowledge entityType="lesson" entityId={lesson.metadata.slug} /> : null}
  </>;
}
