"use client";

import { Eye } from "lucide-react";
import { useActionState, useState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { initialActionState } from "@learning/lib/actions/action-state";
import { recordGlossaryRecallAction } from "@learning/lib/actions/career";
import type { GlossaryEntry } from "@learning/lib/content/glossary";

/**
 * 호출하는 쪽에서 `key={entry.id}`를 지정해 용어가 바뀔 때 리마운트시킨다.
 * 그래야 다음 용어의 정의가 펼쳐진 상태로 시작하지 않는다.
 */
export function GlossaryRecallCard({
  entry,
  stageLabel,
}: {
  entry: GlossaryEntry;
  stageLabel: string;
}) {
  const [state, action] = useActionState(
    recordGlossaryRecallAction,
    initialActionState,
  );
  const [revealed, setRevealed] = useState(false);

  return (
    <article className="rounded-2xl border border-border bg-card/60 p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{entry.category}</Badge>
        <Badge variant="outline">{stageLabel}</Badge>
      </div>

      <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em]">
        {entry.term}
      </h2>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        정의를 보기 전에 <strong className="text-foreground">소리 내어</strong>{" "}
        설명해 보세요. 무엇인지, 왜 중요한지, 어디서 확인하는지 세 가지입니다.
      </p>

      {revealed ? (
        <div className="mt-6 grid gap-3">
          <section className="rounded-xl border border-border bg-background/60 p-4">
            <h3 className="text-sm font-medium">정의</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {entry.definition}
            </p>
          </section>
          <section className="rounded-xl border border-border bg-background/60 p-4">
            <h3 className="text-sm font-medium">왜 중요한가</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {entry.whyItMatters}
            </p>
          </section>
          <section className="rounded-xl border border-border bg-background/60 p-4">
            <h3 className="text-sm font-medium">직접 확인할 때</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {entry.lookFor}
            </p>
          </section>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="mt-6"
          onClick={() => setRevealed(true)}
        >
          <Eye /> 설명한 뒤 정의 확인하기
        </Button>
      )}

      <form action={action} className="mt-7 border-t border-border pt-6">
        <input type="hidden" name="termId" value={entry.id} />
        <p className="text-sm font-medium">
          방금 설명이 정의와 얼마나 맞았나요?
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <SubmitButton
            name="result"
            value="recalled"
            pendingLabel="기록 중"
            disabled={!revealed}
          >
            설명했다
          </SubmitButton>
          <SubmitButton
            name="result"
            value="again"
            variant="outline"
            pendingLabel="기록 중"
            disabled={!revealed}
          >
            다시 볼 것
          </SubmitButton>
        </div>
        {revealed ? null : (
          <p className="mt-3 text-xs text-muted-foreground">
            정의를 확인해야 판정할 수 있습니다.
          </p>
        )}
        <ActionMessage state={state} />
      </form>
    </article>
  );
}
