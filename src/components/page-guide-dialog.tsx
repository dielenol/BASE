"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  CircleHelp,
  FolderKanban,
  Inbox,
  Info,
  Lightbulb,
  ListTodo,
  SunMedium,
  X,
} from "lucide-react";
import { useRef, useSyncExternalStore } from "react";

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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PageGuideConfig, PageGuideFlow, PageGuideFlowRole } from "@/content/page-guides";
import { cn } from "@/lib/utils";

const flowRoleIcons = {
  inbox: Inbox,
  tasks: ListTodo,
  projects: FolderKanban,
  today: SunMedium,
} as const;

const subscribeToHydration = () => () => undefined;
const clientSnapshot = () => true;
const serverSnapshot = () => false;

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
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  // The server-rendered button appears before Radix can handle its clicks.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" data-page-guide-trigger disabled={!hydrated} variant="outline" size="sm" aria-label={`${pageTitle} 사용법`}>
          <CircleHelp data-icon="inline-start" />
          사용법
        </Button>
      </DialogTrigger>
      <DialogContent
        data-page-guide-dialog
        showCloseButton={false}
        className={cn(
          "top-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-none rounded-t-2xl p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:grid-rows-[auto_minmax(0,1fr)_auto] sm:rounded-xl",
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

        <div ref={scrollAreaRef} data-page-guide-scroll className="min-h-0 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {flow ? (
            <Tabs defaultValue="system" onValueChange={() => scrollAreaRef.current?.scrollTo({ top: 0 })}>
              <TabsList className="sticky top-0 z-10 mb-4 grid h-9 w-full grid-cols-3 bg-muted/95 shadow-sm backdrop-blur">
                <TabsTrigger value="system">전체 흐름</TabsTrigger>
                <TabsTrigger value="page">이 페이지</TabsTrigger>
                <TabsTrigger value="principles">사용 원칙</TabsTrigger>
              </TabsList>
              <TabsContent value="system">
                <TaskSystemGuide flow={flow} />
              </TabsContent>
              <TabsContent value="page">
                <PageGuideSteps guide={guide} />
              </TabsContent>
              <TabsContent value="principles">
                <TaskSystemPrinciples flow={flow} />
              </TabsContent>
            </Tabs>
          ) : (
            <PageGuideSteps guide={guide} />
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

function TaskSystemGuide({ flow }: { flow: PageGuideFlow }) {
  return (
    <div data-page-guide-system>
      <section className="rounded-2xl border bg-muted/30 p-4" aria-labelledby="task-system-title">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">작업 시스템 한눈에</p>
        <h3 id="task-system-title" className="mt-1 text-base font-semibold">{flow.title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.description}</p>

        <div className="mt-4 sm:hidden" aria-label="작업 시스템 관계도">
          <SystemRoleCard roleKey="inbox" role={flow.roles.inbox} />
          <MobileConnector label="정리" />
          <SystemRoleCard roleKey="tasks" role={flow.roles.tasks} />
          <div className="mt-2 grid grid-cols-2 gap-2" aria-hidden>
            <MobileConnector label="필요하면 연결" />
            <MobileConnector label="계획일·마감일" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <SystemRoleCard roleKey="projects" role={flow.roles.projects} compact />
            <SystemRoleCard roleKey="today" role={flow.roles.today} compact />
          </div>
        </div>

        <div
          className="mt-4 hidden grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)_3.5rem_minmax(0,1fr)] grid-rows-[auto_auto_auto] gap-y-2 sm:grid"
          aria-label="작업 시스템 관계도"
        >
          <div className="col-start-1 row-start-1"><SystemRoleCard roleKey="inbox" role={flow.roles.inbox} /></div>
          <DesktopConnector label="정리" className="col-start-2 row-start-1" />
          <div className="col-start-3 row-start-1"><SystemRoleCard roleKey="tasks" role={flow.roles.tasks} /></div>
          <DesktopConnector label="계획일" className="col-start-4 row-start-1" />
          <div className="col-start-5 row-start-1"><SystemRoleCard roleKey="today" role={flow.roles.today} /></div>
          <div className="col-start-3 row-start-2 flex flex-col items-center justify-center gap-0.5 py-1 text-primary" aria-hidden>
            <span className="text-[10px] font-medium">필요하면 연결</span>
            <ArrowDown className="size-3.5" />
          </div>
          <div className="col-start-3 row-start-3"><SystemRoleCard roleKey="projects" role={flow.roles.projects} /></div>
        </div>
      </section>

      <section className="mt-5" aria-labelledby="task-system-steps-title">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">실제 사용 순서</p>
        <h3 id="task-system-steps-title" className="mt-1 font-semibold">평소에는 이렇게 순환합니다</h3>
        <ol data-page-guide-flow-steps className="mt-3 space-y-2">
          {flow.steps.map((step, index) => (
            <li key={step.title} className="flex gap-3 rounded-xl border bg-card p-3.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {index + 1}
              </span>
              <div className="min-w-0 pt-0.5">
                <h4 className="font-medium leading-5">{step.title}</h4>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <aside data-page-guide-example className="mt-4 flex gap-3 rounded-xl border border-dashed bg-card p-3.5" aria-label={flow.example.title}>
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
        <div>
          <h3 className="text-sm font-medium">{flow.example.title}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.example.description}</p>
        </div>
      </aside>

      <aside className="mt-3 flex gap-3 rounded-xl bg-muted/70 p-3.5" aria-label="핵심 규칙">
        <Info className="mt-0.5 size-4 shrink-0 text-violet-600 dark:text-violet-300" />
        <div>
          <h3 className="text-sm font-medium">핵심 규칙</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.note}</p>
        </div>
      </aside>
    </div>
  );
}

function TaskSystemPrinciples({ flow }: { flow: PageGuideFlow }) {
  return (
    <div data-page-guide-principles>
      <section className="rounded-2xl border bg-muted/30 p-4" aria-labelledby="task-principles-title">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">선택 기준</p>
        <h3 id="task-principles-title" className="mt-1 text-base font-semibold">{flow.usage.title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.usage.description}</p>

        <div data-page-guide-principle-list className="mt-4 grid gap-2 sm:grid-cols-2">
          {flow.usage.principles.map((principle) => (
            <article key={principle.title} className="rounded-xl border bg-background/90 p-3.5 sm:last:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-medium">{principle.title}</h4>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">{principle.badge}</span>
              </div>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{principle.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-5" aria-labelledby="task-cautions-title">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-amber-600 dark:text-amber-300" />
          <h3 id="task-cautions-title" className="font-semibold">헷갈리기 쉬운 점</h3>
        </div>
        <ul data-page-guide-caution-list className="mt-3 space-y-2">
          {flow.usage.cautions.map((caution) => (
            <li key={caution.title} className="rounded-xl border bg-card p-3.5">
              <h4 className="font-medium leading-5">{caution.title}</h4>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{caution.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <aside data-page-guide-principles-example className="mt-4 flex gap-3 rounded-xl border border-dashed bg-card p-3.5" aria-label={flow.usage.example.title}>
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
        <div>
          <h3 className="text-sm font-medium">{flow.usage.example.title}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{flow.usage.example.description}</p>
        </div>
      </aside>
    </div>
  );
}

function PageGuideSteps({ guide }: { guide: PageGuideConfig }) {
  return (
    <div data-page-guide-page>
      <ol data-page-guide-page-steps className="space-y-3">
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
  );
}

function SystemRoleCard({
  roleKey,
  role,
  compact = false,
}: {
  roleKey: keyof typeof flowRoleIcons;
  role: PageGuideFlowRole;
  compact?: boolean;
}) {
  const Icon = flowRoleIcons[roleKey];
  return (
    <article data-page-guide-role={roleKey} className="h-full rounded-xl border bg-background/90 p-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-3.5" /></span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{role.badge}</span>
      </div>
      <h4 className="mt-2 text-sm font-semibold">{role.title}</h4>
      <p className={cn("mt-1 leading-5 text-muted-foreground", compact ? "text-[11px]" : "text-xs")}>{role.description}</p>
    </article>
  );
}

function MobileConnector({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-0.5 py-1 text-primary" aria-hidden>
      <span className="text-[10px] font-medium">{label}</span>
      <ArrowDown className="size-3.5" />
    </div>
  );
}

function DesktopConnector({ label, className }: { label: string; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-0.5 text-primary", className)} aria-hidden>
      <span className="text-[10px] font-medium">{label}</span>
      <ArrowRight className="size-3.5" />
    </div>
  );
}
