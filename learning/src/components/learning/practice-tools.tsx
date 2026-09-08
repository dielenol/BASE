"use client";

import {
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export function PracticeChecklist({
  title = "실습 증거 자가 점검",
  items,
  completionNote,
}: {
  title?: string;
  items: readonly string[];
  completionNote: string;
}) {
  const groupId = useId();
  const [checked, setChecked] = useState(() => items.map(() => false));
  const checkedCount = checked.filter(Boolean).length;
  const ready = checkedCount === items.length;
  const reviseThreshold = Math.ceil(items.length * 0.67);
  const status = ready
    ? "자가 점검 완료"
    : checkedCount >= reviseThreshold
      ? "보완할 항목이 있습니다"
      : "점검할 항목이 남았습니다";

  function updateItem(index: number, value: boolean) {
    setChecked((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? value : item)),
    );
  }

  function reset() {
    setChecked(items.map(() => false));
  }

  return (
    <fieldset className="not-prose my-7 rounded-2xl border border-primary/20 bg-card/55 p-5 sm:p-6">
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="!text-foreground font-medium">{title}</p>
          <p className="mt-1 text-xs leading-5 !text-muted-foreground">
            실제 기록에서 증거를 가리킬 수 있을 때만 체크하세요.
          </p>
        </div>
        <div
          className={cn(
            "min-w-24 rounded-xl border px-3 py-2 text-center",
            ready
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-border bg-background/60",
          )}
          aria-live="polite"
        >
          <span className="block text-lg font-semibold">
            {checkedCount}/{items.length}
          </span>
          <span className="block text-[10px] text-muted-foreground">
            {status}
          </span>
        </div>
      </div>

      <div
        className="mt-5 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="자가 점검 진행도"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={checkedCount}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{
            width: `${items.length ? (checkedCount / items.length) * 100 : 0}%`,
          }}
        />
      </div>

      <ul className="!mt-5 grid !list-none gap-3 !p-0">
        {items.map((item, index) => {
          const itemId = `${groupId}-${index}`;
          return (
            <li
              key={item}
              className="flex gap-3 rounded-xl border border-border bg-background/45 p-3.5"
            >
              <Checkbox
                id={itemId}
                checked={checked[index]}
                onCheckedChange={(value) => updateItem(index, value === true)}
                className="mt-0.5"
              />
              <label
                htmlFor={itemId}
                className={cn(
                  "cursor-pointer text-sm leading-6 text-muted-foreground",
                  checked[index] && "text-foreground",
                )}
              >
                <span className="mr-2 font-mono text-[10px] text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {item}
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="max-w-xl text-xs leading-5 !text-muted-foreground">
          {completionNote} 이 체크 상태는 자가 점검용이며 새로고침하면
          초기화됩니다.
        </p>
        {checkedCount ? (
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            <RotateCcw aria-hidden /> 다시 점검
          </Button>
        ) : null}
      </div>
    </fieldset>
  );
}

export function PracticeReveal({
  title = "비교 예시",
  description,
  children,
}: {
  title?: string;
  description: string;
  children: ReactNode;
}) {
  const [revealed, setRevealed] = useState(false);
  const contentId = useId();
  const titleId = `${contentId}-title`;

  return (
    <section
      aria-labelledby={titleId}
      className="not-prose my-7 overflow-hidden rounded-2xl border border-border bg-card/45"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border p-5 sm:p-6">
        <div>
          <h3
            id={titleId}
            className="!m-0 flex items-center gap-2 !text-base !font-medium !text-foreground"
          >
            {revealed ? (
              <CheckCircle2 className="size-4 text-primary" aria-hidden />
            ) : (
              <LockKeyhole className="size-4 text-primary" aria-hidden />
            )}
            {title}
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 !text-muted-foreground">
            {description}
          </p>
        </div>
        <Button
          type="button"
          variant={revealed ? "ghost" : "outline"}
          size="sm"
          aria-expanded={revealed}
          aria-controls={contentId}
          onClick={() => setRevealed((current) => !current)}
        >
          {revealed ? (
            <>
              <EyeOff aria-hidden /> 다시 접기
            </>
          ) : (
            <>
              <Eye aria-hidden /> 실습 후 예시 보기
            </>
          )}
        </Button>
      </div>

      {revealed ? (
        <div id={contentId} className="practice-reveal-content p-5 sm:p-6">
          <p className="mb-5 rounded-lg bg-primary/7 px-3 py-2 text-xs leading-5 !text-muted-foreground">
            아래 내용은 유일한 정답이 아니라 내 기록에서 빠진 증거를 찾기 위한
            비교 기준입니다.
          </p>
          <div className="lesson-prose">{children}</div>
        </div>
      ) : (
        <div
          id={contentId}
          className="relative h-36 overflow-hidden p-6"
          aria-hidden="true"
        >
          <div className="space-y-3 opacity-30 blur-sm">
            <div className="h-3 w-2/5 rounded-full bg-muted-foreground" />
            <div className="h-3 w-full rounded-full bg-muted-foreground" />
            <div className="h-3 w-11/12 rounded-full bg-muted-foreground" />
            <div className="h-3 w-4/5 rounded-full bg-muted-foreground" />
          </div>
          <div className="absolute inset-0 grid place-items-center bg-background/35">
            <p className="rounded-full border border-border bg-background/90 px-3 py-1.5 text-xs !text-muted-foreground shadow-sm">
              내 기록을 먼저 완성하세요
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
