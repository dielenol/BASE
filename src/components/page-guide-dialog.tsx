"use client";

import { CircleHelp, Info, X } from "lucide-react";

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
        className="top-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-none rounded-t-2xl p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl"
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
