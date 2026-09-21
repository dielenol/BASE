import {
  BookOpenText,
  ClipboardCheck,
  FlaskConical,
  Footprints,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

type ActivityKind = "guided" | "diagnostic" | "independent";

const activityMeta: Record<
  ActivityKind,
  {
    label: string;
    action: string;
    icon: LucideIcon;
    tone: "concept" | "warning" | "success";
  }
> = {
  guided: {
    label: "따라 하기",
    action: "지금 직접 실행",
    icon: Footprints,
    tone: "concept",
  },
  diagnostic: {
    label: "진단 연습",
    action: "하나를 바꾸고 비교",
    icon: FlaskConical,
    tone: "warning",
  },
  independent: {
    label: "독립 실습",
    action: "내 증거로 완성",
    icon: ClipboardCheck,
    tone: "success",
  },
};

const legendItems = [
  {
    label: "개념 학습",
    description: "읽은 뒤 자기 말로 원인과 경계를 설명합니다.",
    answer: "설명과 예시가 바로 보입니다.",
    icon: BookOpenText,
    tone: "concept",
  },
  {
    label: "따라 하기",
    description: "적힌 절차를 그대로 실행해 도구와 증거에 익숙해집니다.",
    answer: "예상 결과를 보면서 진행합니다.",
    icon: Footprints,
    tone: "concept",
  },
  {
    label: "진단 연습",
    description: "조건 하나만 일부러 바꾸고 전후 차이로 실패 경계를 찾습니다.",
    answer: "복구 방법까지 안내합니다.",
    icon: FlaskConical,
    tone: "warning",
  },
  {
    label: "독립 실습",
    description: "대상을 직접 고르고 제출 가능한 관찰 기록을 만듭니다.",
    answer: "체크 후 비교 예시를 열어봅니다.",
    icon: ClipboardCheck,
    tone: "success",
  },
] as const;

export function ActivityLegend() {
  return (
    <section
      aria-labelledby="activity-legend-title"
      className="not-prose my-7 rounded-2xl border border-border bg-card/45 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <BookOpenText className="size-4" aria-hidden />
        </div>
        <div>
          <h3 id="activity-legend-title" className="!m-0 !text-sm !font-medium">
            이 레슨의 활동 이름
          </h3>
          <p className="!mt-1 !text-xs !leading-5 !text-muted-foreground">
            같은 ‘공부’라도 목적과 완료 증거가 다릅니다. 제목의 이름으로 지금
            해야 할 행동을 구분하세요.
          </p>
        </div>
      </div>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {legendItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              data-learning-tone={item.tone}
              className="learning-callout rounded-xl border p-4"
            >
              <dt className="learning-callout-title flex items-center gap-2 text-sm font-medium">
                <Icon className="size-4" aria-hidden />
                {item.label}
              </dt>
              <dd className="mt-2 text-xs leading-5 text-muted-foreground">
                {item.description}
                <span className="mt-1 block text-foreground/75">
                  {item.answer}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function ActivityIntro({
  kind,
  title,
  description,
  preparation,
  deliverable,
  children,
}: {
  kind: ActivityKind;
  title: string;
  description: string;
  preparation: string;
  deliverable: string;
  children?: ReactNode;
}) {
  const meta = activityMeta[kind];
  const Icon = meta.icon;

  return (
    <section
      data-learning-tone={meta.tone}
      className="learning-callout not-prose my-6 rounded-2xl border p-5 text-foreground sm:p-6"
    >
      <div className="learning-callout-title flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="border-current/25 bg-background/60 text-inherit">
          <Icon className="size-3.5" aria-hidden />
          {meta.label}
        </Badge>
        <span className="text-[11px] font-medium tracking-wide uppercase">
          {meta.action}
        </span>
      </div>
      <h3 className="learning-callout-title !mt-4 !mb-0 !text-lg !font-semibold tracking-[-0.02em]">
        {title}
      </h3>
      <p className="!mt-2 !text-sm !leading-6 !text-muted-foreground">
        {description}
      </p>
      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-background/60 p-3.5">
          <dt className="text-xs font-medium text-foreground">준비</dt>
          <dd className="mt-1 text-xs leading-5 text-muted-foreground">
            {preparation}
          </dd>
        </div>
        <div className="rounded-xl bg-background/60 p-3.5">
          <dt className="text-xs font-medium text-foreground">
            끝나면 남길 것
          </dt>
          <dd className="mt-1 text-xs leading-5 text-muted-foreground">
            {deliverable}
          </dd>
        </div>
      </dl>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
