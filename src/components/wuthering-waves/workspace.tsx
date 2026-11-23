"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, BookOpen, Download, FlaskConical, Gem, LayoutDashboard, Library, Loader2, Plus, RefreshCw, Save, Swords } from "lucide-react";
import { GameNotebookButton } from "@/components/game-notebook-button";
import { GameLogo } from "@/components/game-workspace-visuals";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import type { GameRecord } from "@/modules/game-hub/types";
import { RECORD_STATUS_LABELS } from "@/modules/game-hub/types";
import type { WuwaCatalog, WuwaCharacter } from "@/modules/wuthering-waves/catalog-types";
import { createWuwaBuild, wuwaRecordInputSchema } from "@/modules/wuthering-waves/records";
import { planWuwaTraining, wuwaBuildIssues } from "@/modules/wuthering-waves/planning";
import { WuwaCatalogPanel } from "./catalog-panel";
import { WuwaBuildPanel } from "./build-panel";
import { WuwaEchoPanel } from "./echo-panel";
import { EchoLevelingPanel } from "./echo-leveling-panel";
import { GuidePanel } from "./guide-panel";
import { WuwaInventoryPanel } from "./inventory-panel";
import { WuwaTrainingPanel } from "./training-panel";
import { WuwaEmpty, WuwaIcon, WuwaPanel } from "./primitives";
import { useWuwaRecords } from "./use-records";
import { useWuwaInventory } from "./use-inventory";

const tabs = [
  { id: "today", label: "한눈에", icon: LayoutDashboard }, { id: "catalog", label: "도감", icon: Library },
  { id: "builds", label: "내 빌드", icon: Swords }, { id: "echoes", label: "에코 연구", icon: Gem },
  { id: "training", label: "육성·재료", icon: FlaskConical }, { id: "resources", label: "공략·도구", icon: BookOpen },
];
const resources = [
  { name: "Prydwen", category: "공략", description: "캐릭터별 추천 무기·에코·팀과 운용법", url: "https://www.prydwen.gg/wuthering-waves/" },
  { name: "Tethys", category: "공략", description: "무기·돌파·팀별 성능과 계산 근거", url: "https://tethys.gg/" },
  { name: "WutheringTools", category: "계산", description: "실제 피해량·로테이션·에코 최적화", url: "https://www.wutheringtools.com/" },
  { name: "WU.DA.MAGE", category: "계산", description: "공명 체인과 전투 타임라인 비교", url: "https://wudamage.com/" },
  { name: "WuWa Tracker", category: "기록", description: "가챠 기록·업적·이벤트 일정·육성 플래너", url: "https://wuwatracker.com/" },
  { name: "WuWaFlex", category: "공유", description: "캐릭터 빌드 카드와 성장 전후 비교", url: "https://wuwaflex.com/" },
  { name: "WuWaBuilds", category: "공유", description: "공개 빌드와 조건을 통일한 리더보드", url: "https://wuwa.build/" },
  { name: "명조 맵스", category: "지도", description: "한국어 탐험 지도·재료 위치·사용자 가이드", url: "https://maps.wuwa.moe/" },
  { name: "AppSample", category: "지도", description: "상자·에코·수집물 위치와 사진·댓글", url: "https://wuthering-waves-map.appsample.com/?lang=ko" },
  { name: "Wuthering.gg", category: "도감", description: "한국어 도감·지도·빌드 플래너", url: "https://wuthering.gg/ko" },
  { name: "Encore.moe", category: "도감", description: "게임 데이터·스토리·음성·모델", url: "https://encore.moe/" },
];

export function WuwaWorkspace(props: { userId: string; catalog: WuwaCatalog; initialRecords: GameRecord[]; initialError?: string; initialTab?: string }) {
  return <WuwaEditor key={props.userId} {...props} />;
}
function WuwaEditor({ catalog, initialTab, ...props }: { userId: string; catalog: WuwaCatalog; initialRecords: GameRecord[]; initialError?: string; initialTab?: string }) {
  const editor = useWuwaRecords(props);
  const inventory = useWuwaInventory({ userId: props.userId });
  const [tab, setTab] = useState(tabs.some((entry) => entry.id === initialTab) ? initialTab! : "today");
  const [echoTab, setEchoTab] = useState("compare");
  const [guideCharacterId, setGuideCharacterId] = useState<string>();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const locked = editor.saving || editor.loading || editor.recovery;
  const issues = editor.draft ? wuwaBuildIssues(catalog, editor.draft) : [];
  const valid = editor.draft && wuwaRecordInputSchema.safeParse(editor.draft).success && issues.length === 0;
  function guarded(action: () => void) { if (editor.dirty) setPending(() => action); else action(); }
  function create(character?: WuwaCharacter) { guarded(() => { editor.startNew(createWuwaBuild(character, catalog.version)); setTab("builds"); }); }
  function edit(record: GameRecord) { guarded(() => { editor.edit(record); setTab("builds"); }); }
  function exportDraft() {
    if (!editor.draft) return;
    const blob = new Blob([JSON.stringify(editor.draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "wuthering-waves-build.json"; link.click(); URL.revokeObjectURL(url);
  }
  const records = <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{editor.records.map((record) => {
    const character = catalog.characters.find((entry) => entry.id === record.fields.resonatorId);
    return <Button key={record.id} variant="outline" size="content" className="justify-start p-3 text-left" disabled={locked || editor.createUncertain} onClick={() => edit(record)}>
      {character && <WuwaIcon entity={character} size={56} className="size-14 rounded-lg bg-muted/30" />}<span className="min-w-0 flex-1"><span className="block break-words font-medium">{record.title}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{character?.name || record.fields.resonator || "공명자 미연결"} · {RECORD_STATUS_LABELS[record.status]}</span></span>
    </Button>;
  })}</div>;
  const draftProps = editor.draft ? { catalog, draft: editor.draft, onChange: editor.change, disabled: locked } : null;
  const chooseBuild = <WuwaPanel title="관리할 빌드를 선택하세요" description="저장된 빌드를 선택하거나 도감에서 공명자를 골라 새 빌드를 만드세요." action={<Button size="content" disabled={locked || editor.createUncertain} onClick={() => create()}><Plus />새 빌드</Button>}>{editor.records.length ? records : <WuwaEmpty>아직 저장한 빌드가 없습니다. 도감과 공략 도구는 빌드 없이도 이용할 수 있습니다.</WuwaEmpty>}</WuwaPanel>;
  return <div data-wuwa-workspace className="mx-auto w-full max-w-[1440px] space-y-5 pb-8">
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="mb-1 text-xs tracking-widest text-teal-700 dark:text-teal-300">SOLARIS · ROVER WORKSPACE</p><h1 className="text-2xl font-semibold tracking-tight">명조</h1><p className="mt-1 text-sm text-muted-foreground">공명자 도감 · 추천 세팅 · 에코 창고 · 육성 계획</p></div><div className="flex flex-wrap items-center gap-3"><GameLogo gameKey="wuthering-waves" framed /><GameNotebookButton gameKey="wuthering-waves" disabled={locked || editor.dirty || editor.createUncertain || inventory.dirty || inventory.recovery} /></div></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3"><p role="status" className="min-w-0 flex-1 break-words text-xs text-muted-foreground">{editor.dirty ? `${editor.draft?.title || "새 빌드"} · 저장하지 않은 변경사항` : editor.notice || "변경사항은 저장 버튼을 눌렀을 때 사이트에 저장됩니다."}</p><div className="flex flex-wrap gap-2">
        <Button variant="outline" size="content" disabled={locked} onClick={() => void editor.reload()}><RefreshCw className={editor.loading ? "animate-spin" : ""} />저장한 내용 불러오기</Button>
        <Button size="content" disabled={locked || !editor.dirty || !valid || editor.createUncertain} onClick={() => void editor.save()}>{editor.saving ? <Loader2 className="animate-spin" /> : <Save />}빌드 저장</Button>
      </div></div>
    </header>
    {editor.error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm leading-relaxed"><p>{editor.error}</p>{editor.draft && <p className="mt-2 text-xs text-muted-foreground">초안 파일을 내려받아 보관할 수 있습니다. 목록을 불러와도 현재 입력은 유지되며, 다른 저장본을 선택할 때 교체 여부를 확인합니다.</p>}</div>}
    {editor.notice && editor.dirty && <p role="status" className="text-xs text-muted-foreground">{editor.notice}</p>}
    {editor.draft && <div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm"><span className="text-muted-foreground">편집 중 </span><strong>{editor.draft.title}</strong></p><div className="flex flex-wrap gap-2"><Button size="content" variant="outline" onClick={exportDraft} disabled={locked}><Download />초안 파일 내려받기</Button><Button size="content" variant="ghost" disabled={locked || editor.createUncertain} onClick={() => guarded(editor.close)}>편집 닫기</Button></div></div>}
    {issues.length > 0 && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">{issues.map((issue) => <p key={issue}>{issue}</p>)}</div>}
    <Tabs value={tab} onValueChange={setTab} className="gap-5">
      <TabsList aria-label="명조 작업 공간" variant="line" className="grid w-full grid-cols-3 gap-1 rounded-xl border bg-card p-1.5 group-data-horizontal/tabs:h-auto sm:grid-cols-6">{tabs.map(({ id, label, icon: Icon }) => <TabsTrigger key={id} value={id} className="h-auto min-h-11 gap-1 rounded-lg px-1 py-2.5 text-xs whitespace-normal after:hidden data-active:text-teal-700 sm:text-sm dark:data-active:text-teal-300"><Icon className="size-3.5" /><span>{label}</span></TabsTrigger>)}</TabsList>
      <TabsContent value="today"><div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{ label: "공명자", count: catalog.characters.length }, { label: "무기", count: catalog.weapons.length }, { label: "에코", count: catalog.echoes.length }, { label: "저장한 빌드", count: editor.records.length }].map(({ label, count }) => <div key={label} className="min-w-0 rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{count}</p></div>)}</div>
        <WuwaPanel title="나의 공명자 빌드" description="무기·에코·팀 로테이션과 육성 목표를 한 빌드에 모아 관리하세요." action={<Button size="content" disabled={locked || editor.createUncertain} onClick={() => create()}><Plus />새 빌드</Button>}>{editor.records.length ? records : <div className="space-y-4"><WuwaEmpty>첫 공명자를 골라 나만의 빌드를 시작하세요.</WuwaEmpty><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{catalog.characters.slice(0, 4).map((character) => <Button key={character.id} size="content" variant="outline" className="flex-col" disabled={locked || editor.createUncertain} onClick={() => create(character)}><WuwaIcon entity={character} size={88} className="size-20" /><span className="break-words">{character.name}</span></Button>)}</div></div>}</WuwaPanel>
        <WuwaPanel title="지금 할 일"><div className="grid gap-3 sm:grid-cols-3">{[{ title: "도감에서 찾기", text: "공명자·무기·에코와 소나타 효과", target: "catalog", icon: Library }, { title: "에코 비교하기", text: "보관 에코 점수·코스트·세트 비교", target: "echoes", icon: Gem }, { title: "육성 준비하기", text: "목표 돌파·스킬·특성의 부족 재료", target: "training", icon: FlaskConical }].map(({ title, text, target, icon: Icon }) => <Button key={target} size="content" variant="outline" className="items-start justify-start text-left" onClick={() => setTab(target)}><Icon className="mt-1 size-5 text-teal-700 dark:text-teal-300" /><span className="min-w-0"><span className="block">{title}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{text}</span></span></Button>)}</div></WuwaPanel>
        <WuwaPanel title="에코 세팅과 육성"><div className="grid gap-3 sm:grid-cols-3">{[{ id: "guides", title: "캐릭터별 추천 세팅", text: "추천 소나타·메인 에코·옵션 우선순위" }, { id: "inventory", title: "공용 에코 창고", text: "보유 에코를 모아 두고 빌드로 가져오기" }, { id: "leveling", title: "에코 육성 계산", text: "강화·튜닝 필요량과 단계별 육성 가이드" }].map((entry) => <Button key={entry.id} size="content" variant="outline" className="justify-start text-left" onClick={() => { setEchoTab(entry.id); setTab("echoes"); }}><span className="min-w-0"><span className="block">{entry.title}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{entry.text}</span></span></Button>)}</div></WuwaPanel>
        {editor.draft && <p className="text-sm text-muted-foreground">편집 중인 육성 계획: 부족 재료 {planWuwaTraining(catalog, editor.draft).needs.filter((need) => need.deficit > 0).length}종</p>}
      </div></TabsContent>
      <TabsContent value="catalog"><WuwaCatalogPanel catalog={catalog} onCreateBuild={create} disabled={locked || editor.createUncertain} /></TabsContent>
      <TabsContent value="builds">{draftProps ? <WuwaBuildPanel {...draftProps} /> : chooseBuild}</TabsContent>
      <TabsContent value="echoes"><Tabs value={echoTab} onValueChange={setEchoTab} className="gap-4"><TabsList aria-label="에코 관리 도구" variant="line" className="grid w-full grid-cols-2 gap-1 rounded-xl border p-1.5 group-data-horizontal/tabs:h-auto sm:grid-cols-4">{[{ id: "guides", label: "캐릭터 세팅" }, { id: "inventory", label: "보유 창고" }, { id: "compare", label: "빌드 비교" }, { id: "leveling", label: "육성 계산" }].map((entry) => <TabsTrigger key={entry.id} value={entry.id} className="h-auto min-h-11 rounded-lg px-2 py-2 text-xs whitespace-normal after:hidden sm:text-sm">{entry.label}</TabsTrigger>)}</TabsList>
        <TabsContent value="guides"><GuidePanel catalog={catalog} characterId={guideCharacterId ?? editor.draft?.fields.resonatorId} onChooseCharacter={setGuideCharacterId} /></TabsContent>
        <TabsContent value="inventory"><WuwaInventoryPanel catalog={catalog} inventory={inventory} records={editor.records} build={editor.draft} onChangeBuild={editor.change} buildDisabled={locked || editor.createUncertain} /></TabsContent>
        <TabsContent value="compare">{draftProps ? <WuwaEchoPanel {...draftProps} /> : chooseBuild}</TabsContent>
        <TabsContent value="leveling"><EchoLevelingPanel catalog={catalog} /></TabsContent>
      </Tabs></TabsContent>
      <TabsContent value="training">{draftProps ? <WuwaTrainingPanel {...draftProps} /> : chooseBuild}</TabsContent>
      <TabsContent value="resources"><div className="space-y-4"><WuwaPanel title="공략과 보조 도구" description="목적에 맞는 사이트로 바로 이동하세요. 각 사이트의 계산 조건과 업데이트 시점을 함께 확인하세요."><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{resources.map((resource) => <a key={resource.name} href={resource.url} target="_blank" rel="noreferrer" className="group min-w-0 rounded-xl border p-4 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"><div className="flex items-center justify-between gap-2"><span className="text-[10px] text-teal-700 dark:text-teal-300">{resource.category}</span><ArrowUpRight className="size-4" /></div><p className="mt-2 font-medium">{resource.name}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{resource.description}</p></a>)}</div></WuwaPanel><WuwaPanel title="기존 빌드·공략 기록" description="이전에 작성한 에코 세팅과 공략노트는 기존 기록 화면에서도 그대로 열 수 있습니다."><Button asChild variant="outline" size="content"><Link href="/games/workspaces/wuthering-waves?view=records">기존 기록 열기</Link></Button></WuwaPanel></div></TabsContent>
    </Tabs>
    <footer className="space-y-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground"><p>도감 {catalog.version} · 한국어 클라이언트 데이터 · 수집 {catalog.fetchedAt.slice(0, 10)} · 게임 이미지·텍스트 © Kuro Games</p><div className="flex flex-wrap gap-x-4 gap-y-1">{catalog.sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">{source.id === "game-data" ? "도감 데이터" : source.id === "game-art" ? "이미지 출처" : source.id}</a>)}</div><p>이 도감은 {catalog.version} 버전의 자료입니다. 미출시 정보가 포함될 수 있으며 현재 획득 가능 여부나 이벤트 내용과 다를 수 있습니다.</p><p>육성·재료 탭은 돌파·스킬·특성 재료를, 에코 연구의 육성 계산은 5성 에코 강화·튜닝 비용을 다룹니다. 공명자·무기 레벨 경험치와 재료 합성은 포함하지 않습니다.</p><p>무기 설명은 공명 1단계 기준입니다. 스킬 효과의 일부 수치는 실제 게임 레벨과 조건에 따라 달라질 수 있습니다.</p></footer>
    <AlertDialog open={!!pending} onOpenChange={(open) => { if (!open) setPending(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>현재 초안을 바꿀까요?</AlertDialogTitle><AlertDialogDescription>저장하지 않은 입력을 새 선택으로 바꿉니다. 필요하면 취소한 뒤 저장하거나 초안 파일을 내려받으세요.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => { pending?.(); setPending(null); }}>초안 바꾸기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={editor.recovery}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{editor.recoveryValid ? "저장하지 않은 명조 초안을 복구할까요?" : "보관한 초안을 읽을 수 없습니다"}</AlertDialogTitle><AlertDialogDescription>이 탭에 남아 있는 입력을 확인했습니다. 복구하거나 버리기 전까지 새 입력으로 덮어쓰지 않습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogAction onClick={editor.discardRecovery}>초안 버리기</AlertDialogAction>{editor.recoveryValid && <AlertDialogAction onClick={() => { editor.recover(); setTab("builds"); }}>초안 복구</AlertDialogAction>}</AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
