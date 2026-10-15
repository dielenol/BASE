"use client";

import dynamic from "next/dynamic";
import { Loader2, Plus, RefreshCw, Save, Wrench } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { toast } from "sonner";

import { UtilityFields, UtilitySection, UtilityTable } from "@/components/game-utilities/shared";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";
import type { GameKey, GameProfile, GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import { filterLimbusPresets, isLimbusFavorite } from "@/modules/game-hub/utilities/limbus-company";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

const panels: Record<GameKey, ComponentType<GameUtilityProps>> = {
  "limbus-company": dynamic(() => import("@/components/game-utilities/limbus-company").then((module) => module.LimbusUtility)),
  "monster-hunter": dynamic(() => import("@/components/game-utilities/monster-hunter").then((module) => module.MonsterHunterUtility)),
  arknights: dynamic(() => import("@/components/game-utilities/arknights").then((module) => module.ArknightsUtility)),
  "fate-grand-order": dynamic(() => import("@/components/game-utilities/fate-grand-order").then((module) => module.FgoUtility)),
  "wuthering-waves": dynamic(() => import("@/components/game-utilities/wuthering-waves").then((module) => module.WutheringWavesUtility)),
  rimworld: dynamic(() => import("@/components/game-utilities/rimworld").then((module) => module.RimworldUtility)),
};

function recordInput(record: GameRecord): GameRecordInput {
  return structuredClone({ title: record.title, status: record.status, fields: record.fields, tables: record.tables, notes: record.notes });
}

export function GameUtilitiesDialog({ profile, initialRecordId, onSaved, onClose }: {
  profile: GameProfile;
  initialRecordId?: string;
  onSaved: (record: GameRecord) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [records, setRecords] = useState<GameRecord[]>([]);
  const [base, setBase] = useState<GameRecord>();
  const [draft, setDraft] = useState<GameRecordInput>();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [query, setQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [version, setVersion] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [reload, setReload] = useState(0);
  const [discardAction, setDiscardAction] = useState<{ run: () => void }>();
  const inFlight = useRef(false);
  const initialSelection = useRef(initialRecordId);
  const baseUrl = `/api/v1/game-workspaces/${profile.key}/records`;
  const dirty = !!base && !!draft && JSON.stringify(draft) !== JSON.stringify(recordInput(base));
  const busy = pending || loading;
  const Panel = panels[profile.key];

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<{ records: GameRecord[] }>(baseUrl, { signal: controller.signal, cache: "no-store" }, "기록을 불러오지 못했습니다.").then(({ records: latest }) => {
      if (controller.signal.aborted) return;
      setRecords(latest);
      const selected = latest.find((record) => record.id === initialSelection.current) ?? latest[0];
      setBase(selected);
      setDraft(selected ? recordInput(selected) : undefined);
      setConflict(false);
      setError("");
    }).catch((cause) => { if (!controller.signal.aborted) setError(getClientRequestMessage(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [baseUrl, reload]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function requestAction(run: () => void) {
    if (inFlight.current || loading) return;
    if (dirty) setDiscardAction({ run }); else run();
  }
  function select(record: GameRecord) {
    requestAction(() => { setBase(record); setDraft(recordInput(record)); setConflict(false); setError(""); });
  }
  function refresh() {
    requestAction(() => {
      initialSelection.current = base?.id;
      setLoading(true); setError(""); setReload((value) => value + 1);
    });
  }
  function receive(record: GameRecord) {
    setRecords((current) => [record, ...current.filter((item) => item.id !== record.id)]);
    setBase(record); setDraft(recordInput(record)); setConflict(false); setError("");
    onSaved(record);
  }
  async function persist(input: GameRecordInput, create: boolean) {
    if (inFlight.current || loading) return;
    const parsed = createGameRecordSchema(profile).safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue.message === "숫자 범위와 단위를 확인하세요." ? issue.message : "입력 내용을 확인하세요. 이름은 120자, 각 항목은 4,000자, 메모는 20,000자까지 저장할 수 있습니다. 표의 행 수와 전체 기록 크기도 확인하세요.");
      return;
    }
    if (!create && (!base || conflict)) return;
    inFlight.current = true; setPending(true); setError("");
    try {
      const { record } = await requestJson<{ record: GameRecord }>(create ? baseUrl : `${baseUrl}/${base!.id}`, {
        method: create ? "POST" : "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify(create ? parsed.data : { ...parsed.data, expectedUpdatedAt: base!.updatedAt }),
      }, "기록을 저장하지 못했습니다. 입력은 유지됩니다.");
      receive(record); setNewTitle("");
      toast.success("유틸 기록을 저장했습니다.");
    } catch (cause) {
      if (cause instanceof ClientRequestError && cause.status === 409) setConflict(true);
      setError(getClientRequestMessage(cause, "기록을 저장하지 못했습니다. 입력은 유지됩니다."));
    } finally { inFlight.current = false; setPending(false); }
  }
  function create() {
    if (!newTitle.trim()) return;
    requestAction(() => { void persist({ ...createEmptyGameRecord(profile), title: newTitle.trim() }, true); });
  }

  const filtered = profile.key === "limbus-company"
    ? filterLimbusPresets(records, { query, keyword, version, favoritesOnly })
    : records.filter((record) => record.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const choices = (key: string) => [...new Set(records.map((record) => record.fields[key]).filter((value) => value?.trim()))].sort();

  return <>
    <Dialog open onOpenChange={(open) => { if (!open) requestAction(onClose); }}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl" preventOutsideDismiss showCloseButton={false}>
        <DialogHeader className="shrink-0 border-b px-4 py-4 sm:px-6"><DialogTitle className="flex items-center gap-2"><Wrench className="size-4 shrink-0" />{profile.name} 전용 유틸</DialogTitle><DialogDescription>저장한 기록을 바탕으로 계산하고 비교합니다. 변경한 내용은 유틸 저장 버튼으로 저장하세요.</DialogDescription></DialogHeader>
        <div className="min-h-0 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
            <aside className="min-w-0 space-y-4" aria-label="유틸 기록 목록">
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">저장한 {profile.recordPlural}</h2><Button type="button" size="icon-sm" variant="ghost" aria-label="유틸 기록 새로고침" disabled={busy} onClick={refresh}><RefreshCw className={loading ? "animate-spin" : ""} /></Button></div>
              <div className="space-y-2"><Label htmlFor={`${id}-search`}>기록 검색</Label><Input id={`${id}-search`} value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} /></div>
              {profile.key === "limbus-company" && <>
                {[{ key: "keyword", label: "키워드 필터", value: keyword, set: setKeyword }, { key: "version", label: "시즌 필터", value: version, set: setVersion }].map((filter) => <div className="space-y-2" key={filter.key}><Label htmlFor={`${id}-${filter.key}`}>{filter.label}</Label><Select disabled={busy} value={filter.value || "__all"} onValueChange={(value) => filter.set(value === "__all" ? "" : value)}><SelectTrigger id={`${id}-${filter.key}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all">전체</SelectItem>{choices(filter.key).map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>)}
                <div className="flex items-center gap-2"><Checkbox id={`${id}-favorites`} disabled={busy} checked={favoritesOnly} onCheckedChange={(value) => setFavoritesOnly(value === true)} /><Label htmlFor={`${id}-favorites`}>즐겨찾기만</Label></div>
              </>}
              <div className="max-h-64 space-y-2 overflow-y-auto lg:max-h-96">{filtered.map((record) => <Button key={record.id} type="button" size="content" variant={record.id === base?.id ? "secondary" : "outline"} disabled={busy} aria-label={`${record.title} 유틸 열기`} aria-pressed={record.id === base?.id} className="min-h-9 w-full justify-start break-words text-left [overflow-wrap:anywhere]" onClick={() => select(record)}>{profile.key === "limbus-company" && isLimbusFavorite(record.fields) ? "★ " : ""}{record.title}</Button>)}{!loading && !filtered.length && <p className="text-xs text-muted-foreground">조건에 맞는 기록이 없습니다.</p>}</div>
              <div className="space-y-2 border-t pt-4"><Label htmlFor={`${id}-new`}>새 기록 이름</Label><Input id={`${id}-new`} value={newTitle} maxLength={120} disabled={busy} placeholder={profile.titlePlaceholder} onChange={(event) => setNewTitle(event.target.value)} /><Button type="button" className="w-full" variant="outline" disabled={busy || !newTitle.trim()} onClick={create}><Plus />만들기</Button></div>
            </aside>
            <section className="min-w-0 space-y-5" aria-label="유틸 편집">
              {loading ? <p role="status">유틸 기록을 불러오고 있습니다.</p> : draft && base ? <>
                <div className="space-y-2"><Label htmlFor={`${id}-title`}>기록 이름</Label><Input id={`${id}-title`} value={draft.title} required maxLength={120} disabled={pending} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />{!filtered.some((record) => record.id === base.id) && <p className="text-xs text-muted-foreground">현재 편집 중인 기록은 목록 필터에서 제외되어 있습니다.</p>}</div>
                <Panel key={base.id} profile={profile} recordId={base.id} draft={draft} records={records} disabled={pending} onChange={setDraft} />
                {profile.key === "rimworld" && <>
                  <UtilitySection title="환경 설정"><UtilityFields fields={profile.fields} value={draft.fields} disabled={pending} onChange={(fields) => setDraft({ ...draft, fields })} /></UtilitySection>
                  {profile.tables.filter((table) => table.key === "mods").map((table) => <UtilityTable key={table.key} table={table} value={draft.tables[table.key] ?? []} disabled={pending} onChange={(rows) => setDraft({ ...draft, tables: { ...draft.tables, [table.key]: rows } })} />)}
                </>}
              </> : <p className="text-sm text-muted-foreground">새 기록을 만들면 게임별 계산과 비교를 시작할 수 있습니다.</p>}
            </section>
          </div>
        </div>
        <div className="shrink-0 space-y-3 border-t bg-muted/30 px-4 py-4 sm:px-6">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {conflict && <div className="space-y-2"><p className="text-sm">다른 곳에서 변경된 기록입니다. 입력한 초안은 유지됩니다. 최신 기록을 불러오거나 초안을 새 기록으로 보관하세요.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={refresh}>최신 기록 불러오기</Button><Button type="button" variant="outline" disabled={busy || !draft?.title.trim()} onClick={() => { if (draft) void persist({ ...draft, title: `${draft.title.slice(0, 114)} (복사)` }, true); }}>새 기록으로 보관</Button></div></div>}
          <div className="flex flex-wrap items-center justify-end gap-2">{dirty && <span className="mr-auto text-xs text-muted-foreground">저장하지 않은 변경</span>}<Button type="button" variant="outline" disabled={pending} onClick={() => { if (!loading) requestAction(onClose); else onClose(); }}>닫기</Button><Button type="button" disabled={busy || !draft?.title.trim() || !dirty || conflict} onClick={() => { if (draft) void persist(draft, false); }}>{pending ? <Loader2 className="animate-spin" /> : <Save />}{pending ? "저장 중" : "유틸 저장"}</Button></div>
        </div>
      </DialogContent>
    </Dialog>
    <AlertDialog open={!!discardAction} onOpenChange={(open) => { if (!open) setDiscardAction(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>변경 내용을 버릴까요?</AlertDialogTitle><AlertDialogDescription>저장하지 않은 변경은 사라집니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>계속 편집</AlertDialogCancel><AlertDialogAction onClick={() => { const action = discardAction; setDiscardAction(undefined); action?.run(); }}>변경 버리기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
