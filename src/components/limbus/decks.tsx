"use client";

import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { CatalogImage } from "@/components/limbus/catalog-image";
import type { LimbusEditorProps } from "@/components/limbus/collection";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { solveLimbusTeam, type TeamCandidate, type TeamSolveResult } from "@/modules/limbus/team-solver";
import { TEAM_CODE_RANKS, encodeTeamCode, parseTeamCode } from "@/modules/limbus/team-code";
import { LIMBUS_SINS, LIMBUS_SINNERS, SIN_LABELS, keywordName, sinnerName } from "@/modules/limbus/types";
import type { LimbusDeck } from "@/modules/limbus/workspace";

type LimbusDecksProps = LimbusEditorProps & { onBusyChange?: (busy: boolean) => void };
type CodeOperation = { token: number; state: LimbusEditorProps["state"] };

export function LimbusDecks({ catalog, state, onChange, disabled, onBusyChange }: LimbusDecksProps) {
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [codeOutput, setCodeOutput] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef({ state, onChange, onBusyChange });
  const lifecycle = useRef({ mounted: false, token: 0, busy: false });
  useLayoutEffect(() => { latest.current = { state, onChange, onBusyChange }; }, [state, onChange, onBusyChange]);
  useLayoutEffect(() => {
    const current = lifecycle.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
      current.token++;
      if (current.busy) { current.busy = false; latest.current.onBusyChange?.(false); }
    };
  }, []);
  const locked = disabled || busy;
  const deck = state.decks.find((entry) => entry.id === state.selectedDeckId) ?? state.decks[0];
  const activeMembers = deck?.members.filter((member) => member.active) ?? [];
  const sinSupply = Object.fromEntries(LIMBUS_SINS.map((sin) => [sin, 0])) as Record<typeof LIMBUS_SINS[number], number>;
  const sinDemand = { ...sinSupply };
  for (const member of activeMembers) {
    const identity = catalog.identities.find((entry) => entry.id === member.identityId);
    // Use one skill per tier at its highest catalog stage, avoiding duplicate stage variants.
    for (let tier = 1; tier <= 3; tier++) {
      const skill = identity?.skills.filter((entry) => entry.tier === tier && entry.count !== 0).sort((a, b) => (b.uptie ?? 0) - (a.uptie ?? 0))[0] ?? identity?.skills.filter((entry) => entry.count !== 0)[tier - 1];
      if (skill?.sin) sinSupply[skill.sin] += [3, 2, 1][tier - 1];
    }
    for (const id of member.egoIds) {
      const ego = catalog.egos.find((entry) => entry.id === id);
      for (const sin of LIMBUS_SINS) sinDemand[sin] += ego?.resourceCost[sin] ?? 0;
    }
  }
  function updateDeck(patch: Partial<LimbusDeck>) {
    if (!deck || locked) return;
    onChange({ ...state, decks: state.decks.map((entry) => entry.id === deck.id ? { ...entry, ...patch } : entry) });
    setCodeOutput("");
  }
  function updateMember(sinnerId: number, patch: Partial<LimbusDeck["members"][number]>) {
    if (deck) updateDeck({ members: deck.members.map((member) => member.sinnerId === sinnerId ? { ...member, ...patch } : member) });
  }
  function addDeck(members?: LimbusDeck["members"], sourceCode?: string, name?: string) {
    const current = latest.current.state;
    if (current.decks.length >= 50) { setError("덱은 최대 50개까지 만들 수 있습니다."); return false; }
    const newDeck: LimbusDeck = { id: crypto.randomUUID(), name: name ?? (sourceCode ? "가져온 덱" : "새 덱"), keyword: "", notes: "", members: members ?? LIMBUS_SINNERS.map((_, index) => ({ sinnerId: index + 1, identityId: catalog.identities.find((entry) => entry.sinnerId === index + 1 && entry.rarity === 1 && entry.id.endsWith("01"))?.id ?? null, egoIds: catalog.egos.filter((entry) => entry.sinnerId === index + 1 && entry.id === `2${String(index + 1).padStart(2, "0")}01` && entry.rank === "ZAYIN").map((entry) => entry.id), active: index < 6 })), ...(sourceCode ? { sourceCode } : {}) };
    setCodeOutput("");
    latest.current.onChange({ ...current, decks: [...current.decks, newDeck], selectedDeckId: newDeck.id });
    return true;
  }
  function reorder(index: number, direction: number) {
    if (!deck) return;
    const members = [...deck.members];
    const target = index + direction;
    if (target < 0 || target >= members.length) return;
    [members[index], members[target]] = [members[target], members[index]];
    updateDeck({ members });
  }
  function startCodeOperation(): CodeOperation | null {
    const current = lifecycle.current;
    if (disabled || current.busy || !current.mounted) return null;
    current.busy = true;
    const operation = { token: ++current.token, state: latest.current.state };
    setError(""); setNotice(""); setBusy(true);
    latest.current.onBusyChange?.(true);
    return operation;
  }
  function operationIsCurrent(operation: CodeOperation) {
    return lifecycle.current.mounted && lifecycle.current.token === operation.token && latest.current.state === operation.state;
  }
  function finishCodeOperation(operation: CodeOperation) {
    const current = lifecycle.current;
    if (!current.mounted || current.token !== operation.token || !current.busy) return;
    current.busy = false;
    setBusy(false);
    latest.current.onBusyChange?.(false);
  }
  async function importCode() {
    const operation = startCodeOperation();
    if (!operation) return;
    try {
      const members = await parseTeamCode(codeInput, catalog);
      if (!operationIsCurrent(operation)) return;
      if (latest.current.state.decks.length >= 50) { setError("덱은 최대 50개까지 만들 수 있습니다."); return; }
      // Release the parent's synchronous busy guard immediately before committing this result.
      finishCodeOperation(operation);
      if (!operationIsCurrent(operation)) return;
      setCodeInput("");
      setNotice("게임 코드를 새 덱으로 가져왔습니다. 보유 상태는 컬렉션에서 확인하세요.");
      addDeck(members, codeInput.trim());
    } catch (failure) {
      if (operationIsCurrent(operation)) setError(failure instanceof Error ? failure.message : "게임 코드를 읽지 못했습니다.");
    } finally { finishCodeOperation(operation); }
  }
  async function exportCode() {
    if (!deck) return;
    const operation = startCodeOperation();
    if (!operation) return;
    try {
      const code = await encodeTeamCode(deck.members, catalog);
      if (!operationIsCurrent(operation)) return;
      setCodeOutput(code);
      try {
        await navigator.clipboard.writeText(code);
        if (operationIsCurrent(operation)) setNotice("게임 코드를 복사했습니다.");
      } catch {
        if (operationIsCurrent(operation)) setNotice("아래 생성된 게임 코드를 선택해 복사하세요.");
      }
    } catch (failure) {
      if (operationIsCurrent(operation)) setError(failure instanceof Error ? failure.message : "게임 코드를 만들지 못했습니다.");
    } finally { finishCodeOperation(operation); }
  }
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-end gap-3"><div className="min-w-0 flex-1 space-y-2"><Label>편집할 덱</Label><SearchableSelect ariaLabel="편집할 덱" value={deck?.id ?? ""} disabled={locked || state.decks.length === 0} options={state.decks.map((entry) => ({ value: entry.id, label: entry.name || "이름 없는 덱" }))} onValueChange={(selectedDeckId) => { onChange({ ...state, selectedDeckId }); setCodeOutput(""); }} placeholder="덱을 만들어 시작하세요" /></div><Button size="content" disabled={locked || state.decks.length >= 50} onClick={() => addDeck()}><Plus className="size-4" />덱 만들기</Button>{deck && <Button size="content" variant="destructive" disabled={locked} onClick={() => setDeleteId(deck.id)}><Trash2 className="size-4" />삭제</Button>}</div>
    {deck ? <>
      <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="limbus-deck-name">덱 이름</Label><Input id="limbus-deck-name" value={deck.name} maxLength={120} disabled={locked} aria-invalid={!deck.name.trim()} onChange={(event) => updateDeck({ name: event.target.value })} />{!deck.name.trim() && <p className="text-xs text-destructive">저장하려면 덱 이름을 입력하세요.</p>}</div><div className="space-y-2"><Label htmlFor="limbus-deck-keyword">덱 키워드</Label><Input id="limbus-deck-keyword" value={deck.keyword} maxLength={80} disabled={locked} onChange={(event) => updateDeck({ keyword: event.target.value })} placeholder="예: 출혈, 침잠" /></div><div className="space-y-2 sm:col-span-2"><Label htmlFor="limbus-deck-notes">운용 메모</Label><Textarea id="limbus-deck-notes" value={deck.notes} maxLength={10_000} disabled={locked} onChange={(event) => updateDeck({ notes: event.target.value })} /></div></div>
      <section className="space-y-3 rounded-xl border bg-card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">죄악 자원 · 출전 {activeMembers.length}명</h3><Badge variant="outline">스킬 3 / 2 / 1장</Badge></div><p className="text-xs text-muted-foreground">출전 인격의 한 사이클 자원과 장착 E.G.O를 각각 한 번 사용할 때의 합계입니다. 실제 수급과 소모는 턴 운영에 따라 달라집니다.</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">{LIMBUS_SINS.map((sin) => <div key={sin} className="rounded-lg bg-muted/50 p-2 text-sm"><span className="font-medium">{SIN_LABELS[sin]}</span><p className="text-xs text-muted-foreground">수급 {sinSupply[sin]} · 비용 {sinDemand[sin]}</p></div>)}</div></section>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">카드 순서가 출전 순서입니다. 미출전 수감자는 서포트로 유지됩니다.</p><Label htmlFor="limbus-deck-owned-only"><Checkbox id="limbus-deck-owned-only" checked={ownedOnly} onCheckedChange={(checked) => setOwnedOnly(checked === true)} />선택기에 보유 항목만 표시</Label></div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">{deck.members.map((member, index) => {
        const identity = catalog.identities.find((entry) => entry.id === member.identityId);
        const owned = identity ? state.ownedIdentities[identity.id] : undefined;
        const identityOptions = catalog.identities.filter((entry) => entry.sinnerId === member.sinnerId && (!ownedOnly || state.ownedIdentities[entry.id] || entry.id === member.identityId));
        const activeIndex = activeMembers.findIndex((entry) => entry.sinnerId === member.sinnerId);
        return <article key={member.sinnerId} className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{sinnerName(member.sinnerId)}</h3><Badge variant={member.active ? "default" : "secondary"}>{member.active ? `출전 ${activeIndex + 1}` : "서포트"}</Badge></div><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`${sinnerName(member.sinnerId)} 순서 위로`} disabled={locked || index === 0} onClick={() => reorder(index, -1)}><ArrowUp className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`${sinnerName(member.sinnerId)} 순서 아래로`} disabled={locked || index === deck.members.length - 1} onClick={() => reorder(index, 1)}><ArrowDown className="size-4" /></Button></div></div>
          {identity && <div className="flex min-w-0 items-center gap-3"><CatalogImage src={identity.image} alt={`${sinnerName(member.sinnerId)} ${identity.name} 인격 일러스트`} className="w-24 shrink-0" sizes="96px" /><div className="min-w-0 space-y-1"><p className="break-words text-sm font-medium">{identity.name}</p>{identity.localization === "en" && <Badge variant="outline">영문 원문</Badge>}<p className="text-xs text-muted-foreground">{identity.keywords.map(keywordName).join(" · ")}</p><p className={`text-xs ${owned ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400"}`}>{owned ? `Lv.${owned.level} · 동기화 ${owned.uptie}${owned.level < catalog.growth.levelCap || owned.uptie < (identity.maxUptie ?? 4) ? " · 육성 확인" : " · 육성 완료"}` : "미보유 인격"}</p></div></div>}
          <div className="space-y-2"><Label>{sinnerName(member.sinnerId)} 인격</Label><SearchableSelect ariaLabel={`${sinnerName(member.sinnerId)} 인격`} disabled={locked} value={member.identityId ?? ""} options={[{ value: "none", label: "인격 선택 안 함" }, ...identityOptions.map((entry) => ({ value: entry.id, label: `${entry.name}${entry.localization === "en" ? " (영문)" : ""}`, keywords: [entry.nameEn, ...entry.keywords], description: `${"0".repeat(entry.rarity)} · ${state.ownedIdentities[entry.id] ? "보유" : "미보유"}`, icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0" sizes="32px" /> }))]} onValueChange={(identityId) => updateMember(member.sinnerId, { identityId: identityId === "none" ? null : identityId })} placeholder="인격 선택" /></div>
          <Label htmlFor={`limbus-active-${member.sinnerId}`}><Checkbox id={`limbus-active-${member.sinnerId}`} disabled={locked} checked={member.active} onCheckedChange={(checked) => updateMember(member.sinnerId, { active: checked === true })} />전투 출전</Label>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">{TEAM_CODE_RANKS.map((rank) => {
            const selected = member.egoIds.find((id) => catalog.egos.find((entry) => entry.id === id)?.rank === rank);
            const options = catalog.egos.filter((entry) => entry.sinnerId === member.sinnerId && entry.rank === rank && (!ownedOnly || state.ownedEgos[entry.id] || entry.id === selected));
            const ego = catalog.egos.find((entry) => entry.id === selected);
            return <div key={rank} className="min-w-0 space-y-1.5"><Label>{rank}</Label><SearchableSelect ariaLabel={`${sinnerName(member.sinnerId)} ${rank} E.G.O`} disabled={locked} value={selected ?? "none"} options={[{ value: "none", label: "장착 안 함" }, ...options.map((entry) => ({ value: entry.id, label: `${entry.name}${entry.localization === "en" ? " (영문)" : ""}`, keywords: [entry.nameEn, ...entry.keywords], description: state.ownedEgos[entry.id] ? `보유 · 해석 ${state.ownedEgos[entry.id].threadspin}` : "미보유", icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0" sizes="32px" /> }))]} onValueChange={(id) => updateMember(member.sinnerId, { egoIds: [...member.egoIds.filter((egoId) => catalog.egos.find((entry) => entry.id === egoId)?.rank !== rank), ...(id === "none" ? [] : [id])] })} />{ego && <p className={`text-xs ${state.ownedEgos[ego.id] ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400"}`}>{state.ownedEgos[ego.id] ? `해석 ${state.ownedEgos[ego.id].threadspin}/${ego.maxThreadspin ?? 4}` : "미보유 E.G.O"}</p>}</div>;
          })}</div>
        </article>;
      })}</div>
    </> : <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">덱을 만들거나 게임 코드를 가져와 12명의 수감자를 편성하세요.</div>}
    <LimbusTeamHelper catalog={catalog} state={state} disabled={locked || state.decks.length >= 50} onCreate={(candidate, title) => {
      const members: LimbusDeck["members"] = candidate.map((member) => ({ ...member, active: true, egoIds: catalog.egos.filter((entry) => entry.sinnerId === member.sinnerId && entry.rank === "ZAYIN" && entry.id === `2${String(member.sinnerId).padStart(2, "0")}01`).map((entry) => entry.id) }));
      for (let sinnerId = 1; sinnerId <= 12; sinnerId++) if (!members.some((member) => member.sinnerId === sinnerId)) members.push({ sinnerId, identityId: catalog.identities.find((entry) => entry.sinnerId === sinnerId && entry.rarity === 1 && entry.id.endsWith("01"))?.id ?? null, egoIds: catalog.egos.filter((entry) => entry.sinnerId === sinnerId && entry.rank === "ZAYIN" && entry.id === `2${String(sinnerId).padStart(2, "0")}01`).map((entry) => entry.id), active: false });
      addDeck(members, undefined, title);
    }} />
    <section className="space-y-3 rounded-xl border bg-card p-4"><h3 className="font-medium">게임 팀 코드</h3><p className="text-xs text-muted-foreground">게임에서 복사한 팀 코드를 붙여넣을 수 있습니다. 가져오기는 새 덱을 만들며 보유·육성 정보는 변경하지 않습니다. 게임 코드는 육성 단계와 메모를 포함하지 않습니다. 비어 있는 ZAYIN 슬롯은 게임 코드 생성 시 기본 E.G.O로 채웁니다.</p><div className="space-y-2"><Label htmlFor="limbus-team-code-input">가져올 코드</Label><Textarea id="limbus-team-code-input" value={codeInput} onChange={(event) => setCodeInput(event.target.value)} maxLength={4_000} disabled={locked} placeholder="게임에서 복사한 코드를 붙여넣으세요" className="break-all font-mono text-xs" /></div><div className="flex flex-wrap gap-2"><Button size="content" variant="outline" disabled={locked || !codeInput.trim() || state.decks.length >= 50} onClick={() => void importCode()}>새 덱으로 가져오기</Button><Button size="content" variant="outline" disabled={locked || !deck} onClick={() => void exportCode()}><Copy className="size-4" />현재 덱 게임 코드 복사</Button></div>{codeOutput && <div className="space-y-2"><Label htmlFor="limbus-team-code-output">생성된 코드</Label><Textarea id="limbus-team-code-output" value={codeOutput} readOnly onFocus={(event) => event.target.select()} className="break-all font-mono text-xs" /></div>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}</section>
    <AlertDialog open={deleteId !== null} onOpenChange={(open) => { if (!open) setDeleteId(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>덱을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>편성과 운용 메모가 삭제됩니다. 컬렉션의 보유·육성 기록은 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={locked} onClick={() => { const decks = state.decks.filter((entry) => entry.id !== deleteId); onChange({ ...state, decks, selectedDeckId: state.selectedDeckId === deleteId ? decks[0]?.id ?? null : state.selectedDeckId, run: state.run?.deckId === deleteId ? { ...state.run, deckId: null } : state.run }); setCodeOutput(""); setDeleteId(null); }}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}


function LimbusTeamHelper({ catalog, state, disabled, onCreate }: Pick<LimbusEditorProps, "catalog" | "state" | "disabled"> & { onCreate: (members: TeamCandidate[], name: string) => void }) {
  const keywords = [...new Set(catalog.identities.flatMap((identity) => identity.keywords))].sort();
  const [primary, setPrimary] = useState(keywords[0] ?? "Burn");
  const [secondary, setSecondary] = useState("none");
  const [primaryMin, setPrimaryMin] = useState(3);
  const [secondaryMin, setSecondaryMin] = useState(1);
  const [activeCount, setActiveCount] = useState(6);
  const [ownedOnly, setOwnedOnly] = useState(true);
  const [preview, setPreview] = useState<{ result: TeamSolveResult; signature: string } | null>(null);
  const constraints = [{ keyword: primary, min: primaryMin }, ...(secondary === "none" ? [] : [{ keyword: secondary, min: secondaryMin }])];
  const signature = JSON.stringify({ constraints, activeCount, owned: ownedOnly ? Object.keys(state.ownedIdentities).sort() : null });
  const current = preview?.signature === signature ? preview.result : null;
  const result = current?.status === "found" ? current : null;
  function keywordPicker(label: string, value: string, change: (value: string) => void, optional = false) {
    return <div className="min-w-0 space-y-2"><Label>{label}</Label><Select value={value} onValueChange={change} disabled={disabled}><SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{optional && <SelectItem value="none">사용 안 함</SelectItem>}{keywords.map((keyword) => <SelectItem key={keyword} value={keyword}>{keywordName(keyword)}</SelectItem>)}</SelectContent></Select></div>;
  }
  return <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4"><div className="space-y-1"><h3 className="font-medium">키워드 편성 도우미</h3><p className="text-xs text-muted-foreground">수감자 중복 없이 조건을 만족하는 편성 한 개를 찾습니다. 최대 2개 키워드의 최소 인원을 지정할 수 있으며, 전투 성능이나 메타 순위를 평가하지 않습니다.</p></div><div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">{keywordPicker("첫 번째 키워드", primary, setPrimary)}<div className="space-y-2"><Label htmlFor="limbus-helper-primary-min">첫 키워드 최소 인원</Label><Input id="limbus-helper-primary-min" type="number" min={1} max={12} value={primaryMin} disabled={disabled} onChange={(event) => setPrimaryMin(Number(event.target.value))} /></div><div className="space-y-2"><Label htmlFor="limbus-helper-active-count">출전 인원</Label><Input id="limbus-helper-active-count" type="number" min={1} max={12} value={activeCount} disabled={disabled} onChange={(event) => setActiveCount(Number(event.target.value))} /></div>{keywordPicker("두 번째 키워드", secondary, setSecondary, true)}<div className="space-y-2"><Label htmlFor="limbus-helper-secondary-min">두 번째 키워드 최소 인원</Label><Input id="limbus-helper-secondary-min" type="number" min={1} max={12} value={secondaryMin} disabled={disabled || secondary === "none"} onChange={(event) => setSecondaryMin(Number(event.target.value))} /></div></div><div className="flex flex-wrap items-center justify-between gap-3"><Label htmlFor="limbus-helper-owned"><Checkbox id="limbus-helper-owned" checked={ownedOnly} disabled={disabled} onCheckedChange={(checked) => setOwnedOnly(checked === true)} />보유 인격만 사용</Label><Button size="content" variant="outline" disabled={disabled} onClick={() => setPreview({ signature, result: solveLimbusTeam({ identities: catalog.identities, constraints, activeCount, ...(ownedOnly ? { ownedIds: Object.keys(state.ownedIdentities) } : {}) }) })}>키워드 편성 찾기</Button></div>
    {current?.status === "invalid" && <p role="alert" className="text-sm text-destructive">{current.message}</p>}{current?.status === "no-solution" && <p role="status" className="text-sm text-muted-foreground">현재 보유 범위와 조건을 모두 만족하는 편성이 없습니다. 키워드 최소 인원을 줄이거나 보유 조건을 조정하세요.</p>}{current?.status === "limit" && <p role="status" className="text-sm text-amber-600 dark:text-amber-400">탐색 상한에 도달해 결과를 확정하지 못했습니다. 불가능한 편성이라는 뜻은 아닙니다. 조건을 좁혀 다시 찾아보세요.</p>}{preview && !current && <p role="status" className="text-sm text-muted-foreground">조건 또는 보유 정보가 바뀌었습니다. 편성을 다시 찾아주세요.</p>}
    {result && <div className="space-y-3 rounded-lg bg-muted/40 p-3"><p className="text-sm font-medium">조건 충족 후보 · {result.members.length}명</p><div className="grid min-w-0 gap-2 sm:grid-cols-2">{result.members.map((member) => { const identity = catalog.identities.find((entry) => entry.id === member.identityId)!; return <div key={member.sinnerId} className="flex min-w-0 items-center gap-2"><CatalogImage src={identity.image} alt={`${sinnerName(member.sinnerId)} ${identity.name} 편성 후보`} className="w-12 shrink-0" sizes="48px" /><span className="min-w-0 break-words text-xs">{sinnerName(member.sinnerId)} · {identity.name}{identity.localization === "en" ? " (영문)" : ""}</span></div>; })}</div><p className="text-xs text-muted-foreground">나머지 수감자는 기본 인격의 서포트로 채웁니다. E.G.O와 육성 상태는 저장 후 확인하세요.</p><Button size="content" disabled={disabled} onClick={() => onCreate(result.members, `${constraints.map((constraint) => keywordName(constraint.keyword)).join(" · ")} 편성`)}>새 덱으로 저장</Button></div>}
  </section>;
}
