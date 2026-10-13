"use client";
import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HabitCompletion } from "./habit-completion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { HabitSeriesOption, HabitSummary } from "@/modules/habits/types";
import { formatRecurrenceSchedule } from "@/modules/tasks/recurrence-schedule";

type GoalOption = { id: string; title: string };
function goalOptions(goals: GoalOption[]) { return [{ value: "none", label: "목표 없음" }, ...goals.map((goal) => ({ value: goal.id, label: goal.title }))]; }
export function CreateHabit({ series, goals }: { series: HabitSeriesOption[]; goals: GoalOption[] }) {
  const prefix = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [seriesId, setSeriesId] = useState(series[0]?.id ?? "");
  const [goalId, setGoalId] = useState("none");
  const [targetDays, setTargetDays] = useState(3);
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button>습관 연결</Button></DialogTrigger><DialogContent preventOutsideDismiss>
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); startTransition(async () => {
      try { await requestJson("/api/v1/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seriesId, goalId: goalId === "none" ? null : goalId, targetDays }) }); toast.success("이번 주부터 습관으로 연결했습니다."); setOpen(false); router.refresh(); }
      catch (error) { toast.error(getClientRequestMessage(error)); }
    }); }}><DialogHeader><DialogTitle>반복 작업을 습관으로 연결</DialogTitle><DialogDescription>기존 반복 작업의 이름과 일정, 완료 기록을 함께 사용합니다.</DialogDescription></DialogHeader>
      {series.length ? <><div className="space-y-2"><Label htmlFor={`${prefix}-series`}>반복 작업</Label><SearchableSelect id={`${prefix}-series`} value={seriesId} onValueChange={setSeriesId} disabled={pending} options={series.map((row) => ({ value: row.id, label: row.title }))} /></div><div className="space-y-2"><Label htmlFor={`${prefix}-goal`}>연결 목표</Label><SearchableSelect id={`${prefix}-goal`} value={goalId} onValueChange={setGoalId} disabled={pending} options={goalOptions(goals)} /></div><div className="space-y-2"><Label htmlFor={`${prefix}-target`}>이번 주 목표 일수</Label><Input id={`${prefix}-target`} type="number" min={1} max={7} step={1} required value={targetDays} onChange={(event) => setTargetDays(Number(event.target.value))} disabled={pending} /></div></> : <div className="space-y-3"><p className="text-sm text-muted-foreground">연결할 반복 작업이 없습니다. 할 일에서 반복 작업을 먼저 만들거나, 기존 습관의 보관 상태를 확인하세요.</p><Button asChild variant="outline"><Link href="/tasks?view=routines">반복 작업 열기</Link></Button></div>}
      <DialogFooter><Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>취소</Button><Button type="submit" disabled={pending || !seriesId || !series.some((row) => row.id === seriesId)}>{pending ? "연결 중…" : "연결"}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
export function HabitCard({ habit, goals }: { habit: HabitSummary; goals: GoalOption[] }) {
  const prefix = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [goalId, setGoalId] = useState(habit.goalId ?? "none");
  const [targetDays, setTargetDays] = useState(habit.nextTargetDays);
  function update(patch: object) { startTransition(async () => {
    try { await requestJson(`/api/v1/habits/${habit.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }); toast.success("습관을 저장했습니다."); router.refresh(); }
    catch (error) { toast.error(getClientRequestMessage(error)); }
  }); }
  return <Card data-habit-id={habit.id}><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><CardTitle className="min-w-0 break-words text-base">{habit.title}</CardTitle><Badge variant="outline">{habit.archived ? "보관" : habit.seriesActive ? "진행 중" : "반복 중지"}</Badge></div><p className="text-xs text-muted-foreground">{formatRecurrenceSchedule(habit.rrule, habit.startsOn)}</p></CardHeader><CardContent className="space-y-4">
    <div className="space-y-2"><p className="text-sm">이번 주 <strong>{habit.completedDates.length}일</strong> / 목표 {habit.targetDays}일</p><Progress value={Math.min(100, habit.completedDates.length / habit.targetDays * 100)} aria-label={`${habit.title} 이번 주 실천`} /><p className="text-xs text-muted-foreground">{habit.completedDates.length ? `실제 완료일: ${habit.completedDates.join(", ")}` : "이번 주 실제 완료 기록이 없습니다."}</p></div>
    {!habit.archived && <HabitCompletion habit={habit} />}
    <Button variant="link" asChild className="h-auto p-0"><Link href={`/tasks?view=routines&q=${encodeURIComponent(habit.title)}`}>반복 작업 확인</Link></Button>
    <form className="space-y-3 border-t pt-4" onSubmit={(event) => { event.preventDefault(); update({ goalId: goalId === "none" ? null : goalId, targetDays }); }}>
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor={`${prefix}-goal`}>연결 목표</Label><SearchableSelect id={`${prefix}-goal`} value={goalId} onValueChange={setGoalId} disabled={pending} options={goalOptions(goals)} /></div><div className="space-y-2"><Label htmlFor={`${prefix}-target`}>다음 주 목표 일수</Label><Input id={`${prefix}-target`} type="number" min={1} max={7} step={1} value={targetDays} onChange={(event) => setTargetDays(Number(event.target.value))} required disabled={pending} /></div></div>
      <p className="text-xs text-muted-foreground">목표 일수 변경은 {habit.nextWeekStart}부터 적용됩니다. 이번 주 목표는 유지됩니다.</p>
      <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={pending}>{pending ? "저장 중…" : "습관 저장"}</Button><Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => update({ archived: !habit.archived })}>{habit.archived ? "보관 해제" : "습관 보관"}</Button>
      <AlertDialog><AlertDialogTrigger asChild><Button type="button" size="sm" variant="ghost" disabled={pending}>습관 삭제</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>습관 연결을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>습관 집계에서 제외합니다. 반복 작업과 완료 기록, 반복 일정은 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => startTransition(async () => { try { await requestJson(`/api/v1/habits/${habit.id}`, { method: "DELETE" }); toast.success("습관 연결을 삭제했습니다."); router.refresh(); } catch (error) { toast.error(getClientRequestMessage(error)); } })}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
    </form>
  </CardContent></Card>;
}
