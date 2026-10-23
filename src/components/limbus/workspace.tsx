"use client";

import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Database, Download, Flag, Loader2, Save, Shield, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { GameNotebookButton } from "@/components/game-notebook-button";
import { GameLogo } from "@/components/game-workspace-visuals";
import { CatalogImage } from "@/components/limbus/catalog-image";
import { LimbusCollection } from "@/components/limbus/collection";
import { LimbusDecks } from "@/components/limbus/decks";
import { LimbusDungeon } from "@/components/limbus/dungeon";
import { LimbusGrowth } from "@/components/limbus/growth";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { GameRecord, GameRecordSummary } from "@/modules/game-hub/types";
import { calculateGrowthPlan } from "@/modules/limbus/calculations";
import { importLegacyDeck, limbusWeekKey } from "@/modules/limbus/planning";
import { validateLimbusCatalogState } from "@/modules/limbus/validation";
import { sinnerName, type LimbusCatalog } from "@/modules/limbus/types";
import { limbusWorkspaceSchema, type LimbusWorkspace as WorkspaceState, type LimbusWorkspaceSnapshot } from "@/modules/limbus/workspace";

type SessionDraft = { version: 1; state: WorkspaceState; baseUpdatedAt: string | null };

const TABS = [{ key: "overview", label: "내 현황" }, { key: "collection", label: "도감·보유" }, { key: "decks", label: "덱 편성" }, { key: "dungeon", label: "거울 던전" }, { key: "growth", label: "육성·계산" }] as const;

export function LimbusWorkspace({ catalog, initial, legacyRecords, initialTab = "overview", currentWeek, userId }: { userId: string; catalog: LimbusCatalog; initial: LimbusWorkspaceSnapshot; legacyRecords: GameRecordSummary[]; initialTab?: string; currentWeek: string }) {
  const router = useRouter();
  const [state, setState] = useState(initial.state);
  const [saved, setSaved] = useState(initial);
  const [tab, setTab] = useState(TABS.some((item) => item.key === initialTab) ? initialTab : "overview");
  const [pending, setPending] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);
  const [backupReading, setBackupReading] = useState(false);
  const [recovery, setRecovery] = useState<SessionDraft | null>(null);
  const [draftNotice, setDraftNotice] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [reloadConfirm, setReloadConfirm] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupError, setBackupError] = useState("");
  const [week, setWeek] = useState(currentWeek);
  const [imported, setImported] = useState<WorkspaceState | null>(null);
  const [navigation, setNavigation] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const codeBusyRef = useRef(false);
  const backupReadToken = useRef(0);
  const backupReadActive = useRef(false);
  const backupOpenRef = useRef(false);
  const draftReady = useRef(false);
  const recoveryPending = useRef(false);
  const draftKey = `life-os-limbus-draft:${userId}`;
  const locked = pending || codeBusy || backupReading || recovery !== null;
  const operationBusy = useCallback(() => inFlight.current || codeBusyRef.current || backupReadActive.current || recoveryPending.current, []);
  const changeWorkspace = useCallback((next: WorkspaceState) => { if (!operationBusy()) setState(next); }, [operationBusy]);
  const handleCodeBusyChange = useCallback((busy: boolean) => { codeBusyRef.current = busy; if (mounted.current) setCodeBusy(busy); }, []);
  const dirty = JSON.stringify(state) !== JSON.stringify(saved.state);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; backupReadToken.current += 1; backupReadActive.current = false; };
  }, []);

  useEffect(() => {
    draftReady.current = false;
    recoveryPending.current = false;
    try {
      const stored = window.sessionStorage.getItem(draftKey);
      if (stored) {
        const value: unknown = JSON.parse(stored);
        if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1 || !("state" in value) || !("baseUpdatedAt" in value) || !(value.baseUpdatedAt === null || (typeof value.baseUpdatedAt === "string" && Number.isFinite(Date.parse(value.baseUpdatedAt))))) throw new Error("invalid draft");
        const parsed = limbusWorkspaceSchema.safeParse(value.state);
        if (!parsed.success || validateLimbusCatalogState(parsed.data, catalog)) throw new Error("invalid draft");
        if (JSON.stringify(parsed.data) !== JSON.stringify(initial.state)) {
          recoveryPending.current = true;
          // Read the validated browser-only snapshot after hydration, never during server rendering.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setRecovery({ version: 1, state: parsed.data, baseUpdatedAt: value.baseUpdatedAt });
        }
      }
    } catch {
      setDraftNotice("브라우저의 임시 초안을 읽지 못했습니다. 필요한 기록은 백업 파일로 보관해 주세요.");
    } finally { draftReady.current = true; }
  }, [catalog, draftKey, initial.state]);

  useEffect(() => {
    if (!draftReady.current || recoveryPending.current) return;
    try {
      if (dirty) window.sessionStorage.setItem(draftKey, JSON.stringify({ version: 1, state, baseUpdatedAt: saved.updatedAt } satisfies SessionDraft));
      else window.sessionStorage.removeItem(draftKey);
    } catch {
      // Report failure of this external storage write without blocking the editor.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraftNotice("이 브라우저에서는 임시 초안을 보관할 수 없습니다. 이동 전에 저장하거나 백업 파일을 내려받아 주세요.");
    }
  }, [dirty, draftKey, saved.updatedAt, state]);

  function removeSessionDraft() {
    try { window.sessionStorage.removeItem(draftKey); }
    catch { setDraftNotice("브라우저의 임시 초안을 지우지 못했습니다. 이 기기에서 다시 열면 초안 복구 안내가 나타날 수 있습니다."); }
  }

  function changeBackupOpen(open: boolean) {
    if (open && operationBusy()) return;
    backupOpenRef.current = open;
    backupReadToken.current += 1;
    backupReadActive.current = false;
    setBackupReading(false); setImported(null); setBackupError(""); setBackupOpen(open);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setWeek(limbusWeekKey()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function navigateTab(value: string) {
    if (operationBusy()) return;
    selectTab(value);
  }

  function selectTab(value: string) {
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  useEffect(() => {
    if (!dirty && !locked) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (!dirty && !operationBusy()) return;
      event.preventDefault(); event.stopPropagation();
      if (operationBusy()) return;
      setNavigation(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", click, true); };
  }, [dirty, locked, operationBusy]);

  function downloadBackup() {
    if (operationBusy()) return;
    const blob = new Blob([JSON.stringify({ kind: "life-os-limbus", exportedAt: new Date().toISOString(), catalogVersion: catalog.metadata.version, state }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `limbus-${new Date().toISOString().slice(0, 10)}.json`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function save(): Promise<boolean> {
    if (operationBusy()) return false;
    const parsed = limbusWorkspaceSchema.safeParse(state);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "입력 내용을 확인해 주세요."); return false; }
    const catalogError = validateLimbusCatalogState(parsed.data, catalog);
    if (catalogError) { setError(catalogError); return false; }
    inFlight.current = true; setPending(true); setError("");
    try {
      const next = await requestJson<LimbusWorkspaceSnapshot>("/api/v1/limbus/workspace", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: parsed.data, expectedUpdatedAt: saved.updatedAt }) }, "림버스 기록을 저장하지 못했습니다.");
      setState(next.state); setSaved(next); setConflict(false); toast.success("관리실 기록을 저장했습니다.");
      return true;
    } catch (failure) {
      setError(getClientRequestMessage(failure));
      if (failure instanceof ClientRequestError && failure.status === 409) setConflict(true);
      return false;
    } finally { inFlight.current = false; setPending(false); }
  }

  async function reload() {
    if (operationBusy()) return;
    inFlight.current = true; setPending(true); setError("");
    try { const next = await requestJson<LimbusWorkspaceSnapshot>("/api/v1/limbus/workspace", { cache: "no-store" }); setState(next.state); setSaved(next); setConflict(false); setReloadConfirm(false); }
    catch (failure) { setError(getClientRequestMessage(failure)); }
    finally { inFlight.current = false; setPending(false); }
  }

  async function importRecord(summary: GameRecordSummary) {
    if (operationBusy() || state.decks.length >= 50) return;
    inFlight.current = true; setPending(true); setError("");
    try {
      const { record } = await requestJson<{ record: GameRecord }>(`/api/v1/game-workspaces/limbus-company/records/${summary.id}`);
      const deck = importLegacyDeck(record, catalog, crypto.randomUUID());
      setState((current) => ({ ...current, decks: [...current.decks, deck], selectedDeckId: deck.id }));
      selectTab("decks"); toast.success("이전 기록을 새 덱으로 가져왔습니다. 편성을 확인하고 저장하세요.");
    } catch (failure) { setError(getClientRequestMessage(failure)); }
    finally { inFlight.current = false; setPending(false); }
  }

  async function readBackup(file: File | undefined) {
    if (!file || inFlight.current || codeBusyRef.current || !backupOpenRef.current) return;
    const token = ++backupReadToken.current;
    const currentRead = () => mounted.current && backupOpenRef.current && backupReadToken.current === token;
    backupReadActive.current = true;
    setBackupReading(true); setImported(null); setBackupError("");
    try {
      if (file.size > 1_000_000) throw new Error("1MB 이하의 백업 파일을 선택하세요.");
      const text = await file.text();
      if (!currentRead()) return;
      const value: unknown = JSON.parse(text);
      if (!value || typeof value !== "object" || !("kind" in value) || value.kind !== "life-os-limbus" || !("state" in value)) throw new Error("Life OS 림버스 백업 파일이 아닙니다.");
      const parsed = limbusWorkspaceSchema.safeParse(value.state);
      if (!parsed.success) throw new Error("백업 데이터의 형식이 올바르지 않습니다.");
      const catalogError = validateLimbusCatalogState(parsed.data, catalog);
      if (catalogError) throw new Error(catalogError);
      setImported(parsed.data);
    } catch (failure) {
      if (currentRead()) { setImported(null); setBackupError(failure instanceof Error ? failure.message : "백업을 읽지 못했습니다."); }
    } finally {
      if (currentRead()) { backupReadActive.current = false; setBackupReading(false); }
    }
  }

  const props = { catalog, state, onChange: changeWorkspace, disabled: locked };
  return <div className="min-w-0 space-y-6" data-game-workspace="limbus-company" data-testid="limbus-workspace">
    <Link href="/games" className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />게임 허브</Link>
    <header className="relative isolate overflow-hidden rounded-2xl border bg-card p-5 sm:p-7">
      <div className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-2/3 bg-gradient-to-l from-red-950/15 to-transparent" />
      <div className="flex flex-wrap items-start justify-between gap-5"><div className="flex min-w-0 items-center gap-4"><GameLogo gameKey="limbus-company" framed className="h-16 w-20 shrink-0 sm:w-28" sizes="112px" /><div className="min-w-0"><p className="mb-2 font-mono text-[10px] tracking-[0.2em] text-muted-foreground">MANAGER’S DESK</p><h1 className="text-xl font-semibold tracking-tight sm:text-3xl">림버스 컴퍼니</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">보유한 인격부터 다음 탐색까지, 나의 관리실.</p></div></div><div className="flex flex-wrap gap-2"><GameNotebookButton gameKey="limbus-company" disabled={locked || dirty} /><Button variant="outline" disabled={locked} onClick={() => changeBackupOpen(true)}><Download />백업</Button><Button variant="ghost" onClick={() => setSourceOpen(true)}><Database />데이터 정보</Button></div></div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4 text-xs text-muted-foreground"><Badge variant="secondary">인격 {catalog.identities.length}</Badge><Badge variant="secondary">E.G.O {catalog.egos.length}</Badge><Badge variant="secondary">기프트 {catalog.gifts.length}</Badge><span className="ml-auto">자료 기준 {catalog.metadata.updatedAt.slice(0, 10)}</span></div>
    </header>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3" aria-label="관리실 저장 상태"><p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">{locked ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}{locked ? "처리 중…" : dirty ? "저장되지 않은 변경이 있습니다." : saved.updatedAt ? "모든 변경이 저장되었습니다." : "보유 정보를 등록하고 관리실을 시작하세요."}</p><Button disabled={locked || !dirty || conflict} onClick={() => void save()}><Save />관리실 저장</Button></div>
    {draftNotice && <p role="status" className="rounded-lg border px-4 py-3 text-xs text-muted-foreground">{draftNotice}</p>}
    {error && <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p>{error}</p>{conflict && <><p className="text-muted-foreground">다른 화면에서 저장한 변경이 있습니다. 현재 초안을 백업한 뒤 최신 기록을 불러와 주세요.</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={locked} onClick={downloadBackup}>현재 초안 백업</Button><Button variant="outline" disabled={locked} onClick={() => setReloadConfirm(true)}>최신 기록 불러오기</Button></div></>}</div>}

    <Tabs value={tab} onValueChange={navigateTab} className="gap-6">
      <TabsList aria-label="림버스 관리실 메뉴" className="grid w-full grid-cols-3 gap-1 p-1 group-data-horizontal/tabs:h-auto sm:grid-cols-5">{TABS.map((item) => <TabsTrigger key={item.key} value={item.key} disabled={locked} className="min-h-11 px-2 text-xs sm:text-sm">{item.label}</TabsTrigger>)}</TabsList>
      <TabsContent value="overview"><Overview {...props} currentWeek={week} onTab={navigateTab} legacyRecords={legacyRecords} onImport={(record) => void importRecord(record)} /></TabsContent>
      <TabsContent value="collection"><LimbusCollection {...props} /></TabsContent>
      <TabsContent value="decks"><LimbusDecks {...props} onBusyChange={handleCodeBusyChange} /></TabsContent>
      <TabsContent value="dungeon"><LimbusDungeon {...props} /></TabsContent>
      <TabsContent value="growth"><LimbusGrowth {...props} /></TabsContent>
    </Tabs>
    <footer className="border-t pt-5 text-xs leading-6 text-muted-foreground">비공식 개인 관리 도구 · 게임 내 보유·진행 정보는 직접 기록합니다. 이미지와 게임 콘텐츠 © Project Moon.</footer>

    <Dialog open={sourceOpen} onOpenChange={setSourceOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>게임 데이터와 이미지</DialogTitle><DialogDescription>자료의 버전과 출처를 확인하세요.</DialogDescription></DialogHeader><p className="text-sm leading-7">{catalog.metadata.localizationNote}</p><p className="break-all font-mono text-xs">{catalog.metadata.version}</p><ul className="space-y-3">{catalog.metadata.sources.map((source) => <li key={source.url}><a className="text-sm underline underline-offset-4" href={source.url} target="_blank" rel="noreferrer">{source.name}</a>{source.revision && <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">{source.revision}</p>}</li>)}</ul><p className="text-xs leading-6 text-muted-foreground">인격·E.G.O·기프트·테마팩·이벤트 이미지는 원본 자료에서 최적화해 함께 제공합니다. 자료 갱신과 개인 기록 저장은 분리되어 있습니다.</p></DialogContent></Dialog>
    <Dialog open={backupOpen} onOpenChange={changeBackupOpen}><DialogContent><DialogHeader><DialogTitle>관리실 백업</DialogTitle><DialogDescription>보유·덱·탐색·육성 계획을 JSON 파일로 보관하거나 복원합니다.</DialogDescription></DialogHeader><Button variant="outline" disabled={locked} onClick={downloadBackup}><Download />현재 기록 내려받기</Button>{backupReading && <p role="status" className="text-sm text-muted-foreground">백업 파일을 읽는 중… 다른 파일을 선택하면 새 파일을 사용합니다.</p>}{backupError && <p role="alert" className="text-sm text-destructive">{backupError}</p>}<div className="space-y-2"><Label htmlFor="limbus-backup-file">백업 파일 가져오기</Label><Input id="limbus-backup-file" type="file" accept="application/json,.json" disabled={pending || codeBusy} onChange={(event) => { void readBackup(event.target.files?.[0]); event.target.value = ""; }} /></div><p className="text-xs text-muted-foreground">복원 전 현재 기록을 내려받아 두세요. 복원 후 관리실 저장을 누르면 서버에 반영됩니다.</p></DialogContent></Dialog>
    <AlertDialog open={!!imported} onOpenChange={(open) => { if (!open) setImported(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>백업으로 현재 초안을 교체할까요?</AlertDialogTitle><AlertDialogDescription>덱 {imported?.decks.length ?? 0}개, 인격 {Object.keys(imported?.ownedIdentities ?? {}).length}개의 보유 기록을 불러옵니다. 아직 서버에는 저장되지 않습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction disabled={locked} onClick={() => { if (!operationBusy() && backupOpenRef.current && imported) { setState(imported); changeBackupOpen(false); } }}>백업 불러오기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={reloadConfirm} onOpenChange={setReloadConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>최신 기록을 불러올까요?</AlertDialogTitle><AlertDialogDescription>저장하지 않은 현재 초안을 최신 서버 기록으로 교체합니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction disabled={locked} onClick={(event) => { event.preventDefault(); void reload(); }}>최신 기록 불러오기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={recovery !== null}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>저장하지 않은 임시 초안을 복구할까요?</AlertDialogTitle><AlertDialogDescription>이 브라우저에서 편집하던 기록이 남아 있습니다. 복구해도 서버에는 자동으로 저장하지 않습니다.{recovery && recovery.baseUpdatedAt !== initial.updatedAt && " 초안을 작성한 뒤 서버 기록이 변경되었습니다. 복구 후 저장하면 충돌이 발생할 수 있으므로 초안을 확인하고 백업해 주세요."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel onClick={() => { removeSessionDraft(); recoveryPending.current = false; setRecovery(null); }}>초안 버리기</AlertDialogCancel><AlertDialogAction onClick={() => { if (!recovery) return; setState(recovery.state); setSaved((current) => ({ ...current, updatedAt: recovery.baseUpdatedAt })); recoveryPending.current = false; setRecovery(null); }}>임시 초안 복구</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!navigation} onOpenChange={(open) => { if (!open) setNavigation(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>변경 내용을 저장하고 이동할까요?</AlertDialogTitle><AlertDialogDescription>관리실에 저장하지 않은 변경이 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>계속 편집</AlertDialogCancel><Button variant="outline" disabled={locked} onClick={() => { if (operationBusy()) return; const href = navigation; removeSessionDraft(); setNavigation(null); if (href) router.push(href); }}>변경 버리고 이동</Button><Button disabled={locked || conflict} onClick={() => { const href = navigation; void save().then((ok) => { if (ok && href) { setNavigation(null); router.push(href); } }); }}>저장 후 이동</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function Overview({ catalog, state, onChange, disabled, onTab, currentWeek, legacyRecords, onImport }: { catalog: LimbusCatalog; state: WorkspaceState; onChange: (next: WorkspaceState) => void; disabled: boolean; onTab: (tab: string) => void; currentWeek: string; legacyRecords: GameRecordSummary[]; onImport: (record: GameRecordSummary) => void }) {
  const deck = state.decks.find((entry) => entry.id === state.selectedDeckId) ?? state.decks[0];
  const weekly = state.weekly.weekKey === currentWeek ? state.weekly : { weekKey: currentWeek, mirrorRuns: 0, threadRuns: 0 };
  const plan = calculateGrowthPlan(catalog, state);
  const latest = [...catalog.identities].sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "")).slice(0, 4);
  function updateWeekly(key: "mirrorRuns" | "threadRuns", value: number) { onChange({ ...state, weekly: { ...weekly, weekKey: limbusWeekKey(), [key]: Math.max(0, Math.min(1000, value)) } }); }
  return <div className="space-y-6">
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[{ label: "보유 인격", value: Object.keys(state.ownedIdentities).length, total: catalog.identities.length, icon: Shield, tab: "collection" }, { label: "보유 E.G.O", value: Object.keys(state.ownedEgos).length, total: catalog.egos.length, icon: Sparkles, tab: "collection" }, { label: "저장한 덱", value: state.decks.length, icon: BookOpen, tab: "decks" }, { label: "육성 목표", value: state.goals.length, icon: Flag, tab: "growth" }].map((metric) => <Button key={metric.label} size="content" variant="outline" className="min-h-28 flex-col items-start gap-3 rounded-xl p-4 text-left" disabled={disabled} onClick={() => onTab(metric.tab)}><span className="flex w-full items-center justify-between text-xs font-normal text-muted-foreground">{metric.label}<metric.icon className="size-4" /></span><span className="font-mono text-2xl">{metric.value}{metric.total && <span className="ml-1 text-xs text-muted-foreground">/ {metric.total}</span>}</span></Button>)}</div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section className="min-w-0 rounded-2xl border bg-card p-5"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">{deck ? deck.name : "나의 첫 편성"}</h2><Button variant="ghost" size="icon" aria-label="덱 편성 열기" disabled={disabled} onClick={() => onTab("decks")}><ArrowRight /></Button></div>{deck ? <><div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{deck.members.filter((member) => member.active).map((member) => { const identity = catalog.identities.find((item) => item.id === member.identityId); return <div key={member.sinnerId} className="min-w-0">{identity ? <CatalogImage src={identity.image} alt={`${sinnerName(member.sinnerId)} ${identity.name}`} className="aspect-square w-full" sizes="110px" /> : <div className="grid aspect-square place-items-center rounded-lg bg-muted text-xs">미편성</div>}<p className="mt-1 truncate text-center text-[10px]">{sinnerName(member.sinnerId)}</p></div>; })}</div><p className="mt-4 text-xs leading-6 text-muted-foreground">{deck.keyword || "키워드를 정해 보세요"} · 출전 {deck.members.filter((member) => member.active).length}명 · 미보유 인격 {deck.members.filter((member) => member.identityId && !state.ownedIdentities[member.identityId]).length}명</p></> : <div className="space-y-4"><p className="text-sm leading-7 text-muted-foreground">보유 인격을 등록하고, 12명의 수감자를 편성하세요. 죄악 자원과 필요한 육성을 함께 확인할 수 있습니다.</p><Button disabled={disabled} onClick={() => onTab("collection")}>도감에서 보유 등록<ChevronRight /></Button></div>}</section>
      <section className="rounded-2xl border bg-card p-5"><h2 className="mb-4 font-semibold">이번 주 진행</h2><p className="mb-4 text-xs leading-6 text-muted-foreground">매주 목요일 오전 6시(KST) 기준 · 직접 기록<br />이번 주 시작 {currentWeek}</p><div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="weekly-md">거던 완료 횟수</Label><Input id="weekly-md" type="number" min={0} max={1000} value={weekly.mirrorRuns} disabled={disabled} onChange={(e) => updateWeekly("mirrorRuns", Number(e.target.value) || 0)} /></div><div className="space-y-2"><Label htmlFor="weekly-thread">끈 채광 횟수</Label><Input id="weekly-thread" type="number" min={0} max={1000} value={weekly.threadRuns} disabled={disabled} onChange={(e) => updateWeekly("threadRuns", Number(e.target.value) || 0)} /></div></div></section>
    </div>
    <div className="grid gap-5 md:grid-cols-2"><Button size="content" variant="outline" className="min-h-32 flex-col items-start gap-3 rounded-2xl p-5 text-left" disabled={disabled} onClick={() => onTab("dungeon")}><span className="text-base font-semibold">{state.run ? `${state.run.floor}층에서 이어가기` : "거울 던전 준비"}</span><span className="text-sm font-normal leading-6 text-muted-foreground">{state.run ? `목표 기프트 ${state.run.targetGiftIds.length}개 · 획득 ${state.run.ownedGiftIds.length}개` : "기프트 합성식과 이벤트 선택지를 찾고, 탐색 계획을 저장하세요."}</span><span className="flex items-center gap-1 text-xs">탐색 열기<ArrowRight className="size-3" /></span></Button><Button size="content" variant="outline" className="min-h-32 flex-col items-start gap-3 rounded-2xl p-5 text-left" disabled={disabled} onClick={() => onTab("growth")}><span className="text-base font-semibold">육성 준비</span><span className="text-sm font-normal leading-6 text-muted-foreground">{state.goals.length ? `부족 EXP ${plan.missing.xp.toLocaleString()} · 끈 ${plan.missing.thread.toLocaleString()}` : "목표 덱의 경험치·끈·파편과 필요한 채광 횟수를 확인하세요."}</span><span className="flex items-center gap-1 text-xs">육성 계획 열기<ArrowRight className="size-3" /></span></Button></div>
    <section className="rounded-2xl border bg-card p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">최근 추가된 인격</h2><Button variant="ghost" size="content" disabled={disabled} onClick={() => onTab("collection")}>도감 전체 보기<ArrowRight className="size-3" /></Button></div><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{latest.map((identity) => <article key={identity.id} className="min-w-0"><CatalogImage src={identity.image} alt={`${sinnerName(identity.sinnerId)} ${identity.name}`} className="aspect-[4/3] w-full" sizes="(max-width: 640px) 40vw, 220px" /><p className="mt-3 text-xs text-muted-foreground">{sinnerName(identity.sinnerId)} · {identity.releaseDate}</p><h3 className="mt-1 break-words text-sm font-medium leading-6">{identity.name}</h3>{identity.localization === "en" && <Badge className="mt-2" variant="outline">영문 원문</Badge>}</article>)}</div></section>
    {legacyRecords.length > 0 && <section className="rounded-2xl border bg-card p-5"><div className="mb-2 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">이전 덱 기록 {legacyRecords.length}개</h2><Button variant="ghost" size="content" asChild><Link href="/games/workspaces/limbus-company?view=records">이전 기록장 열기<ArrowRight className="size-3" /></Link></Button></div><p className="mb-4 text-xs leading-6 text-muted-foreground">원본 기록은 그대로 보관되어 있습니다. 가져오면 이름이 정확히 일치하는 인격·E.G.O만 연결하고, 나머지는 운용 메모에 남깁니다.</p><div className="space-y-2">{legacyRecords.map((record) => <div key={record.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3"><span className="min-w-0 break-words text-sm">{record.title}</span><Button size="content" variant="outline" disabled={disabled || state.decks.length >= 50 || state.decks.some((deck) => deck.legacyRecordId === record.id)} onClick={() => onImport(record)}><Upload className="size-3" />{state.decks.some((deck) => deck.legacyRecordId === record.id) ? "가져옴" : "새 덱으로 가져오기"}</Button></div>)}</div></section>}
  </div>;
}
