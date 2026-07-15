import { ArrowLeft, BookOpenText, Database } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { getKnowledgeGame, listKnowledge } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "게임 지식" };

export default async function KnowledgeGamePage({ params }: PageProps<"/knowledge/games/[gameId]">) {
  const user = await requirePageUser();
  const { gameId } = await params;
  const [game, knowledge] = await Promise.all([
    getKnowledgeGame(user.id, gameId),
    listKnowledge(user.id, { gameId }),
  ]);
  if (!game) notFound();
  return <><PageHeader eyebrow="Knowledge · Game" title={game.name} description={game.description || "게임별 문서와 컬렉션"} guide={pageGuides.knowledgeGame} actions={<Button variant="outline" asChild><Link href="/knowledge"><ArrowLeft />지식 홈</Link></Button>} /><div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>문서</CardTitle><CardDescription>가져온 본문을 읽고 원본으로 이동합니다.</CardDescription></CardHeader><CardContent className="space-y-2">{knowledge.documents.map((document) => <Link key={document.id} href={`/knowledge/documents/${document.id}`} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"><BookOpenText className="size-4 text-muted-foreground" /><div className="min-w-0"><p className="truncate text-sm font-medium">{document.title}</p><p className="mt-1 text-xs text-muted-foreground">{document.status} · {document.sourceType || "Life OS"}</p></div></Link>)}{knowledge.documents.length === 0 && <EmptyState icon={BookOpenText} title="문서가 없습니다" description="Notion 가져오기로 첫 문서를 추가하세요." />}</CardContent></Card><Card><CardHeader><CardTitle>컬렉션</CardTitle><CardDescription>레코드를 표로 탐색하고 정렬·검색합니다.</CardDescription></CardHeader><CardContent className="space-y-2">{knowledge.collections.map((collection) => <Link key={collection.id} href={`/knowledge/collections/${collection.id}`} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"><Database className="size-4 text-muted-foreground" /><div className="min-w-0"><p className="truncate text-sm font-medium">{collection.name}</p><p className="mt-1 text-xs text-muted-foreground">{Object.keys(collection.schema).filter((key) => !key.startsWith("notion")).length}개 속성</p></div></Link>)}{knowledge.collections.length === 0 && <EmptyState icon={Database} title="컬렉션이 없습니다" description="Notion 데이터베이스가 포함된 페이지를 가져오세요." />}</CardContent></Card></div></>;
}
