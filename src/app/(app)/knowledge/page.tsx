import { BookOpenText, Database, Gamepad2, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { KnowledgeGameManager } from "@/components/knowledge-game-manager";
import { NotionImporter } from "@/components/notion-importer";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listKnowledge, listNotionImports } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "지식" };

export default async function KnowledgePage({ searchParams }: PageProps<"/knowledge">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : undefined;
  const gameId = typeof params.gameId === "string" ? params.gameId : undefined;
  const type = params.type === "documents" || params.type === "collections" ? params.type : "all";
  const [knowledge, imports] = await Promise.all([
    listKnowledge(user.id, { query, gameId, type }),
    listNotionImports(user.id, 8),
  ]);
  const resultCount = knowledge.documents.length + knowledge.collections.length;

  return (
    <>
      <PageHeader
        eyebrow="Personal wiki"
        title="지식"
        description="가져온 문서와 표를 게임별로 탐색하고, 제목·본문·레코드를 한 번에 검색합니다."
        guide={pageGuides.knowledge}
        actions={<KnowledgeGameManager games={knowledge.games} />}
      />
      <form className="mb-4 grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_180px_160px_auto]">
        <Input name="q" defaultValue={query} placeholder="문서 본문·표 레코드 검색" aria-label="지식 검색" />
        <select name="gameId" defaultValue={gameId ?? ""} className="h-8 rounded-lg border bg-background px-2 text-sm" aria-label="게임 필터"><option value="">모든 게임</option>{knowledge.games.map((game) => <option key={game.id} value={game.id}>{game.name}</option>)}</select>
        <select name="type" defaultValue={type} className="h-8 rounded-lg border bg-background px-2 text-sm" aria-label="자료 유형"><option value="all">문서 + 표</option><option value="documents">문서</option><option value="collections">표</option></select>
        <Button type="submit"><Search />검색</Button>
      </form>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {(query || gameId || type !== "all") && <div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">검색 결과 {resultCount}개</p><Button variant="ghost" size="sm" asChild><Link href="/knowledge">필터 초기화</Link></Button></div>}
          <div className="grid gap-4 md:grid-cols-2">{knowledge.games.map((game) => {
            const docs = knowledge.documents.filter((document) => document.gameId === game.id);
            const sources = knowledge.collections.filter((collection) => collection.gameId === game.id);
            if ((query || gameId || type !== "all") && docs.length + sources.length === 0) return null;
            return <Card key={game.id}><CardHeader><div className="flex items-start justify-between"><div className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"><Gamepad2 className="size-4" /></div><Badge variant="outline">{docs.length + sources.length}개</Badge></div><CardTitle className="pt-2 text-base"><Link href={`/knowledge/games/${game.id}`} className="hover:underline">{game.name}</Link></CardTitle><CardDescription>{game.description || "게임 기록 공간"}</CardDescription></CardHeader><CardContent className="space-y-2">{docs.map((document) => <Link key={document.id} href={`/knowledge/documents/${document.id}`} className="flex items-center gap-2 rounded-lg border p-2.5 text-xs hover:bg-muted"><BookOpenText className="size-3.5 text-muted-foreground" /><span className="truncate">{document.title}</span></Link>)}{sources.map((collection) => <Link key={collection.id} href={`/knowledge/collections/${collection.id}`} className="flex items-center gap-2 rounded-lg border p-2.5 text-xs hover:bg-muted"><Database className="size-3.5 text-muted-foreground" /><span className="truncate">{collection.name}</span></Link>)}{docs.length + sources.length === 0 && <p className="text-xs leading-5 text-muted-foreground">아직 가져온 문서가 없습니다.</p>}</CardContent></Card>;
          })}</div>
          {knowledge.games.length === 0 && <EmptyState icon={Gamepad2} title="게임 공간이 없습니다" description="게임 관리에서 첫 공간을 만든 뒤 Notion 문서를 가져오세요." />}
          {knowledge.games.length > 0 && resultCount === 0 && (query || gameId || type !== "all") && <EmptyState icon={Search} title="일치하는 자료가 없습니다" description="검색어나 게임·유형 필터를 바꿔보세요." />}
        </div>
        <div className="space-y-4">
          <Card className="h-fit"><CardHeader><CardTitle>Notion 가져오기</CardTitle><CardDescription>원본은 바꾸지 않습니다. 생성·수정·삭제 예정 건수를 확인한 뒤 확정합니다.</CardDescription></CardHeader><CardContent><NotionImporter games={knowledge.games} /></CardContent></Card>
          <Card><CardHeader><CardTitle>가져오기 이력</CardTitle><CardDescription>최근 preview와 확정 결과</CardDescription></CardHeader><CardContent className="space-y-2">{imports.length === 0 ? <p className="text-sm text-muted-foreground">아직 가져오기 이력이 없습니다.</p> : imports.map((item) => <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: user.timeZone }).format(item.createdAt)}</p></div><Badge variant={item.status === "completed" ? "secondary" : item.status === "failed" ? "destructive" : "outline"}>{item.status}</Badge></div>)}</CardContent></Card>
        </div>
      </div>
    </>
  );
}
