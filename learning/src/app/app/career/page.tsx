import {
  ArrowRight,
  BookMarked,
  Briefcase,
  Clock3,
  ListChecks,
  MessagesSquare,
  Terminal,
} from "lucide-react";
import Link from "next/link";

import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { careerStats, careerUnits } from "@learning/lib/career/registry";
import { careerStoryPrompts } from "@learning/lib/career/story-prompts";
import { getCareerStories } from "@learning/lib/db/career-queries";

export const metadata = {
  title: "이직 준비",
  description: "실무와 학습 기록을 이직에서 쓸 수 있는 증거로 바꾸는 실행 허브",
};

const kindLabel = {
  evidence: "증거",
  protocol: "프로토콜",
  design: "설계",
  index: "색인",
} as const;

const kindIcon = {
  evidence: BookMarked,
  protocol: MessagesSquare,
  design: ListChecks,
  index: Terminal,
} as const;

export default async function CareerPage() {
  const userId = await requireOwnerPage();
  const stories = await getCareerStories(userId);
  const answered = new Set(stories.map((story) => story.promptId));
  const answeredCount = careerStoryPrompts.filter((prompt) =>
    answered.has(prompt.id),
  ).length;
  const storyPercent = Math.round(
    (answeredCount / careerStoryPrompts.length) * 100,
  );

  return (
    <div className="space-y-10">
      <PageHeading
        eyebrow="Career execution"
        title="실무와 학습 기록을 이직 증거로"
        description="Frontend Career 커리큘럼의 실행 허브입니다. 실제 경력의 비식별 증거를 우선하고, 제출·회고·풀이 기록을 면접에서 꺼내 쓸 수 있는 형태로 바꿉니다. 읽는 것만으로는 완료되지 않으며 커리큘럼의 mock·과제·지원 증거와 연결됩니다."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Briefcase className="size-4 text-primary" /> 증거 카드
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {answeredCount}
              <span className="text-sm text-muted-foreground">
                {" "}
                / {careerStoryPrompts.length}
              </span>
            </p>
            <Progress
              value={storyPercent}
              className="mt-3"
              aria-label={`경험 증거 카드 작성률 ${storyPercent}%`}
            />
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              질문마다 상황·대안·선택·증거·결과·남은 위험을 채웁니다.
            </p>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessagesSquare className="size-4 text-primary" /> 면접 질문
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{careerStats.questions}</p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              공통 레슨을 면접 각도로 재색인했습니다. 부족한 답변은 주력
              커리큘럼의 다음 학습으로 되돌립니다.
            </p>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="size-4 text-primary" /> 트랙 분량
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {careerStats.units}
              <span className="text-sm text-muted-foreground"> 단원</span>
            </p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              합계 약 {Math.round(careerStats.estimatedMinutes / 60)}시간.
              Frontend Career의 career-execution lane에서 언제든 병렬로
              활용합니다.
            </p>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="career-units">
        <h2 id="career-units" className="text-lg font-medium">
          단원
        </h2>
        <div className="mt-4 grid gap-3">
          {careerUnits.map((unit) => {
            const Icon = kindIcon[unit.metadata.kind];
            return (
              <Card
                key={unit.metadata.id}
                className="bg-card/50 transition-colors hover:border-primary/25"
              >
                <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {kindLabel[unit.metadata.kind]}
                      </Badge>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock3 className="size-3.5" />
                        {unit.metadata.estimatedMinutes}분
                      </span>
                    </div>
                    <h3 className="mt-3 flex items-center gap-2 text-lg font-medium">
                      <Icon className="size-4 shrink-0 text-primary" />
                      {unit.metadata.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                      {unit.metadata.summary}
                    </p>
                  </div>
                  <Button asChild variant="outline" className="shrink-0">
                    <Link href={`/learning/career/${unit.metadata.slug}`}>
                      열기 <ArrowRight />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle className="text-base">자료와 완료 증거의 차이</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            이 단원들은 답변·설계·라이브 코딩을 준비하는 source입니다. 실제
            진척은 <strong>설명할 수 있는가</strong>, 제한 시간에 수행했는가,
            피드백 뒤 개선했는가를 보여 주는 증거로 판정합니다.
          </p>
          <p>
            단순 열람 상태는 저장하지 않습니다. 경험 카드와 커리큘럼의 mock,
            timed attempt, 외부 지원 loop에 남긴 자기검증 증거가 필수 증거
            충족률에 반영됩니다.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
