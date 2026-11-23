import { cn } from "@/lib/utils";
import type { LanguageCourseRecord } from "@learning/lib/languages/progress";

export const LANGUAGE_COURSE_WEEKS = 24;

/** Study-time facts for one course: a record is evidence of time spent, never of mastery. */
export function LanguageProgressSummary({ record, className }: { record: LanguageCourseRecord; className?: string }) {
  if (!record.latest) {
    return <p className={className}>아직 이 과정에 연결한 학습 기록이 없습니다. 각 주차 아래에서 저장한 학습 시간이 여기에 주차별로 나타납니다.</p>;
  }
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1", className)}>
      <li>최근 기록 {record.latest.week}주차 · <time dateTime={record.latest.studiedOn}>{record.latest.studiedOn}</time></li>
      <li>기록한 주차 {record.recordedWeeks}/{LANGUAGE_COURSE_WEEKS}</li>
      <li>누적 {record.totalMinutes}분</li>
    </ul>
  );
}
