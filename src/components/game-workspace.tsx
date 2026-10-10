"use client";

import { ArrowLeft, BookOpen, CheckCheck, Copy, Loader2, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { GameRecordDetails } from "@/components/game-record-details";
import { GameRecordEditor } from "@/components/game-record-editor";
import { gameAccents, gameIcons } from "@/components/game-workspace-visuals";
import { PageHeader } from "@/components/page-header";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { cn } from "@/lib/utils";
import { createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { RECORD_STATUSES, RECORD_STATUS_LABELS, type GameProfile, type GameRecord, type GameRecordInput, type GameRecordStatus, type GameReference } from "@/modules/game-hub/types";

type EditorState = { initialValue: GameRecordInput; existing?: GameRecord };

export function GameWorkspace({ profile, initialRecords, references, controls }: {
  profile: GameProfile;
  initialRecords: GameRecord[];
  references: readonly GameReference[];
  controls: readonly { input: string; action: string }[];
}) {
  const [records, setRecords] = useState(initialRecords);
  const [selected, setSelected] = useState(initialRecords[0]?.id ?? (references[0] ? `reference:${references[0].id}` : ""));
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<GameRecordStatus | "all">("all");
  const [editor, setEditor] = useState<EditorState>();
  const [deleteTarget, setDeleteTarget] = useState<GameRecord>();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const router = useRouter();
  const baseUrl = `/api/v1/game-workspaces/${profile.key}/records`;
  const Icon = gameIcons[profile.key];
  const accent = gameAccents[profile.accent];
  const selectedRecord = records.find((record) => record.id === selected);
  const reference = references.find((item) => `reference:${item.id}` === selected);
  const current = selectedRecord ?? reference?.record;
  const filtered = records.filter((record) => (status === "all" || record.status === status) && `${record.title} ${Object.values(record.fields).join(" ")}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const active = records.filter((record) => record.status === "active");
  const goals = records.filter((record) => record.status !== "archived").flatMap((record) => record.tables.goals ?? []).filter((row) => row.target?.trim());

  async function transact<T>(operation: () => Promise<T>): Promise<T> {
    if (inFlight.current) throw new Error("다른 요청을 처리하고 있습니다.");
    inFlight.current = true;
    setPending(true);
    try { return await operation(); }
    finally { inFlight.current = false; setPending(false); }
  }
  function receive(record: GameRecord) {
    setRecords((currentRecords) => [record, ...currentRecords.filter((item) => item.id !== record.id)]);
    setSelected(record.id);
    router.refresh();
  }
  async function save(input: GameRecordInput) {
    const existing = editor?.existing;
    await transact(async () => {
      const { record } = await requestJson<{ record: GameRecord }>(existing ? `${baseUrl}/${existing.id}` : baseUrl, {
        method: existing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(existing ? { ...input, expectedUpdatedAt: existing.updatedAt } : input),
      }, "기록을 저장하지 못했습니다.");
      receive(record);
      setQuery("");
      setStatus("all");
      setEditor(undefined);
      toast.success(`${profile.recordLabel}을 저장했습니다.`);
    });
  }
  async function refresh() {
    try {
      await transact(async () => {
        const { records: latest } = await requestJson<{ records: GameRecord[] }>(baseUrl, { cache: "no-store" }, "기록을 불러오지 못했습니다.");
        setRecords(latest);
        router.refresh();
        if (!latest.some((record) => record.id === selected) && !selected.startsWith("reference:")) setSelected(latest[0]?.id ?? (references[0] ? `reference:${references[0].id}` : ""));
      });
    } catch (error) { toast.error(getClientRequestMessage(error)); }
  }
  async function remove() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await transact(async () => {
        await requestJson(`${baseUrl}/${target.id}`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt: target.updatedAt }) }, "기록을 삭제하지 못했습니다.");
        const remaining = records.filter((record) => record.id !== target.id);
        setRecords(remaining);
        if (selected === target.id) setSelected(remaining[0]?.id ?? (references[0] ? `reference:${references[0].id}` : ""));
        setDeleteTarget(undefined);
        router.refresh();
        toast.success("기록을 삭제했습니다.");
      });
    } catch (error) { toast.error(getClientRequestMessage(error)); }
  }
  async function toggleGoal(index: number, complete: boolean) {
    if (!selectedRecord) return;
    const original = selectedRecord;
    const input = recordInput(original);
    input.tables = { ...input.tables, goals: (input.tables.goals ?? []).map((row, rowIndex) => rowIndex === index ? { ...row, state: complete ? "완료" : "필요" } : row) };
    try {
      await transact(async () => {
        const { record } = await requestJson<{ record: GameRecord }>(`${baseUrl}/${original.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...input, expectedUpdatedAt: original.updatedAt }) }, "준비 상태를 저장하지 못했습니다.");
        receive(record);
      });
    } catch (error) { toast.error(getClientRequestMessage(error)); }
  }
  function create() { setEditor({ initialValue: createEmptyGameRecord(profile) }); }

  return (
    <div data-game-workspace={profile.key}>
      <Link href="/games" className="mb-5 inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />게임 허브</Link>
      <PageHeader eyebrow={profile.englishName} title={profile.name} description={profile.description} leading={<div className={cn("grid size-12 shrink-0 place-items-center rounded-xl border", accent.text, accent.surface, accent.border)}><Icon className="size-6" /></div>} actions={<Button onClick={create} disabled={pending}><Plus />새 {profile.recordLabel}</Button>} />
      <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-4">
        <Metric label={profile.recordPlural} value={String(records.length)} detail="저장한 기록" />
        <Metric label="사용 중" value={String(active.length)} detail="현재 플레이" />
        <Metric label="준비 완료" value={`${goals.filter((row) => row.state === "완료").length} / ${goals.length}`} detail="보관 기록 제외" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-4" aria-label={`${profile.name} 기록 목록`}>
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">내 {profile.recordPlural}</h2><Button variant="ghost" size="icon-sm" disabled={pending} aria-label="기록 새로고침" onClick={refresh}><RefreshCw className={pending ? "animate-spin" : ""} /></Button></div>
            <div className="space-y-3">
              <div className="space-y-1.5"><Label htmlFor="game-record-search" className="text-xs">기록 검색</Label><div className="relative"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" /><Input id="game-record-search" className="pl-8" placeholder="이름 또는 기본 정보" value={query} onChange={(event) => setQuery(event.target.value)} /></div></div>
              <div className="space-y-1.5"><Label htmlFor="game-record-filter" className="text-xs">진행 상태 필터</Label><Select value={status} onValueChange={(value: GameRecordStatus | "all") => setStatus(value)}><SelectTrigger id="game-record-filter" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">모든 상태</SelectItem>{RECORD_STATUSES.map((item) => <SelectItem key={item} value={item}>{RECORD_STATUS_LABELS[item]}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {filtered.map((record) => <Button key={record.id} variant="ghost" size="content" className={cn("flex-col items-start gap-2 rounded-lg border px-3 py-3 text-left", selected === record.id ? "border-foreground/25 bg-muted" : "border-transparent")} aria-pressed={selected === record.id} onClick={() => setSelected(record.id)}><span className="w-full break-words text-sm [overflow-wrap:anywhere]">{record.title}</span><Badge variant={record.status === "active" ? "default" : "outline"} className="text-[10px] font-normal">{RECORD_STATUS_LABELS[record.status]}</Badge></Button>)}
            </div>
            {filtered.length === 0 && <p className="py-5 text-center text-xs leading-6 text-muted-foreground">{records.length ? "검색 조건에 맞는 기록이 없습니다." : `아직 저장한 ${profile.recordLabel}이 없습니다.`}</p>}
          </div>
          {references.length > 0 && <div className={cn("rounded-xl border p-4", accent.surface, accent.border)}><h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><BookOpen className="size-4" />참고 세팅</h2><p className="mb-3 text-xs leading-5 text-muted-foreground">원문을 살펴보고 내 세팅으로 가져오세요.</p><div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">{references.map((item) => <Button key={item.id} variant="ghost" size="content" aria-pressed={reference?.id === item.id} onClick={() => setSelected(`reference:${item.id}`)} className={cn("flex-col items-start gap-1 px-3 py-3 text-left", reference?.id === item.id && "bg-background/80 shadow-xs")}><span className="font-semibold">{item.label}</span><span className="text-xs font-normal leading-5 text-muted-foreground">{item.description}</span></Button>)}</div></div>}
          <div className="rounded-xl border border-dashed p-4"><p className="mb-3 text-xs font-semibold">기록할 때 기억할 것</p><ul className="space-y-2">{profile.tips.map((tip) => <li key={tip} className="flex gap-2 text-xs leading-6 text-muted-foreground"><CheckCheck className="mt-1 size-3.5 shrink-0" /><span>{tip}</span></li>)}</ul></div>
        </aside>
        <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-6" aria-label="선택한 기록">
          {current ? <>
            <div className="mb-5 flex flex-col items-start justify-between gap-4 border-b pb-5 sm:flex-row">
              <div className="w-full min-w-0 flex-1 sm:w-auto"><div className="mb-2 flex flex-wrap gap-2"><Badge variant="secondary">{reference ? "참고 세팅" : RECORD_STATUS_LABELS[current.status]}</Badge>{current.fields.version && <span className="text-xs leading-6 text-muted-foreground">{current.fields.version}</span>}</div><h2 className="break-words text-xl font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">{current.title}</h2>{selectedRecord && <p className="mt-2 text-xs text-muted-foreground">최근 저장 {new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(selectedRecord.updatedAt))}</p>}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {reference ? <Button disabled={pending} onClick={() => setEditor({ initialValue: importedInput(reference) })}><Copy />내 세팅으로 저장</Button> : selectedRecord && <><Button variant="outline" disabled={pending} onClick={() => setEditor({ initialValue: recordInput(selectedRecord), existing: selectedRecord })}><Pencil />수정</Button><Button variant="ghost" size="icon" disabled={pending} aria-label="기록 복제" onClick={() => setEditor({ initialValue: { ...recordInput(selectedRecord), title: `${selectedRecord.title.slice(0, 114)} (복사)` } })}><Copy /></Button><Button variant="ghost" size="icon" disabled={pending} aria-label="기록 삭제" onClick={() => setDeleteTarget(selectedRecord)}><Trash2 /></Button></>}
              </div>
            </div>
            <GameRecordDetails key={selected} profile={profile} record={current} reference={reference} controls={controls} pending={pending} onGoalChange={selectedRecord ? toggleGoal : undefined} />
          </> : <div className="py-6 sm:py-10"><div className={cn("mb-5 grid size-14 place-items-center rounded-2xl", accent.surface, accent.text)}><Icon className="size-7" /></div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Ready for your first record</p><h2 className="text-xl font-semibold tracking-tight">첫 {profile.recordLabel}을 준비해볼까요?</h2><p className="mt-3 max-w-xl text-sm leading-7 text-muted-foreground">{profile.description} 지금 필요한 정보부터 채우면 다음 플레이 때 바로 이어갈 수 있습니다.</p><div className="my-7 grid gap-3 sm:grid-cols-2">{profile.tables.map((table, index) => <div key={table.key} className="rounded-xl border bg-muted/25 p-4"><span className="font-mono text-[10px] text-muted-foreground">0{index + 1}</span><h3 className="mb-1.5 mt-2 text-sm font-semibold">{table.label}</h3><p className="text-xs leading-6 text-muted-foreground">{table.description}</p></div>)}</div><Button onClick={create}><Plus />첫 {profile.recordLabel} 만들기</Button></div>}
        </section>
      </div>
      {editor && <GameRecordEditor profile={profile} initialValue={editor.initialValue} editing={!!editor.existing} onSave={save} onClose={() => setEditor(undefined)} />}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open && !pending) setDeleteTarget(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>이 기록을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>‘{deleteTarget?.title}’ 기록을 삭제합니다. 계속 보관하려면 수정 화면에서 상태를 보관으로 바꿀 수 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>취소</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={pending} onClick={(event) => { event.preventDefault(); void remove(); }}>{pending ? <Loader2 className="animate-spin" /> : <Trash2 />}{pending ? "삭제 중" : "삭제"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="min-w-0 rounded-xl border bg-card px-3 py-4 sm:px-5"><p className="text-xs leading-5 text-muted-foreground">{label}</p><p className="my-2 break-words font-mono text-xl font-semibold tracking-tight sm:text-2xl">{value}</p><p className="text-[10px] leading-5 text-muted-foreground">{detail}</p></div>;
}

function recordInput(record: GameRecord): GameRecordInput {
  return { title: record.title, status: record.status, fields: record.fields, tables: record.tables, notes: record.notes };
}

function importedInput(reference: GameReference): GameRecordInput {
  return { ...reference.record, status: "planned", notes: `${reference.record.notes}\n\n원문: ${reference.sourceLabel}\n원문 기준일: ${reference.sourceDate}\n${reference.sourceUrl}\n${reference.sources.map((source) => `${source.label}: ${source.url}`).join("\n")}` };
}
