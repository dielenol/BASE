"use client";

import { ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesColumnIncreasing, Check, CircleAlert, FlaskConical, Loader2, Plus, RefreshCw, Save, Search, Shield, Target, Ticket, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { FuturePanel } from "@/components/arknights/future";
import { arknightsDraftKey, readArknightsDraft, removeArknightsDraft, type ArknightsSessionDraft } from "@/components/arknights/drafts";
import { NotesPanel } from "@/components/arknights/notes";
import { dayText, Empty, MaterialCost, numberText, OperatorAvatar, Panel } from "@/components/arknights/primitives";
import { RecruitmentDialog } from "@/components/arknights/recruitment";
import { GoalDialog, RosterPanel } from "@/components/arknights/roster";
import { TrainingPanel } from "@/components/arknights/training";
import { TierListPanel } from "@/components/arknights/tier-list";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { ArknightsCatalog, ArknightsOperator } from "@/modules/arknights/catalog-types";
import { calculateTrainingPlan } from "@/modules/arknights/planning";
import { arknightsAccountStateSchema } from "@/modules/arknights/schemas";
import type { ArknightsAccount, ArknightsAccountState, OperatorProgress } from "@/modules/arknights/state";
import type { GameRecord } from "@/modules/game-hub/types";

const hubTabs = [{ id: "today", name: "오늘", icon: Shield }, { id: "roster", name: "오퍼레이터", icon: Users }, { id: "tier", name: "티어표", icon: ChartNoAxesColumnIncreasing }, { id: "training", name: "육성·파밍", icon: FlaskConical }, { id: "future", name: "미래시", icon: CalendarDays }, { id: "notes", name: "공략노트", icon: BookOpen }];

function readAccount(payload: unknown): ArknightsAccount {
  if (!payload || typeof payload !== "object" || !("account" in payload)) throw new Error("저장한 내용의 응답 형식이 올바르지 않습니다");
  const account = payload.account;
  if (!account || typeof account !== "object" || !("state" in account) || !("updatedAt" in account)) throw new Error("저장한 내용의 응답 형식이 올바르지 않습니다");
  const state = arknightsAccountStateSchema.parse(account.state);
  if (account.updatedAt !== null && (typeof account.updatedAt !== "string" || !Number.isFinite(Date.parse(account.updatedAt)))) throw new Error("저장한 내용의 응답 형식이 올바르지 않습니다");
  return { state, updatedAt: account.updatedAt as string | null };
}

type ArknightsHubProps = { userId: string; initialAccount: ArknightsAccount; catalog: ArknightsCatalog; legacyRecords: GameRecord[]; notes: ReactNode; initialTab?: string };

export function ArknightsHub(props: ArknightsHubProps) {
  return <ArknightsAccountEditor key={props.userId} {...props} />;
}

function ArknightsAccountEditor({ userId, initialAccount, catalog, legacyRecords, notes, initialTab = "today" }: ArknightsHubProps) {
  const [state, setState] = useState(initialAccount.state);
  const [saved, setSaved] = useState(initialAccount);
  const [tab, setTab] = useState(initialTab);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const [reloadOpen, setReloadOpen] = useState(false);
  const [recruitment, setRecruitment] = useState(false);
  const [goal, setGoal] = useState<{ operator: ArknightsOperator; target?: OperatorProgress }>();
  const [recovery, setRecovery] = useState<{ raw: string; draft: ArknightsSessionDraft | null } | null>(null);
  const [draftNotice, setDraftNotice] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const recoveryPending = useRef(false);
  const storedDraft = useRef<string | null>(null);
  const draftKey = arknightsDraftKey(userId);
  const locked = saving || recovery !== null;
  const dirty = JSON.stringify(state) !== JSON.stringify(saved.state);
  useEffect(() => {
    mounted.current = true;
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      storedDraft.current = raw;
      if (raw !== null) {
        let draft: ArknightsSessionDraft | null = null;
        try { draft = readArknightsDraft(raw); } catch { /* Preserve unreadable data until deliberate discard. */ }
        recoveryPending.current = true;
        // Browser-only recovery is read after hydration; no initial write can overwrite it.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRecovery({ raw, draft });
      }
    } catch { setDraftNotice("이 브라우저에서는 임시 초안을 읽을 수 없습니다. 이동하거나 새로고침하기 전에 변경사항을 저장하세요."); }
    return () => { mounted.current = false; };
  }, [draftKey]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function change(next: ArknightsAccountState) {
    if (inFlight.current || recoveryPending.current) return;
    setState(next); setMessage("");
    try {
      const raw = JSON.stringify({ version: 1, id: crypto.randomUUID(), state: next, baseUpdatedAt: saved.updatedAt } satisfies ArknightsSessionDraft);
      // Persist in the input event, before a following navigation can unmount the editor.
      window.sessionStorage.setItem(draftKey, raw); storedDraft.current = raw; setDraftNotice("");
    } catch { setDraftNotice("임시 초안을 보관하지 못했습니다. 이동하거나 새로고침하면 입력을 잃을 수 있으니 변경사항을 저장하세요."); }
  }
  function clearDraft(expected: string | null) {
    try { removeArknightsDraft(window.sessionStorage, draftKey, expected); }
    catch { if (mounted.current) setDraftNotice("임시 초안을 지우지 못했습니다. 다시 열면 이전 초안 복구 안내가 나타날 수 있습니다."); }
  }
  function recoverDraft() {
    if (!recovery?.draft) return;
    setState(recovery.draft.state);
    // Preserve the original CAS token even when the server changed while away.
    setSaved({ ...initialAccount, updatedAt: recovery.draft.baseUpdatedAt });
    const changed = recovery.draft.baseUpdatedAt !== initialAccount.updatedAt;
    setConflict(changed);
    setError(changed ? "초안 작성 후 사이트에 저장한 내용이 바뀌었습니다. 복구한 입력을 확인하고 저장한 내용을 불러와 다시 편집하세요." : "");
    setMessage("이 탭에 보관된 초안을 복구했습니다.");
    recoveryPending.current = false; setRecovery(null);
  }
  function discardDraft() {
    if (!recovery) return;
    clearDraft(recovery.raw); storedDraft.current = null;
    recoveryPending.current = false; setRecovery(null);
  }
  async function save() {
    if (inFlight.current || recoveryPending.current || !dirty) return;
    inFlight.current = true; setSaving(true); setError(""); setMessage("");
    const submittedDraft = storedDraft.current;
    try {
      const account = readAccount(await requestJson<unknown>("/api/v1/arknights/account", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state, expectedUpdatedAt: saved.updatedAt }) }, "변경사항을 저장하지 못했습니다."));
      clearDraft(submittedDraft);
      if (!mounted.current) return;
      storedDraft.current = null; setState(account.state); setSaved(account); setConflict(false); setMessage("변경사항을 저장했습니다.");
    } catch (cause) { if (mounted.current) { setConflict(cause instanceof ClientRequestError && cause.status === 409); setError(getClientRequestMessage(cause, "저장 응답을 확인하지 못했습니다. 입력은 보존되어 있습니다. 다시 시도하세요.")); } }
    finally { inFlight.current = false; if (mounted.current) setSaving(false); }
  }
  async function reload() {
    if (inFlight.current || recoveryPending.current) return;
    inFlight.current = true; setSaving(true); setError("");
    const discardedDraft = storedDraft.current;
    try { const account = readAccount(await requestJson<unknown>("/api/v1/arknights/account", { cache: "no-store" }, "저장한 내용을 불러오지 못했습니다.")); clearDraft(discardedDraft); if (!mounted.current) return; storedDraft.current = null; setState(account.state); setSaved(account); setConflict(false); setMessage("저장한 내용을 불러왔습니다."); setReloadOpen(false); }
    catch (cause) { if (mounted.current) setError(getClientRequestMessage(cause, "저장한 내용을 확인하지 못했습니다. 입력은 보존되어 있습니다.")); }
    finally { inFlight.current = false; if (mounted.current) setSaving(false); }
  }
  function addGoal(operator: ArknightsOperator, target?: OperatorProgress) { setGoal({ operator, target }); }
  return <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-8" data-arknights-hub>
    <header className="space-y-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">명일방주</h1><p className="mt-1 text-sm text-muted-foreground">보유 현황 · 육성 재료 · 픽업 일정</p></div>
      <div className="flex flex-wrap items-center justify-between gap-3"><div aria-live="polite" className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">{dirty ? <CircleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" /> : <Check className="size-4 shrink-0" />}<span>{dirty ? "저장하지 않은 변경사항" : message || (saved.updatedAt ? `마지막 저장 ${dayText(saved.updatedAt)}` : "저장한 내용 없음")}</span></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="content" disabled={locked} onClick={() => setReloadOpen(true)}><RefreshCw />저장한 내용 불러오기</Button><Button size="content" disabled={!dirty || locked} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : <Save />}변경사항 저장</Button></div></div>
    </header>
    {draftNotice && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">{draftNotice}</p>}
    {error && <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm"><p>{error}</p>{conflict && <div className="mt-2 flex flex-wrap items-center gap-3"><p className="text-xs text-muted-foreground">다른 화면에서 저장한 내용이 바뀌었습니다. 현재 입력을 보존했습니다. 저장한 내용을 확인한 뒤 다시 편집하세요.</p><Button variant="outline" size="content" onClick={() => setReloadOpen(true)} disabled={locked}>저장한 내용 불러오기</Button></div>}</div>}
    <Tabs value={tab} onValueChange={setTab} className="gap-5"><TabsList aria-label="명일방주 작업 공간" variant="line" className="grid w-full grid-cols-3 gap-1 rounded-xl border border-border/60 bg-card p-1.5 group-data-horizontal/tabs:h-auto min-[640px]:grid-cols-6">{hubTabs.map(({ id, name, icon: Icon }) => <TabsTrigger key={id} value={id} className="h-auto min-h-11 gap-1.5 rounded-lg px-1.5 py-2.5 text-[11px] whitespace-normal after:hidden data-active:bg-cyan-500/10 data-active:text-cyan-700 sm:text-sm dark:data-active:text-cyan-300"><Icon className="size-3.5" /><span>{name}</span></TabsTrigger>)}</TabsList>
      <TabsContent value="today"><TodayPanel catalog={catalog} state={state} onTab={setTab} onRecruitment={() => setRecruitment(true)} onGoal={addGoal} disabled={locked} /></TabsContent>
      <TabsContent value="roster"><RosterPanel catalog={catalog} state={state} onChange={change} onGoal={addGoal} disabled={locked} /></TabsContent>
      <TabsContent value="tier"><TierListPanel catalog={catalog} state={state} /></TabsContent>
      <TabsContent value="training"><TrainingPanel catalog={catalog} state={state} onChange={change} onGoal={addGoal} disabled={locked} /></TabsContent>
      <TabsContent value="future"><FuturePanel state={state} onChange={change} disabled={locked} /></TabsContent>
      <TabsContent value="notes"><NotesPanel catalog={catalog} state={state} records={legacyRecords} notes={notes} onChange={change} onGoal={addGoal} disabled={locked} /></TabsContent>
    </Tabs>
    <footer className="space-y-2 border-t border-border/60 pt-4 text-[10px] leading-relaxed text-muted-foreground"><p>게임 데이터 {dayText(catalog.fetchedAt)} 수집 · 드롭 통계 {dayText(catalog.farming.fetchedAt)} 수집 · KR 스냅샷 기준</p><div className="flex flex-wrap gap-x-4 gap-y-1">{catalog.sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">{source.id}<ArrowUpRight className="size-3" /></a>)}</div>{catalog.limitations.map((limitation) => <p key={limitation}>{limitation}</p>)}</footer>
    {recruitment && <RecruitmentDialog catalog={catalog} state={state} onClose={() => setRecruitment(false)} />}
    {goal && <GoalDialog key={goal.operator.id} operator={goal.operator} current={state.roster[goal.operator.id]} initialTarget={goal.target} operators={catalog.operators} onOperatorChange={(operator) => setGoal({ operator })} disabled={locked} onClose={() => setGoal(undefined)} onAdd={(target, priority) => change({ ...state, goals: [...state.goals, { id: crypto.randomUUID(), operatorId: goal.operator.id, target, priority }] })} />}
    <AlertDialog open={recovery !== null}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{recovery?.draft ? "저장하지 않은 초안을 복구할까요?" : "임시 초안을 읽을 수 없습니다"}</AlertDialogTitle><AlertDialogDescription>{recovery?.draft ? (recovery.draft.baseUpdatedAt !== initialAccount.updatedAt ? "초안 작성 후 사이트에 저장한 내용이 바뀌었습니다. 초안을 복구해도 이전 저장 기준을 유지하므로 저장한 내용을 덮어쓰지 않습니다. 입력을 확인한 뒤 저장한 내용과 비교하세요." : "이 탭에서 저장하지 않은 오퍼레이터·재료·일정 입력을 찾았습니다. 초안을 복구하거나 버리고 사이트에 저장한 내용으로 시작하세요.") : "형식을 확인할 수 없는 초안은 자동으로 삭제하지 않았습니다. 버리기를 선택하면 이 탭의 초안을 지우고 사이트에 저장한 내용으로 시작합니다."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel onClick={discardDraft}>초안 버리기</AlertDialogCancel>{recovery?.draft && <AlertDialogAction onClick={recoverDraft}>초안 복구</AlertDialogAction>}</AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={reloadOpen} onOpenChange={setReloadOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{dirty ? "변경사항을 버리고 다시 불러올까요?" : "저장한 내용을 불러올까요?"}</AlertDialogTitle><AlertDialogDescription>{dirty ? "현재 저장하지 않은 오퍼레이터·재료·일정 변경사항이 사라집니다. 사이트에 저장한 내용을 불러옵니다." : "사이트에 저장한 내용을 불러옵니다."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={locked}>취소</AlertDialogCancel><AlertDialogAction disabled={locked} onClick={(event) => { event.preventDefault(); void reload(); }}>{saving ? "불러오는 중…" : "불러오기"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function TodayPanel({ catalog, state, onTab, onRecruitment, onGoal, disabled }: { catalog: ArknightsCatalog; state: ArknightsAccountState; onTab: (tab: string) => void; onRecruitment: () => void; onGoal: (operator: ArknightsOperator) => void; disabled: boolean }) {
  const plan = calculateTrainingPlan(catalog, state);
  const [now] = useState(() => Date.now());
  const activities = catalog.activities.filter((activity) => Date.parse(activity.startAt) <= now && Date.parse(activity.endAt) > now);
  const nextPlan = [...state.plans].filter((item) => item.date >= new Date(now).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })).sort((a, b) => a.date.localeCompare(b.date))[0];
  const owned = Object.keys(state.roster).length;
  const hasPersonalData = owned > 0 || Object.values(state.inventory).some((quantity) => quantity > 0) || state.goals.length > 0 || state.plans.length > 0 || state.budget.orundum > 0 || state.budget.originium > 0 || state.budget.tickets > 0 || state.budget.monthlyCard;
  const firstOperator = catalog.operators.find((operator) => state.roster[operator.id]) ?? catalog.operators[0];
  const quickActions = [
    { id: "training", title: "육성 계산", description: "목표까지 필요한 재료와 파밍 경로 계산", icon: FlaskConical, onClick: () => onTab("training") },
    { id: "recruitment", title: "공개모집", description: "태그 조합별 희귀도와 모집 후보 확인", icon: Ticket, onClick: onRecruitment },
    { id: "roster", title: "오퍼레이터 검색", description: "이름·직군·희귀도로 찾고 육성 상태 기록", icon: Search, onClick: () => onTab("roster") },
  ];
  const statistics = [{ title: "보유 오퍼레이터", value: owned, unit: "명", icon: Users, action: "roster" }, { title: "육성 목표", value: state.goals.length, unit: "개", icon: Target, action: "training" }, { title: "현재 모집 예산", value: Math.floor(state.budget.orundum / 600) + state.budget.tickets, unit: "회", icon: Ticket, action: "future" }, { title: "부족 재료", value: plan.materials.filter((item) => item.missing > 0).length, unit: "종", icon: FlaskConical, action: "training" }];
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">{quickActions.map(({ id, title, description, icon: Icon, onClick }) => <Button key={id} variant="outline" size="content" aria-label={title} aria-describedby={`ark-quick-${id}-description`} className="items-start justify-start gap-3 rounded-xl p-4 text-left" onClick={onClick}><Icon className="mt-0.5 size-5 text-cyan-600 dark:text-cyan-400" /><span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span id={`ark-quick-${id}-description`} className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">{description}</span></span></Button>)}</div>
    {!hasPersonalData && <p className="text-xs leading-relaxed text-muted-foreground">육성할 오퍼레이터와 목표부터 선택하세요. 전체 보유 목록을 먼저 등록할 필요는 없습니다.</p>}
    {hasPersonalData && <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">{statistics.map(({ title, value, unit, icon: Icon, action }) => <Button key={title} variant="outline" size="content" className="items-start justify-start rounded-2xl p-3 text-left sm:p-4" onClick={() => onTab(action)}><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2 text-[10px] font-normal text-muted-foreground sm:text-xs"><Icon className="size-3.5 text-cyan-600 dark:text-cyan-400" /><span>{title}</span></div><p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{numberText(value)}<span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span></p></div></Button>)}</div>}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"><Panel title="육성 목표" action={<Button variant="ghost" size="content" onClick={() => onTab("training")}>계획 보기<ArrowRight /></Button>}>
      {!state.goals.length ? <div><Empty>계산할 오퍼레이터와 목표를 선택하세요. 필요한 재료와 파밍 경로를 확인할 수 있습니다.</Empty><Button size="content" className="mt-4" disabled={disabled || !firstOperator} onClick={() => { if (firstOperator) onGoal(firstOperator); }}><Plus />목표 추가</Button></div> : <div className="space-y-3">{[...state.goals].sort((a, b) => a.priority - b.priority).slice(0, 3).map((goal) => { const operator = catalog.operators.find((item) => item.id === goal.operatorId); const result = plan.goals.find((item) => item.id === goal.id); return <div key={goal.id} className="flex min-w-0 gap-3 rounded-xl bg-muted/35 p-3">{operator && <OperatorAvatar operator={operator} className="size-16 shrink-0 rounded-lg bg-background" />}<div className="min-w-0"><p className="text-[10px] text-cyan-600 dark:text-cyan-400">우선순위 {goal.priority}</p><h3 className="mt-0.5 text-sm font-semibold">{operator?.name ?? goal.operatorId} <span className="text-xs font-normal text-muted-foreground">E{goal.target.elite} Lv.{goal.target.level}</span></h3>{result && <div className="mt-2"><MaterialCost costs={result.costs} items={catalog.items} limit={4} /></div>}</div></div>; })}</div>}
    </Panel><div className="space-y-4"><Panel title="다가오는 계획">{nextPlan ? <div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{nextPlan.certainty === "confirmed" ? "확정" : "예상"}</Badge><span className="text-xs text-muted-foreground">{dayText(nextPlan.date)}</span></div><h3 className="mt-3 text-lg font-semibold break-words">{nextPlan.title}</h3><p className="mt-2 text-xs text-muted-foreground">모집 {numberText(nextPlan.pulls)}회 · 순오리지늄 {numberText(nextPlan.primeCost)}개</p></div> : <p className="text-sm text-muted-foreground">등록한 미래 일정이 없습니다.</p>}<Button variant="link" size="content" className="mt-2 px-0" onClick={() => onTab("future")}>미래시 계획하기<ArrowRight /></Button></Panel></div></div>
    <Panel title="한국 서버 일정 참고" description={`게임 데이터 ${dayText(catalog.fetchedAt)} 수집 시점의 일정입니다. 진행 여부와 상세 보상은 공식 공지를 확인하세요.`}>{activities.length ? <div className="grid gap-3 sm:grid-cols-2">{activities.slice(0, 4).map((activity) => <div key={activity.id} className="rounded-xl border p-3"><p className="text-sm font-medium">{activity.name}</p><p className="mt-1 text-xs text-muted-foreground">{dayText(activity.startAt)} — {dayText(activity.endAt)}</p></div>)}</div> : <p className="text-xs leading-relaxed text-muted-foreground">현재 날짜와 일치하는 일정이 스냅샷에 없습니다. 실시간 이벤트 상태는 공식 공지에서 확인하세요.</p>}<Button asChild variant="link" size="content" className="mt-2 px-0"><a href="https://cafe.naver.com/arknightskor" target="_blank" rel="noreferrer">한국 공식 커뮤니티<ArrowUpRight /></a></Button></Panel>
  </div>;
}
