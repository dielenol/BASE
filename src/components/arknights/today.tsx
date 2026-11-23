"use client";

import { ArrowRight, ArrowUpRight, CalendarDays, Check, FlaskConical, ListChecks, Plus, Search, Ticket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { ArknightsCatalog, ArknightsOperator } from "@/modules/arknights/catalog-types";
import { calculateTrainingPlan } from "@/modules/arknights/planning";
import type { ArknightsAccountState } from "@/modules/arknights/state";
import type { GameRecord } from "@/modules/game-hub/types";
import { dayText, Empty, MaterialCost, numberText, OperatorAvatar, Panel, professionNames } from "./primitives";

export function selectOverviewOperators(catalog: ArknightsCatalog, state: ArknightsAccountState) {
  return catalog.operators.filter((operator) => state.roster[operator.id]).sort((a, b) => {
    const left = state.roster[a.id];
    const right = state.roster[b.id];
    return right.elite - left.elite || right.level - left.level || b.rarity - a.rarity || a.id.localeCompare(b.id);
  }).slice(0, 6);
}

export function selectPendingGoals(records: GameRecord[]) {
  const rows = records.filter((record) => record.status !== "complete" && record.status !== "archived")
    .flatMap((record) => (record.tables.goals ?? []).filter((row) => row.target?.trim()).map((row, index) => ({ record, target: row.target.trim(), complete: row.state === "완료", index })));
  return { total: rows.length, completed: rows.filter((row) => row.complete).length, pending: rows.filter((row) => !row.complete) };
}

type TodayPanelProps = {
  catalog: ArknightsCatalog;
  state: ArknightsAccountState;
  records: GameRecord[];
  onTab: (tab: string) => void;
  onRecruitment: () => void;
  onGoal: (operator: ArknightsOperator) => void;
  disabled: boolean;
};

export function TodayPanel({ catalog, state, records, onTab, onRecruitment, onGoal, disabled }: TodayPanelProps) {
  const plan = calculateTrainingPlan(catalog, state);
  const [now] = useState(() => Date.now());
  const today = new Date(now).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const nextPlan = state.plans.filter((item) => item.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
  // Only a saved catalog identifier links a personal plan to a portrait. Free-form titles are never guessed.
  const plannedOperator = nextPlan?.operatorId ? catalog.operators.find((operator) => operator.id === nextPlan.operatorId) : undefined;
  const activities = catalog.activities.filter((activity) => Date.parse(activity.startAt) <= now && Date.parse(activity.endAt) > now);
  const owned = Object.keys(state.roster).length;
  const operators = selectOverviewOperators(catalog, state);
  const previewOperators = operators.length ? operators : catalog.operators.slice(0, 6);
  const firstOperator = operators[0] ?? catalog.operators[0];
  const checklist = selectPendingGoals(records);
  const missing = plan.materials.filter((item) => item.missing > 0);
  const pulls = Math.floor(state.budget.orundum / 600) + state.budget.tickets;
  const quickActions = [
    { title: "육성 계산", icon: FlaskConical, onClick: () => onTab("training") },
    { title: "공개모집", icon: Ticket, onClick: onRecruitment },
    { title: "오퍼레이터 검색", icon: Search, onClick: () => onTab("roster") },
  ];

  return <div className="space-y-4">
    <section aria-labelledby="ark-overview-title" className="relative overflow-hidden rounded-2xl border border-cyan-800/40 bg-slate-950 text-slate-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(6,182,212,0.2),transparent_65%)]" />
      <div className="relative p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-[10px] font-medium tracking-[0.2em] text-cyan-300">한국 서버</p><h2 id="ark-overview-title" className="mt-2 text-lg font-semibold">{owned ? "보유 오퍼레이터" : "오퍼레이터 도감"}</h2><p className="mt-1 text-xs leading-relaxed text-slate-400">{owned ? "정예 단계 · 레벨이 높은 순으로 표시합니다." : "보유 정보가 없을 때는 도감을 보여줍니다."}</p></div>
          <Button variant="outline" size="content" className="border-slate-700 bg-slate-900/70 text-xs text-slate-200 hover:bg-slate-800 hover:text-white dark:bg-slate-900/70 dark:hover:bg-slate-800" onClick={() => onTab("roster")}>전체 보기<ArrowRight /></Button>
        </div>
        {previewOperators.length > 0 && <><p className="sr-only">{operators.length ? "등록한 보유 오퍼레이터" : "도감 미리보기 · 보유 정보가 아닙니다"}</p><ul aria-label={operators.length ? "등록한 보유 오퍼레이터" : "도감 미리보기"} className="grid grid-cols-3 gap-2 min-[560px]:grid-cols-6 sm:gap-3">{previewOperators.map((operator, index) => {
          const progress = state.roster[operator.id];
          return <li key={operator.id} className={index >= 3 ? "hidden min-w-0 min-[560px]:block" : "min-w-0"}><Button variant="ghost" size="content" className="group h-full w-full flex-col gap-0 overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/80 p-0 text-left text-slate-100 hover:bg-slate-800 hover:text-white dark:hover:bg-slate-800" onClick={() => onTab("roster")} aria-label={`${operator.name} ${progress ? `E${progress.elite} Lv.${progress.level}` : "도감 보기"}`}>
            <div className="relative w-full bg-gradient-to-b from-slate-700/60 to-slate-900/30"><OperatorAvatar operator={operator} size={160} className="mx-auto aspect-square w-full max-w-32 transition-transform group-hover:scale-105" /><span className="absolute bottom-1 left-1.5 rounded bg-slate-950/80 px-1 text-[9px] text-amber-300" aria-label={`${operator.rarity}성`}>{"★".repeat(operator.rarity)}</span></div>
            <span className="block w-full px-2 py-2"><span className="block text-xs font-semibold break-words">{operator.name}</span><span className="mt-1 block text-[10px] font-normal text-cyan-200">{progress ? `E${progress.elite} · Lv.${progress.level}` : professionNames[operator.profession]}</span></span>
          </Button></li>;
        })}</ul></>}
      </div>
      <div className="relative grid grid-cols-2 border-t border-slate-700/60 bg-slate-950/50 sm:grid-cols-4">{[
        { label: "보유", value: owned, unit: "명", tab: "roster" },
        { label: "육성 목표", value: state.goals.length, unit: "개", tab: "training" },
        { label: "모집 예산", value: pulls, unit: "회", tab: "future" },
        { label: "부족 재료", value: missing.length, unit: "종", tab: "training" },
      ].map((stat) => <Button key={stat.label} size="content" variant="ghost" className="justify-between gap-2 rounded-none px-4 py-3 text-slate-100 hover:bg-slate-800 hover:text-white dark:hover:bg-slate-800 sm:flex-col sm:items-start sm:gap-1 sm:px-5" onClick={() => onTab(stat.tab)}><span className="text-[11px] font-normal text-slate-400">{stat.label}</span><span className={`text-lg font-semibold tabular-nums ${stat.label === "부족 재료" && stat.value > 0 ? "text-amber-300" : ""}`}>{numberText(stat.value)}<span className="ml-1 text-[10px] font-normal text-slate-400">{stat.unit}</span></span></Button>)}</div>
    </section>

    <div aria-label="빠른 도구" className="grid grid-cols-3 gap-2">{quickActions.map(({ title, icon: Icon, onClick }) => <Button key={title} variant="outline" size="content" aria-label={title} className="min-h-11 gap-1.5 px-2 py-3 text-xs sm:text-sm" onClick={onClick}><Icon className="size-4 text-cyan-600 dark:text-cyan-400" /><span className="min-w-0 break-keep">{title}</span></Button>)}</div>

    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <Panel title="육성 목표" action={<Button variant="ghost" size="content" className="text-xs" onClick={() => onTab("training")}>계획 보기<ArrowRight /></Button>}>
          {!state.goals.length ? <div><Empty>계산할 오퍼레이터와 목표를 선택하세요. 필요한 재료와 파밍 경로를 확인할 수 있습니다.</Empty><Button size="content" className="mt-3" disabled={disabled || !firstOperator} onClick={() => { if (firstOperator) onGoal(firstOperator); }}><Plus />목표 추가</Button></div> : <div className="space-y-3">{[...state.goals].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)).slice(0, 3).map((goal) => {
            const operator = catalog.operators.find((item) => item.id === goal.operatorId);
            const current = state.roster[goal.operatorId];
            const result = plan.goals.find((item) => item.id === goal.id);
            const levelChanged = !current || current.elite !== goal.target.elite || current.level !== goal.target.level;
            const masteryChanges = Object.entries(goal.target.masteries).filter(([id, rank]) => rank > (current?.masteries[id] ?? 0));
            const moduleChanges = Object.entries(goal.target.modules).filter(([id, rank]) => rank > (current?.modules[id] ?? 0));
            return <article key={goal.id} className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3"><div className="flex min-w-0 gap-3">{operator && <OperatorAvatar operator={operator} className="size-16 shrink-0 rounded-lg bg-muted/60" />}<div className="min-w-0 flex-1"><p className="text-[10px] text-cyan-700 dark:text-cyan-400">우선순위 {goal.priority}</p><h3 className="mt-1 text-sm font-semibold break-words">{operator?.name ?? goal.operatorId}</h3><div className="mt-1 space-y-1 text-[11px] leading-relaxed tabular-nums">
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">{levelChanged && <><span className="text-muted-foreground">{current ? `E${current.elite} Lv.${current.level}` : "미등록"}</span><ArrowRight className="size-3 text-muted-foreground" /></>}<span className="font-medium">E{goal.target.elite} Lv.{goal.target.level}</span><span className="text-muted-foreground">· 스킬 {current && current.skillLevel !== goal.target.skillLevel ? `${current.skillLevel} → ${goal.target.skillLevel}` : goal.target.skillLevel}</span></p>
              {masteryChanges.map(([id, rank]) => {
                const skillIndex = operator?.skills.findIndex((skill) => skill.id === id) ?? -1;
                const skill = operator?.skills[skillIndex];
                return <p key={id} className="break-words text-cyan-700 dark:text-cyan-300">{skill ? `S${skillIndex + 1} ${skill.name}` : `특화 ${id}`} · M{current?.masteries[id] ?? 0} → M{rank}</p>;
              })}
              {moduleChanges.map(([id, rank]) => {
                const equipment = operator?.modules.find((item) => item.id === id);
                return <p key={id} className="break-words text-cyan-700 dark:text-cyan-300">모듈 {equipment ? `${equipment.type.toUpperCase()} · ${equipment.name}` : id} · {current?.modules[id] ?? 0} → {rank}단계</p>;
              })}
            </div></div></div>{result && <div className="mt-3 border-t border-border/50 pt-3">{result.warnings.length ? <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">{result.warnings[0]}</p> : <><p className="mb-2 text-[10px] text-muted-foreground">필요 재료{result.experience > 0 ? ` · 경험치 ${numberText(result.experience)}` : ""}</p>{Object.values(result.costs).some((value) => value > 0) ? <MaterialCost costs={result.costs} items={catalog.items} limit={4} /> : <p className="text-xs text-muted-foreground">추가로 필요한 재료가 없습니다.</p>}</>}</div>}</article>;
          })}{state.goals.length > 3 && <p className="text-xs text-muted-foreground">외 {numberText(state.goals.length - 3)}개 목표는 육성·파밍에서 확인하세요.</p>}</div>}
        </Panel>

      </div>

      <div className="min-w-0 space-y-4">
        <Panel title="이어서 할 준비" action={<ListChecks className="size-4 text-cyan-600 dark:text-cyan-400" />}>
          {checklist.total > 0 ? <><div className="mb-4"><div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-muted-foreground">진행 중인 공략의 준비 목표</span><span className="tabular-nums">{checklist.completed} / {checklist.total}개 완료</span></div><Progress value={checklist.completed / checklist.total * 100} aria-label="공략 준비 목표 완료율" className="h-1.5 [&_[data-slot=progress-indicator]]:bg-cyan-500" /></div>{checklist.pending.length > 0 ? <ul className="space-y-2">{checklist.pending.slice(0, 5).map(({ record, target, index }) => <li key={`${record.id}-${index}`}><Button asChild variant="ghost" size="content" className="w-full justify-start gap-3 rounded-lg bg-muted/25 p-3 text-left"><Link aria-label={`${target} ${record.title}`} href={{ pathname: "/games/workspaces/arknights", query: { recordId: record.id } }} prefetch={false} onNavigate={() => onTab("notes")}><span aria-hidden="true" className="size-4 shrink-0 rounded border border-border bg-background" /><span className="min-w-0 flex-1"><span className="block text-xs font-medium break-words">{target}</span><span className="mt-1 block text-[10px] font-normal break-words text-muted-foreground">{record.title}</span></span><ArrowUpRight className="size-3.5 text-muted-foreground" /></Link></Button></li>)}</ul> : <p className="flex items-center gap-2 text-xs text-muted-foreground"><Check className="size-4 text-cyan-600" />기록한 준비 목표를 모두 완료했습니다.</p>}{checklist.pending.length > 5 && <p className="mt-3 text-xs text-muted-foreground">미완료 목표 {numberText(checklist.pending.length)}개 중 5개를 표시합니다.</p>}</> : <div><p className="text-sm leading-relaxed text-muted-foreground">공략노트에 필요한 정예화·특화·모듈을 남기면 여기서 이어갈 수 있습니다.</p><Button variant="link" size="content" className="mt-2 px-0" onClick={() => onTab("notes")}>공략노트 열기<ArrowRight /></Button></div>}
        </Panel>

        <Panel title="다가오는 계획" action={<CalendarDays className="size-4 text-amber-600 dark:text-amber-400" />}>
          {nextPlan ? <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3"><div className="flex gap-3">{plannedOperator && <OperatorAvatar operator={plannedOperator} className="size-16 shrink-0 rounded-lg bg-muted/60" />}<div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="text-[10px]">{nextPlan.certainty === "confirmed" ? "확정" : "예상"}</Badge><span className="text-[11px] tabular-nums text-muted-foreground">{dayText(nextPlan.date)}</span></div><h3 className="mt-2 text-sm font-semibold break-words">{nextPlan.title}</h3></div></div><div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-amber-500/15 pt-3 text-xs"><span>모집 <strong className="font-semibold tabular-nums">{numberText(nextPlan.pulls)}회</strong></span><span>순오리지늄 <strong className="font-semibold tabular-nums">{numberText(nextPlan.primeCost)}개</strong></span></div></div> : <p className="text-sm leading-relaxed text-muted-foreground">등록한 미래 일정이 없습니다. 배너와 스킨 계획을 추가해 예산을 나눠보세요.</p>}
          <Button variant="link" size="content" className="mt-2 px-0" onClick={() => onTab("future")}>미래시 계획하기<ArrowRight /></Button>
        </Panel>

        <Panel title="한국 서버 일정 참고" description={`${dayText(catalog.fetchedAt)} 수집한 스냅샷 기준입니다.`}>
          {activities.length ? <div className="space-y-3">{activities.slice(0, 3).map((activity) => <div key={activity.id} className="border-l-2 border-cyan-500/50 pl-3"><p className="text-xs font-medium break-words">{activity.name}</p><p className="mt-1 text-[10px] tabular-nums text-muted-foreground">{dayText(activity.startAt)} — {dayText(activity.endAt)}</p></div>)}</div> : <p className="text-xs leading-relaxed text-muted-foreground">현재 날짜와 일치하는 일정이 스냅샷에 없습니다. 진행 여부와 보상은 공식 공지에서 확인하세요.</p>}
          <Button asChild variant="link" size="content" className="mt-2 px-0 text-xs"><a href="https://cafe.naver.com/arknightskor" target="_blank" rel="noreferrer">한국 공식 커뮤니티<ArrowUpRight /></a></Button>
        </Panel>
      </div>
    </div>
  </div>;
}
