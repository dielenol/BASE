"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { GlossaryTerm } from "@learning/components/learning/glossary-explorer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InterviewQuestion } from "@learning/lib/career/schemas";

type AreaGroup = {
  id: string;
  label: string;
  questions: readonly InterviewQuestion[];
};

function QuestionCard({
  entry,
  lessonSlug,
}: {
  entry: InterviewQuestion;
  lessonSlug: string | undefined;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <li className="rounded-xl border border-border bg-card/45 p-5">
      <p className="font-medium leading-6">{entry.question}</p>

      {revealed ? (
        <div className="mt-4 space-y-4 border-t border-border pt-4">
          <div>
            <h4 className="text-sm font-medium">답변에 반드시 들어갈 것</h4>
            <ul className="mt-2 grid gap-1.5">
              {entry.mustCover.map((item) => (
                <li
                  key={item}
                  className="text-sm leading-6 text-muted-foreground"
                >
                  · {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-primary/20 bg-primary/6 p-3">
            <h4 className="text-xs font-medium text-primary">후속 질문</h4>
            <p className="mt-1 text-sm leading-6">{entry.followUp}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">연결 용어</span>
            {entry.glossaryIds.map((termId) => (
              <GlossaryTerm key={termId} id={termId} />
            ))}
          </div>
          {lessonSlug ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/learning/learn/${lessonSlug}`}>
                원본 레슨으로 <ChevronRight />
              </Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => setRevealed(true)}
        >
          먼저 말해 본 뒤 기준 확인하기
        </Button>
      )}
    </li>
  );
}

export function InterviewQuestionList({
  groups,
  lessonSlugById,
}: {
  groups: readonly AreaGroup[];
  lessonSlugById: Record<string, string>;
}) {
  return (
    <div className="space-y-10">
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`area-${group.id}`}>
          <div className="flex items-center gap-3">
            <h2 id={`area-${group.id}`} className="text-lg font-medium">
              {group.label}
            </h2>
            <Badge variant="secondary">{group.questions.length}문항</Badge>
          </div>
          <ul className="mt-4 grid gap-3">
            {group.questions.map((entry) => (
              <QuestionCard
                key={entry.id}
                entry={entry}
                lessonSlug={lessonSlugById[entry.lessonId]}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
