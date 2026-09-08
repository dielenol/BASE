import { BookOpenText, CircleCheck, Clock3, Layers } from "lucide-react";

import { GlossaryRecallCard } from "@learning/components/learning/glossary-recall-card";
import {
  GlossaryLauncher,
  GlossaryProvider,
} from "@learning/components/learning/glossary-explorer";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { getGlossaryEntry, glossaryEntries } from "@learning/lib/content/glossary";
import { getGlossaryReviewRows } from "@learning/lib/db/career-queries";
import {
  GLOSSARY_MAX_REVIEW_STAGE,
  GLOSSARY_REVIEW_INTERVAL_DAYS,
  selectGlossaryQueue,
  summarizeGlossaryReviews,
} from "@learning/lib/glossary/review";

export const metadata = {
  title: "용어 회상",
  description: "커리큘럼 용어를 정의를 보기 전에 먼저 설명하는 복습 큐",
};

export default async function GlossaryReviewPage() {
  const userId = await requireOwnerPage();
  const rows = await getGlossaryReviewRows(userId);
  const termIds = glossaryEntries.map((entry) => entry.id);
  const now = new Date();
  const queue = selectGlossaryQueue(termIds, rows, 1, now);
  const summary = summarizeGlossaryReviews(termIds.length, rows, now);
  const current = queue[0] ? getGlossaryEntry(queue[0]) : undefined;
  const stageByTerm = new Map(rows.map((row) => [row.termId, row.reviewStage]));
  const studiedPercent = Math.round(
    (summary.startedCount / Math.max(summary.totalTerms, 1)) * 100,
  );

  const currentStage = current ? stageByTerm.get(current.id) : undefined;
  const stageLabel =
    currentStage === undefined
      ? "처음 보는 용어"
      : currentStage >= GLOSSARY_MAX_REVIEW_STAGE
        ? `${GLOSSARY_REVIEW_INTERVAL_DAYS[GLOSSARY_MAX_REVIEW_STAGE]}일 주기`
        : `${GLOSSARY_REVIEW_INTERVAL_DAYS[currentStage]}일 주기`;

  return (
    <GlossaryProvider>
      <div className="space-y-10">
        <PageHeading
          eyebrow="Glossary recall"
          title="정의를 보기 전에 먼저 설명하기"
          description="용어집을 검색해서 읽는 것과 아무것도 보지 않고 설명하는 것은 다른 능력입니다. 이 큐는 후자를 연습하고, 설명하지 못한 용어를 3·7·14·30일 간격으로 다시 가져옵니다."
        />

        <div className="grid gap-4 sm:grid-cols-4">
          <Card className="bg-card/60">
            <CardContent className="p-5">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock3 className="size-3.5" /> 오늘 복습할 용어
              </p>
              <p className="mt-2 text-2xl font-semibold">{summary.dueCount}</p>
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardContent className="p-5">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Layers className="size-3.5" /> 아직 안 본 용어
              </p>
              <p className="mt-2 text-2xl font-semibold">
                {summary.unseenCount}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardContent className="p-5">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CircleCheck className="size-3.5" /> 최장 주기 도달
              </p>
              <p className="mt-2 text-2xl font-semibold">
                {summary.masteredCount}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card/60">
            <CardContent className="p-5">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <BookOpenText className="size-3.5" /> 시작한 비율
              </p>
              <p className="mt-2 text-2xl font-semibold">{studiedPercent}%</p>
              <Progress
                aria-label="학습을 시작한 용어 비율"
                value={studiedPercent}
                className="mt-3"
              />
            </CardContent>
          </Card>
        </div>

        {current ? (
          <GlossaryRecallCard
            key={current.id}
            entry={current}
            stageLabel={stageLabel}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <h2 className="text-xl font-medium">오늘 복습할 용어가 없습니다</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              {summary.totalTerms}개 용어를 모두 한 번 이상 다뤘고, 다음 복습
              기한이 아직 오지 않았습니다. 그동안은 용어집 검색으로 필요한
              항목만 찾아보세요.
            </p>
            <div className="mx-auto mt-6 max-w-xs">
              <GlossaryLauncher />
            </div>
          </div>
        )}

        <Card className="border-primary/20 bg-card/50">
          <CardContent className="space-y-3 p-6 text-sm leading-6 text-muted-foreground">
            <p className="font-medium text-foreground">판정 기준</p>
            <p>
              <strong className="text-foreground">설명했다</strong>는 정의·왜
              중요한가·어디서 확인하는가 세 가지를 모두 말했을 때만 고르세요. 셋
              중 하나라도 막혔다면{" "}
              <strong className="text-foreground">다시 볼 것</strong>
              입니다. 스스로에게 후하게 주면 큐가 의미를 잃습니다.
            </p>
            <p>
              이 기록은 레슨 완료나 과제 검증 상태를 바꾸지 않습니다. 어떤
              용어를 아직 말로 꺼내지 못하는지 알기 위한 도구입니다.
            </p>
          </CardContent>
        </Card>
      </div>
    </GlossaryProvider>
  );
}
