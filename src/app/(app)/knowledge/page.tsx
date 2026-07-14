import { BookOpenText, Database, Gamepad2 } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { NotionImporter } from "@/components/notion-importer";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageUser } from "@/modules/auth/page";
import { listKnowledge } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "지식" };

export default async function KnowledgePage() {
  const user = await requirePageUser();
  const knowledge = await listKnowledge(user.id);
  return (
    <>
      <PageHeader eyebrow="Personal wiki" title="지식" description="게임별 문서·표·체크리스트를 Life OS에 보관합니다. Notion은 미리보기를 확인한 뒤 일방향으로만 가져옵니다." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">{knowledge.games.map((game) => {
            const docs = knowledge.documents.filter((document) => document.gameId === game.id);
            const sources = knowledge.collections.filter((collection) => collection.gameId === game.id);
            return <Card key={game.id}><CardHeader><div className="flex items-start justify-between"><div className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"><Gamepad2 className="size-4" /></div><Badge variant="outline">{docs.length + sources.length}개</Badge></div><CardTitle className="pt-2 text-base">{game.name}</CardTitle><CardDescription>{game.description || "게임 기록 공간"}</CardDescription></CardHeader><CardContent className="space-y-2">{docs.map((document) => <div key={document.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-xs"><BookOpenText className="size-3.5 text-muted-foreground" /><span className="truncate">{document.title}</span></div>)}{sources.map((collection) => <div key={collection.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-xs"><Database className="size-3.5 text-muted-foreground" /><span className="truncate">{collection.name}</span></div>)}{docs.length + sources.length === 0 && <p className="text-xs leading-5 text-muted-foreground">아직 가져온 문서가 없습니다.</p>}</CardContent></Card>;
          })}</div>
          {knowledge.games.length === 0 && <EmptyState icon={Gamepad2} title="게임 공간이 없습니다" description="seed를 실행하거나 게임을 먼저 추가하세요." />}
        </div>
        <Card className="h-fit"><CardHeader><CardTitle>Notion 가져오기</CardTitle><CardDescription>원본은 바꾸지 않습니다. 표와 첨부파일을 분석한 뒤 확정합니다.</CardDescription></CardHeader><CardContent><NotionImporter games={knowledge.games} /></CardContent></Card>
      </div>
    </>
  );
}
