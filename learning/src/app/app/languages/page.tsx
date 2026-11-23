import { ArrowRight, BookOpenText, Clock3, MessagesSquare } from "lucide-react";
import Link from "next/link";

import { LanguageNavigation } from "@learning/components/languages/language-navigation";
import { LanguageProgressSummary } from "@learning/components/languages/language-progress-summary";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getLanguageStudyRows } from "@learning/lib/db/history";
import { summarizeLanguageStudy } from "@learning/lib/languages/progress";
import { languageCourses } from "@learning/lib/languages/registry";
import { languagePhases } from "@learning/lib/languages/types";

export const metadata = {
  title: "언어 학습 · 영어와 일본어",
  description: "처음부터 읽기·쓰기·듣기·일상 대화까지 이어지는 영어와 일본어 24주 학습 경로",
};

export default async function LanguagesPage() {
  const userId = await requireOwnerPage();
  const studyRows = await getLanguageStudyRows(userId);
  const courses = languageCourses.map((course) => ({ course, record: summarizeLanguageStudy(studyRows, course.id) }));

  return (
    <div className="space-y-8">
      <LanguageNavigation />
      <PageHeading eyebrow="번외 학습 · Languages" title="영어와 일본어를 내 말로"
        description="처음부터 문법·언어 규칙과 숙어를 순서대로 익히고, 읽기·쓰기·듣기·말하기에 함께 적용합니다. 두 언어는 각각 독립된 24주 경로입니다. 같은 주차에 맞출 필요 없이 자기 속도로 이어 가세요." />

      <section aria-label="언어 선택" className="grid items-start gap-4 lg:grid-cols-2">
        {courses.map(({ course, record }) => (
          <Card key={course.id} className="min-w-0 bg-card/60">
            <CardHeader>
              <Badge variant="secondary" className="w-fit">24주 · 4단계 · 하루 {course.dailyMinutes}분</Badge>
              <CardTitle className="mt-2 text-2xl">{course.name} <span lang={course.lang} className="text-base font-normal text-muted-foreground">{course.nativeName}</span></CardTitle>
              <p className="text-sm leading-6 text-muted-foreground">{course.description}</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-sm leading-6"><p className="font-medium">여기서 시작해요</p><p className="text-muted-foreground">{course.startingPoint}</p></div>
              <div className="text-sm leading-6"><p className="font-medium">연습하며 쌓을 능력</p><p className="text-muted-foreground">{course.outcome}</p></div>
              <div className="rounded-lg bg-muted/50 p-3 text-sm leading-6"><p className="font-medium">내 학습 기록</p><LanguageProgressSummary record={record} className="mt-1 text-muted-foreground" /></div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="content">
                  {record.latest
                    ? <Link href={`/learning/languages/${course.id}/${record.latest.week}`}>{course.name} {record.latest.week}주차 이어서 학습 <ArrowRight aria-hidden /></Link>
                    : <Link href={`/learning/languages/${course.id}/1`}>{course.name} 1주차 시작 <ArrowRight aria-hidden /></Link>}
                </Button>
                <Button asChild variant="outline" size="content"><Link href={`/learning/languages/${course.id}`}>{course.name} 24주 로드맵</Link></Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-labelledby="language-routine">
        <h2 id="language-routine" className="text-xl font-semibold">작게, 매일 남기는 학습</h2>
        <div className="mt-4 grid items-start gap-4 md:grid-cols-3">
          <Card className="min-w-0 bg-card/50"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Clock3 className="size-4 shrink-0 text-primary" aria-hidden />{languageCourses.map((course) => `${course.name} 하루 ${course.dailyMinutes}분`).join(" · ")}</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-6 text-muted-foreground"><p>각 언어를 주 5일 기준으로 잡았습니다. 함께 배우면 주 {Math.round(languageCourses.reduce((total, course) => total + course.dailyMinutes * 5, 0) / 60)}시간 정도입니다. 주차는 달력상의 마감이 아닌 학습 묶음입니다.</p><p>시간이 부족하면 한 주 분량을 2주로 늘리거나 한 언어부터 시작하세요. 24주만으로 유창함이 보장되지는 않습니다.</p></CardContent></Card>
          <Card className="min-w-0 bg-card/50"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><BookOpenText className="size-4 shrink-0 text-primary" aria-hidden />하루 순서</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">{languageCourses.map((course) => <p key={course.id}><strong className="text-foreground">{course.name} · </strong>{course.routine}</p>)}<p>노트나 문서 하나를 언어별로 준비하고 날짜·주차·처음 쓴 문장·고친 문장을 함께 남깁니다.</p></CardContent></Card>
          <Card className="min-w-0 bg-card/50"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><MessagesSquare className="size-4 shrink-0 text-primary" aria-hidden />혼자서도 말해 보기</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-6 text-muted-foreground"><p>질문과 답변을 역할을 바꿔 읽고 휴대전화로 녹음해 들으세요. 대화 상대가 있다면 같은 질문을 실제로 주고받습니다.</p><p>모르는 단어는 공식 자료로 확인하되, 완성 예시를 베끼기 전에 내 답부터 써 보세요.</p></CardContent></Card>
        </div>
      </section>

      <section aria-labelledby="language-path">
        <h2 id="language-path" className="text-xl font-semibold">기초에서 자유로운 표현까지, 네 단계</h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">소리와 글자, 문장의 기본 규칙에서 출발해 질문·답변, 문장과 문단의 연결, 맥락에 맞는 표현으로 범위를 넓힙니다. 매주 문법의 뜻과 형태를 예문에서 확인하고 직접 바꿔 써 보세요. 숙어·자주 쓰는 표현은 단어 뜻만 외우지 않고 쓰는 상황과 예문을 묶어서 익힙니다.</p>
        <ol className="mt-4 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {languagePhases.map((phase, index) => <li key={phase.id} className="rounded-xl border border-border bg-card/40 p-5"><p className="text-xs text-primary">단계 {index + 1}</p><h3 className="mt-2 font-medium">{phase.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{phase.description}</p></li>)}
        </ol>
      </section>

      <Card className="border-primary/20 bg-card/50"><CardHeader><CardTitle className="text-base">처음 시작하는 순서</CardTitle></CardHeader><CardContent className="space-y-3 text-sm leading-6 text-muted-foreground"><p>언어를 고르고 1주차의 개념과 예문부터 읽으세요. 5일 과제를 순서대로 수행하고 마지막에 빈 양식을 채운 뒤 완성 예시·확인 기준과 비교합니다. 막히면 해당 주차의 다시 배우기 안내로 돌아오세요.</p><p>각 주차 아래에서 저장한 학습 시간은 그 주차에 연결되어 로드맵과 이 화면에 주차별 기록으로 나타납니다. 확인 기준 체크는 숙련도 판정이 아니므로 저장하지 않으며, 작성한 문장과 녹음은 개인 노트에 보관하세요.</p><Button asChild variant="outline" size="content"><Link href="/learning#study-history">저장한 학습 기록 보기 <ArrowRight aria-hidden /></Link></Button></CardContent></Card>
    </div>
  );
}
