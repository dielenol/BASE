"use client";

import { ArrowLeft, ArrowRight, Check, ExternalLink, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { getProjectNextReviewAt } from "@/modules/tasks/domain";
import type { ProjectSummary } from "@/modules/tasks/types";

type ReviewStep = { title: string; description: string; count: number; href: string };

export function ReviewFlow({ steps, projects: initialProjects }: { steps: ReviewStep[]; projects: ProjectSummary[] }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [projects, setProjects] = useState(initialProjects);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const currentStep = steps[stepIndex];
  const currentProject = projects[0];

  function completeProjectReview() {
    if (!currentProject) return;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/projects/${currentProject.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reviewed: true }),
        }, "프로젝트 검토를 저장하지 못했습니다.");
        setProjects((current) => current.slice(1));
        toast.success("검토를 완료하고 다음 프로젝트로 이동했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트 검토를 저장하지 못했습니다."));
      }
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
      <Card data-review-steps className="order-2 h-fit xl:order-1">
        <CardHeader className="hidden xl:block"><CardTitle>검토 단계</CardTitle><CardDescription>{stepIndex + 1}/{steps.length} 단계</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Progress value={((stepIndex + 1) / steps.length) * 100} />
          <details className="xl:hidden">
            <summary className="cursor-pointer py-1 text-sm font-medium">전체 {steps.length}단계 보기 · 현재 {stepIndex + 1}단계</summary>
            <div className="mt-3 space-y-2">
              <ReviewStepButtons steps={steps} stepIndex={stepIndex} onSelect={setStepIndex} />
            </div>
          </details>
          <div className="hidden space-y-2 xl:block">
            <ReviewStepButtons steps={steps} stepIndex={stepIndex} onSelect={setStepIndex} />
          </div>
        </CardContent>
      </Card>
      <Card data-review-current className="order-1 xl:order-2">
        <CardHeader><Badge variant="outline" className="mb-2 w-fit">단계 {stepIndex + 1}</Badge><CardTitle>{currentStep.title}</CardTitle><CardDescription>{currentStep.description}</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          {currentStep.title === "프로젝트 점검" ? (
            currentProject ? <div className="rounded-xl border p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-lg font-semibold">{currentProject.name}</p><p className="mt-1 text-sm text-muted-foreground">{currentProject.areaName ?? "영역 없음"} · 열린 작업 {currentProject.openTaskCount}개</p></div><Badge>{currentProject.status === "on_hold" ? "보류" : "진행"}</Badge></div><p className="mt-4 text-sm leading-6 text-muted-foreground">{currentProject.description || "완료 기준이 아직 없습니다. 상세에서 명확한 완료 기준과 다음 행동을 확인하세요."}</p><div className="mt-4 grid gap-2 sm:grid-cols-2"><div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">마지막 검토</p><p className="mt-1 text-sm font-medium">{currentProject.lastReviewedAt ? formatDate(currentProject.lastReviewedAt) : "검토 기록 없음"}</p></div><div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">예정 검토일</p><p className="mt-1 text-sm font-medium">{formatDate(getProjectNextReviewAt(currentProject.lastReviewedAt, currentProject.reviewIntervalDays, currentProject.createdAt))}</p></div></div><div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" asChild><Link href={`/projects/${currentProject.id}`}>상세 확인 <ExternalLink /></Link></Button><Button onClick={completeProjectReview} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Check />}검토 완료</Button></div></div> : <div className="rounded-xl border border-dashed p-12 text-center"><Check className="mx-auto mb-3 size-8 text-emerald-600" /><p className="font-medium">검토 예정 프로젝트를 모두 확인했습니다.</p><p className="mt-1 text-sm text-muted-foreground">마지막 검토일과 주기에 따라 다음 대상이 자동 계산됩니다.</p></div>
          ) : (
            <div className="rounded-xl border border-dashed p-10 text-center"><p className="text-3xl font-semibold">{currentStep.count}</p><p className="mt-1 text-sm text-muted-foreground">확인할 항목</p><Button className="mt-5" asChild><Link href={currentStep.href}>대상 열기 <ExternalLink /></Link></Button></div>
          )}
          <div className="flex justify-between border-t pt-4"><Button variant="outline" onClick={() => setStepIndex((current) => Math.max(0, current - 1))} disabled={stepIndex === 0}><ArrowLeft />이전</Button><Button onClick={() => setStepIndex((current) => Math.min(steps.length - 1, current + 1))} disabled={stepIndex === steps.length - 1}>다음 <ArrowRight /></Button></div>
        </CardContent>
      </Card>
    </div>
  );
}

function ReviewStepButtons({ steps, stepIndex, onSelect }: { steps: ReviewStep[]; stepIndex: number; onSelect: (index: number) => void }) {
  return steps.map((step, index) => <button key={step.title} type="button" onClick={() => onSelect(index)} className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition ${index === stepIndex ? "border-primary bg-primary/5" : "hover:bg-muted"}`}><Badge variant={index === stepIndex ? "default" : "outline"}>{index + 1}</Badge><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{step.title}</span><span className="text-xs text-muted-foreground">{step.count}개</span></span>{step.count === 0 && <Check className="size-4 text-emerald-600" />}</button>);
}

function formatDate(value: Date | string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(value));
}
