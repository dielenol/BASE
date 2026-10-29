"use client";

import { Download, Lock, LockOpen, Pencil, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useState } from "react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import { ECHO_STATS } from "@/modules/game-hub/utilities/wuthering-waves";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { copyOwnedEchoToBuild, legacyEchoForInventory } from "@/modules/wuthering-waves/inventory-builds";
import { wuwaOwnedEchoSchema } from "@/modules/wuthering-waves/inventory-schemas";
import type { WuwaOwnedEcho } from "@/modules/wuthering-waves/inventory-state";
import { WuwaChoice, WuwaEmpty, WuwaIcon, WuwaNumberField, WuwaPanel } from "./primitives";
import type { useWuwaInventory } from "./use-inventory";

type Inventory = ReturnType<typeof useWuwaInventory>;
const PAGE_SIZE = 8;

function OwnedEchoEditor({ catalog, initial, importing, disabled, onClose, onSave }: {
  catalog: WuwaCatalog; initial: WuwaOwnedEcho; importing: boolean; disabled: boolean; onClose: () => void; onSave: (echo: WuwaOwnedEcho) => void;
}) {
  const [echo, setEcho] = useState(initial);
  const [confirmedProgress, setConfirmedProgress] = useState(!importing);
  const [statInputs, setStatInputs] = useState(() => Object.fromEntries(ECHO_STATS.map(({ key }) => [key, initial.stats[key] === undefined ? "" : String(initial.stats[key])])));
  const species = catalog.echoes.find((entry) => entry.id === echo.echoId);
  const sets = catalog.sonatas.filter((entry) => species?.sonataIds.includes(entry.id));
  const prepared = { ...echo, name: echo.name.trim() || species?.name || "", stats: Object.fromEntries(Object.entries(statInputs).filter(([, value]) => value.trim() !== "").map(([key, value]) => [key, Number(value)])) };
  const parsed = wuwaOwnedEchoSchema.safeParse(prepared);
  const numericValid = Object.values(statInputs).every((value) => !value.trim() || /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()));
  const valid = parsed.success && numericValid && confirmedProgress && !!species && sets.some((entry) => entry.id === echo.setId);
  const patch = (next: Partial<WuwaOwnedEcho>) => setEcho((current) => ({ ...current, ...next }));
  return <Dialog open onOpenChange={(open) => { if (!open && !disabled) onClose(); }}><DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader className="pr-6"><DialogTitle>{importing ? "기존 후보를 창고에 가져오기" : "보유 에코 편집"}</DialogTitle><DialogDescription>{importing ? "기존 후보의 원본은 유지됩니다. 레벨·튜닝 횟수는 기존 기록에 없으므로 게임에서 확인한 뒤 입력하세요." : "5성 에코 한 개의 실제 옵션을 입력하세요. 같은 종류도 개별 에코로 구분해서 보관합니다."}</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0 space-y-1.5"><Label htmlFor="owned-echo-species">에코 종류</Label><SearchableSelect id="owned-echo-species" ariaLabel="창고 에코 종류" searchPlaceholder="창고 에코 종류 검색" value={echo.echoId} disabled={disabled} options={catalog.echoes.map((entry) => ({ value: entry.id, label: entry.name, description: `COST ${entry.cost}`, icon: <WuwaIcon entity={entry} size={28} className="size-7" /> }))} onValueChange={(id) => {
        const next = catalog.echoes.find((entry) => entry.id === id)!;
        patch({ echoId: id, setId: next.sonataIds.includes(echo.setId) ? echo.setId : next.sonataIds[0] ?? "", name: !echo.name || echo.name === species?.name ? next.name : echo.name });
      }} /></div>
      <WuwaChoice label="창고 소나타" value={echo.setId || "none"} onChange={(setId) => patch({ setId })} disabled={disabled || sets.length === 0} options={sets.length ? sets.map((entry) => ({ value: entry.id, label: entry.name })) : [{ value: "none", label: "에코를 선택하세요" }]} />
      <div className="min-w-0 space-y-1.5"><Label htmlFor="owned-echo-name">보유 에코 이름</Label><Input id="owned-echo-name" value={echo.name} maxLength={120} disabled={disabled} onChange={(event) => patch({ name: event.target.value })} /></div>
      <div className="min-w-0 space-y-1.5"><Label htmlFor="owned-echo-main">주 옵션과 수치</Label><Input id="owned-echo-main" placeholder="예: 치명타 확률 22%" value={echo.main} maxLength={500} disabled={disabled} onChange={(event) => patch({ main: event.target.value })} /></div>
      <WuwaNumberField label="창고 에코 레벨" value={echo.level} max={25} disabled={disabled} onChange={(level) => patch({ level, tuned: Math.min(echo.tuned, Math.floor(level / 5)) })} />
      <WuwaNumberField label="완료한 튜닝 횟수" value={echo.tuned} max={Math.floor(echo.level / 5)} disabled={disabled} onChange={(tuned) => patch({ tuned })} />
      <div className="min-w-0 space-y-1.5 sm:col-span-2"><Label htmlFor="owned-echo-role">용도·역할 메모</Label><Input id="owned-echo-role" value={echo.role} maxLength={500} disabled={disabled} onChange={(event) => patch({ role: event.target.value })} /></div>
    </div>
    <p className="text-xs text-muted-foreground">공개된 부 옵션만 입력하세요. 튜닝한 슬롯 수보다 많은 옵션을 입력할 수 없습니다.</p>
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">{ECHO_STATS.map(({ key, label }) => <div key={key} className="min-w-0 space-y-1.5"><Label htmlFor={`owned-${key}`} className="text-xs">{label}</Label><Input id={`owned-${key}`} value={statInputs[key]} inputMode="decimal" maxLength={12} disabled={disabled} onChange={(event) => setStatInputs((current) => ({ ...current, [key]: event.target.value }))} /></div>)}</div>
    <Label className="flex items-center gap-2"><Checkbox checked={echo.locked} disabled={disabled} onCheckedChange={(locked) => patch({ locked: locked === true })} />잠금 · 실수로 삭제하지 않도록 보호</Label>
    {importing && <Label className="flex items-start gap-2 text-sm leading-relaxed"><Checkbox checked={confirmedProgress} disabled={disabled} onCheckedChange={(checked) => setConfirmedProgress(checked === true)} />게임에서 에코 레벨과 튜닝 횟수를 확인했습니다</Label>}
    {!parsed.success && <p role="alert" className="text-xs text-destructive">{parsed.error.issues[0]?.message}</p>}
    {!numericValid && <p role="alert" className="text-xs text-destructive">부 옵션은 0 이상의 숫자로 입력하세요.</p>}
    {(!species || !sets.some((entry) => entry.id === echo.setId)) && <p role="alert" className="text-xs text-destructive">도감에서 에코와 호환되는 소나타를 선택하세요.</p>}
    <Button size="content" disabled={disabled || !valid} onClick={() => { if (parsed.success && valid) onSave(parsed.data); }}>창고 초안에 적용</Button>
  </DialogContent></Dialog>;
}

export function WuwaInventoryPanel({ catalog, inventory, records, build, onChangeBuild, buildDisabled = false }: {
  catalog: WuwaCatalog; inventory: Inventory; records: GameRecord[]; build: GameRecordInput | null; onChangeBuild: (build: GameRecordInput) => void; buildDisabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [setId, setSetId] = useState("all");
  const [cost, setCost] = useState("all");
  const [lockFilter, setLockFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ echo: WuwaOwnedEcho; importing: boolean }>();
  const [deleting, setDeleting] = useState<WuwaOwnedEcho>();
  const [resolution, setResolution] = useState<"server" | "local">();
  const [importBuild, setImportBuild] = useState("");
  const [importCandidate, setImportCandidate] = useState("0");
  const [message, setMessage] = useState("");
  const blocked = inventory.loading || inventory.saving || inventory.recovery || !!inventory.comparison;
  const editDisabled = blocked || !inventory.loaded;
  const echoes = inventory.draft.echoes;
  const filtered = echoes.filter((owned) => {
    const species = catalog.echoes.find((entry) => entry.id === owned.echoId);
    const set = catalog.sonatas.find((entry) => entry.id === owned.setId);
    return (setId === "all" || setId === owned.setId) && (cost === "all" || String(species?.cost) === cost)
      && (lockFilter === "all" || (lockFilter === "locked") === owned.locked)
      && `${owned.name} ${species?.name ?? ""} ${set?.name ?? ""} ${owned.main} ${owned.role}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), currentPage = Math.min(page, pages);
  const importedRecord = records.find((record) => record.id === importBuild);
  const importedRows = importedRecord?.tables.echoCandidates ?? [];
  const canCopy = !!build && !buildDisabled && !blocked;
  function saveEcho(echo: WuwaOwnedEcho) {
    if (editDisabled) return;
    const exists = echoes.some((entry) => entry.id === echo.id);
    if (!exists && echoes.length >= 1000) return;
    inventory.change({ version: 1, echoes: exists ? echoes.map((entry) => entry.id === echo.id ? echo : entry) : [...echoes, echo] });
    setEditing(undefined); setMessage("창고 초안에 적용했습니다. 창고 저장을 누르면 사이트에 저장됩니다.");
  }
  function add() {
    const echo = catalog.echoes[0];
    if (!echo) return;
    setEditing({ importing: false, echo: { id: crypto.randomUUID(), echoId: echo.id, setId: echo.sonataIds[0] ?? "", name: echo.name, main: "", role: "", level: 0, tuned: 0, locked: false, stats: {} } });
  }
  function exportDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(inventory.draft, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "wuthering-waves-echo-inventory.json"; link.click(); URL.revokeObjectURL(url);
  }
  return <div className="space-y-4" data-wuwa-inventory>
    <WuwaPanel title="보유 에코 공용 창고" description="모든 공명자 빌드에서 함께 사용하는 5성 에코 창고입니다. 게임 계정과 자동 연동하지 않습니다. 불러오기·저장을 눌렀을 때만 사이트에 연결합니다.">
      <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="min-w-0 flex-1 text-sm">{inventory.dirty ? `저장하지 않은 창고 변경 · ${echoes.length}개` : inventory.notice || (inventory.loaded ? `보유 에코 ${echoes.length}개` : "창고를 불러와 시작하세요.")}</p><div className="flex flex-wrap gap-2"><Button size="content" variant="outline" disabled={blocked} onClick={() => void inventory.load()}><RefreshCw />창고 불러오기</Button><Button size="content" disabled={blocked || !inventory.loaded || !inventory.dirty || inventory.blocked} onClick={() => void inventory.save()}><Save />창고 저장</Button><Button size="content" variant="outline" disabled={!echoes.length && !inventory.dirty} onClick={exportDraft}><Download />창고 파일 내려받기</Button></div></div>
      {inventory.error && <p role="alert" className="mt-3 text-sm text-destructive">{inventory.error}</p>}
      {inventory.dirty && inventory.notice && <p className="mt-2 text-xs text-muted-foreground">{inventory.notice}</p>}
      {inventory.comparison && <div className="mt-4 space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3"><p className="text-sm">서버 창고 {inventory.comparison.state.echoes.length}개 · 내 초안 {echoes.length}개</p><p className="text-xs leading-relaxed text-muted-foreground">새로 불러온 내용으로 바꾸거나, 내 초안을 유지할 수 있습니다. 내 초안을 유지한 뒤 저장하면 다른 화면에서 바꾼 내용도 내 초안으로 교체됩니다.</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="content" onClick={() => setResolution("server")}>서버 창고 사용</Button><Button variant="outline" size="content" onClick={() => setResolution("local")}>내 창고 초안 유지</Button></div></div>}
    </WuwaPanel>
    <WuwaPanel title="내 에코 목록" description="이름·주 옵션·역할로 검색하고 소나타·코스트로 좁혀 보세요. 창고 변경은 기존 빌드의 사본에 자동 반영되지 않습니다." action={<Button size="content" disabled={editDisabled || echoes.length >= 1000} onClick={add}><Plus />보유 에코 추가</Button>}>
      <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="min-w-0 space-y-1.5"><Label htmlFor="warehouse-search" className="text-xs">보유 에코 검색</Label><Input id="warehouse-search" placeholder="이름 · 옵션 · 역할" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></div><WuwaChoice label="창고 세트 필터" value={setId} onChange={(value) => { setSetId(value); setPage(1); }} options={[{ value: "all", label: "모든 소나타" }, ...catalog.sonatas.map((entry) => ({ value: entry.id, label: entry.name }))]} /><WuwaChoice label="창고 코스트 필터" value={cost} onChange={(value) => { setCost(value); setPage(1); }} options={[{ value: "all", label: "모든 코스트" }, ...[1, 3, 4].map((value) => ({ value: String(value), label: `COST ${value}` }))]} /><WuwaChoice label="잠금 필터" value={lockFilter} onChange={(value) => { setLockFilter(value); setPage(1); }} options={[{ value: "all", label: "모두" }, { value: "locked", label: "잠근 에코" }, { value: "unlocked", label: "잠그지 않은 에코" }]} /></div>
      {!inventory.loaded && !echoes.length ? <WuwaEmpty>창고 불러오기를 눌러 저장된 목록을 확인하세요. 처음 사용한다면 빈 창고에서 에코를 추가할 수 있습니다.</WuwaEmpty> : filtered.length === 0 ? <WuwaEmpty>{echoes.length ? "검색 조건에 맞는 에코가 없습니다." : "보유 에코를 추가하거나 기존 빌드의 후보를 가져오세요."}</WuwaEmpty> : <div className="grid min-w-0 gap-3 lg:grid-cols-2">{filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((owned) => {
        const species = catalog.echoes.find((entry) => entry.id === owned.echoId), set = catalog.sonatas.find((entry) => entry.id === owned.setId);
        const alreadyCopied = build?.tables.echoCandidates?.some((row) => row.id === `warehouse_${owned.id}`);
        return <article key={owned.id} className="min-w-0 rounded-xl border p-3" data-owned-echo><div className="flex min-w-0 items-start gap-3">{species && <WuwaIcon entity={species} size={64} className="size-16" />}<div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold">{owned.name || species?.name || "이름 없는 에코"}</h3><p className="mt-1 break-words text-xs text-muted-foreground">{species?.name ?? `도감 미확인 · ${owned.echoId}`} · COST {species?.cost ?? "?"}</p><div className="mt-2 flex flex-wrap gap-1"><Badge variant="outline">Lv.{owned.level}</Badge><Badge variant="outline">튜닝 {owned.tuned}/5</Badge>{owned.locked && <Badge variant="secondary">잠금</Badge>}</div></div></div>
          <div className="mt-3 flex min-w-0 items-center gap-2">{set && <WuwaIcon entity={set} size={28} className="size-7" />}<p className="min-w-0 break-words text-xs">{set?.name ?? `소나타 미확인 · ${owned.setId}`}</p></div><p className="mt-2 break-words text-sm">주 옵션 · {owned.main || "미입력"}</p>{owned.role && <p className="mt-1 break-words text-xs text-muted-foreground">{owned.role}</p>}
          <ul className="mt-3 grid min-w-0 gap-1 text-xs sm:grid-cols-2">{ECHO_STATS.filter(({ key }) => owned.stats[key] !== undefined).map(({ key, label }) => <li key={key} className="break-words">{label} · {owned.stats[key]}</li>)}</ul>
          <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" size="content" aria-label={`${owned.name} 편집`} disabled={editDisabled} onClick={() => setEditing({ echo: owned, importing: false })}><Pencil />편집</Button><Button variant="outline" size="content" aria-label={`${owned.name} ${owned.locked ? "잠금 해제" : "잠금"}`} disabled={editDisabled} onClick={() => inventory.change({ version: 1, echoes: echoes.map((entry) => entry.id === owned.id ? { ...entry, locked: !entry.locked } : entry) })}>{owned.locked ? <LockOpen /> : <Lock />}{owned.locked ? "잠금 해제" : "잠금"}</Button><Button variant="ghost" size="content" aria-label={`${owned.name} 삭제`} disabled={editDisabled || owned.locked} onClick={() => setDeleting(owned)}><Trash2 />삭제</Button></div>
          <Button className="mt-2 w-full" variant="secondary" size="content" disabled={!canCopy || alreadyCopied || !species || !set} onClick={() => {
            if (!build) return;
            try { onChangeBuild(copyOwnedEchoToBuild(catalog, build, owned)); setMessage(`${owned.name} 사본을 ${build.title} 후보에 넣었습니다. 빌드 저장을 눌러 반영하세요.`); } catch (error) { setMessage(error instanceof Error ? error.message : "빌드로 복사하지 못했습니다."); }
          }}>{alreadyCopied ? "이 빌드에 사본 있음" : "현재 빌드 후보로 복사"}</Button>
        </article>;
      })}</div>}
      <div className="mt-4"><PaginationControls page={currentPage} pageCount={pages} total={filtered.length} label="보유 에코" onPageChange={setPage} /></div>
      <p className="mt-3 text-xs text-muted-foreground">{build ? `복사 대상: ${build.title} · 저장하지 않은 창고 초안도 복사할 수 있습니다.` : "빌드에 가져오려면 한눈에 탭에서 빌드를 먼저 열어 주세요."}</p>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </WuwaPanel>
    <WuwaPanel title="기존 빌드 후보 가져오기" description="저장한 빌드의 후보를 한 개씩 확인해서 공용 창고에 복사합니다. 원본 빌드와 이미 장착한 에코는 그대로 유지됩니다.">
      <div className="grid gap-3 sm:grid-cols-2"><WuwaChoice label="가져올 빌드" value={importBuild || "none"} disabled={editDisabled} onChange={(value) => { setImportBuild(value === "none" ? "" : value); setImportCandidate("0"); }} options={[{ value: "none", label: "저장한 빌드 선택" }, ...records.map((record) => ({ value: record.id, label: record.title }))]} /><WuwaChoice label="가져올 에코 후보" value={importedRows.length ? importCandidate : "none"} disabled={editDisabled || !importedRows.length} onChange={setImportCandidate} options={importedRows.length ? importedRows.map((row, index) => ({ value: String(index), label: row.name || `후보 ${index + 1}` })) : [{ value: "none", label: "후보 없음" }]} /></div>
      <Button size="content" variant="outline" className="mt-3" disabled={editDisabled || !importedRows.length || echoes.length >= 1000} onClick={async () => {
        if (!importedRecord) return;
        try {
          const echo = await legacyEchoForInventory(importedRecord, Number(importCandidate));
          if (echoes.some((entry) => entry.id === echo.id)) { setMessage("이미 가져온 후보입니다. 창고 목록에서 편집하세요."); return; }
          setEditing({ echo, importing: true });
        } catch (error) { setMessage(error instanceof Error ? error.message : "후보를 확인하지 못했습니다."); }
      }}>레벨·옵션 확인 후 가져오기</Button>
    </WuwaPanel>
    {editing && <OwnedEchoEditor catalog={catalog} initial={editing.echo} importing={editing.importing} disabled={editDisabled} onClose={() => setEditing(undefined)} onSave={saveEcho} />}
    <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>보유 에코를 삭제할까요?</AlertDialogTitle><AlertDialogDescription>{deleting?.name}을 창고 초안에서 제거합니다. 이미 빌드에 복사한 후보는 유지됩니다. 창고 저장 전까지 서버에는 반영되지 않습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction disabled={editDisabled} onClick={() => { if (deleting && !deleting.locked) inventory.change({ version: 1, echoes: echoes.filter((entry) => entry.id !== deleting.id) }); setDeleting(undefined); }}>창고에서 삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={!!resolution} onOpenChange={(open) => { if (!open) setResolution(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{resolution === "server" ? "서버 창고로 바꿀까요?" : "내 초안으로 교체할 준비를 할까요?"}</AlertDialogTitle><AlertDialogDescription>{resolution === "server" ? "내가 저장하지 않은 창고 입력을 버리고 방금 불러온 서버 내용을 사용합니다." : "내 초안을 유지합니다. 이후 창고 저장을 누르면 방금 확인한 서버 창고 전체가 내 초안으로 교체됩니다. 다른 화면에서 추가·변경한 에코도 사라질 수 있습니다."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => { if (resolution === "server") inventory.adoptServer(); else inventory.retainLocal(); setResolution(undefined); }}>확인 후 적용</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={inventory.recovery}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{inventory.recoveryValid ? "저장하지 않은 창고를 복구할까요?" : "창고 초안을 읽을 수 없습니다"}</AlertDialogTitle><AlertDialogDescription>이 탭에 남겨 둔 창고 입력입니다. 복구 후 창고 불러오기로 서버 내용을 확인해야 저장할 수 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogAction onClick={inventory.discardRecovery}>창고 초안 버리기</AlertDialogAction>{inventory.recoveryValid && <AlertDialogAction onClick={inventory.recover}>창고 초안 복구</AlertDialogAction>}</AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
