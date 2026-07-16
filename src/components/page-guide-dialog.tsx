"use client";

import { ArrowDown, ArrowRight, CircleHelp, Info, X } from "lucide-react";
import { Fragment } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { PageGuideConfig } from "@/content/page-guides";
import { cn } from "@/lib/utils";

export function PageGuideDialog({
  pageTitle,
  description,
  guide,
}: {
  pageTitle: string;
  description?: string;
  guide: PageGuideConfig;
}) {
  const summary = guide.summary ?? description ?? `${pageTitle} 페이지를 사용하는 방법입니다.`;
  const flow = guide.flow;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" data-page-guide-trigger variant="outline" size="sm" aria-label={`${pageTitle} 사용법`}>
          <CircleHelp data-icon="inline-start" />
          사용법
        </Button>
      </DialogTrigger>
      <DialogContent
        data-page-guide-dialog
        showCloseButton={false}
        className={cn(
          "top-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-none rounded-t-2xl p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
          flow ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/25 sm:hidden" />
        <DialogHeader className="relative gap-2 border-b px-5 pt-4 pb-5 pr-14 sm:px-6 sm:pt-6 sm:pr-16">
          <DialogTitle className="text-xl leading-tight">{pageTitle} 사용법</DialogTitle>
          <DialogDescription className="leading-6">{summary}</DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-4 sm:top-5 sm:right-5"
              aria-label="사용법 닫기"
            >
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>

        <div data-page-guide-scroll className="min-h-0 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {flow && (
            <section className="mb-5 rounded-2xl border border-primary/20 bg-primary/5 p-4" aria-label={flow.title}>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">연결 구조</p>
              <h3 className="mt-1 text-base font-semibold">{flow.title}</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.description}</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-1.5">
                {flow.items.map((item, index) => (
                  <Fragment key={item.title}>
                    <div className="min-w-0 flex-1 rounded-xl border bg-background/90 p-3 shadow-xs">
                      <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                        {item.badge}
                      </span>
                      <h4 className="mt-2 text-sm font-semibold">{item.title}</h4>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</p>
                    </div>
                    {index < flow.connectors.length && (
                      <div className="flex shrink-0 items-center justify-center gap-1 py-0.5 text-primary sm:w-14 sm:flex-col sm:gap-0.5 sm:py-0">
                        <span className="text-[10px] font-medium">{flow.connectors[index]}</span>
                        <ArrowDown className="size-3.5 sm:hidden" aria-hidden />
                        <ArrowRight className="hidden size-3.5 sm:block" aria-hidden />
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>
            </section>
          )}

          <ol className="space-y-3">
            {guide.steps.map((step, index) => (
              <li key={step.title} className="flex gap-3 rounded-xl border bg-card p-3.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {index + 1}
                </span>
                <div className="min-w-0 pt-0.5">
                  <h3 className="font-medium leading-5">{step.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>

          {guide.note && (
            <aside className="mt-4 flex gap-3 rounded-xl bg-muted/70 p-3.5" aria-label="알아두기">
              <Info className="mt-0.5 size-4 shrink-0 text-violet-600 dark:text-violet-300" />
              <div>
                <h3 className="text-sm font-medium">알아두기</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{guide.note}</p>
              </div>
            </aside>
          )}
        </div>

        <div className="flex justify-end border-t bg-muted/30 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
          <DialogClose asChild>
            <Button type="button" className="w-full sm:w-auto">
              확인했어요
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
